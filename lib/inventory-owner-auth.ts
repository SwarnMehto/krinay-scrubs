import "server-only";

import { createHash, createHmac, randomBytes, randomInt } from "node:crypto";
import { cookies } from "next/headers";
import { connectDatabase } from "@/lib/mongodb";
import InventoryAccess from "@/models/InventoryAccess";

const COOKIE = "krinay_inventory_session";
const SESSION_SECONDS = 8 * 60 * 60;

function config() {
  const email = process.env.INVENTORY_ADMIN_EMAIL?.trim().toLowerCase();
  const recipient = process.env.INVENTORY_OTP_EMAIL?.trim().toLowerCase();
  const secret = process.env.INVENTORY_AUTH_SECRET?.trim();
  if (!email || !recipient || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) ||
      !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(recipient) || !secret || secret.length < 32) {
    throw new Error("Inventory authentication is not configured.");
  }
  return { email, recipient, secret };
}

function tokenHash(token: string) {
  return createHash("sha256").update(token).digest("hex");
}

function otpHash(email: string, otp: string, secret: string) {
  return createHmac("sha256", secret).update(`${email}:${otp}`).digest("hex");
}

export function isSameOrigin(request: Request) {
  return request.headers.get("origin") === new URL(request.url).origin;
}

async function takeLimit(name: string, max: number, durationMs: number) {
  const now = Date.now();
  const bucket = Math.floor(now / durationMs);
  const record = await InventoryAccess.findOneAndUpdate(
    { _id: `rate:${name}:${bucket}` },
    { $inc: { count: 1 }, $setOnInsert: { expiresAt: new Date((bucket + 2) * durationMs) } },
    { upsert: true, new: true },
  ).lean();
  return (record?.count ?? max + 1) <= max;
}

async function takeCooldown() {
  const now = new Date();
  try {
    const record = await InventoryAccess.findOneAndUpdate(
      { _id: "otp-cooldown", expiresAt: { $lte: now } },
      { $set: { expiresAt: new Date(now.getTime() + 60_000) } },
      { upsert: true, new: true },
    ).lean();
    return Boolean(record);
  } catch (error) {
    if (error && typeof error === "object" && "code" in error && error.code === 11000) return false;
    throw error;
  }
}

export async function requestInventoryOtp(rawEmail: string) {
  const { email, recipient, secret } = config();
  if (rawEmail.trim().toLowerCase() !== email) return { status: 403, message: "Unauthorized email." };
  await connectDatabase();
  if (!(await takeLimit("request", 5, 60 * 60_000)) || !(await takeCooldown())) {
    return { status: 429, message: "Please wait before requesting another code." };
  }
  const otp = randomInt(0, 1_000_000).toString().padStart(6, "0");
  const hash = otpHash(email, otp, secret);
  await InventoryAccess.findOneAndUpdate(
    { _id: "otp-challenge" },
    { $set: { hash, email, expiresAt: new Date(Date.now() + 5 * 60_000) } },
    { upsert: true },
  );
  try {
    const { resend, resendConfig } = await import("@/lib/resend");
    const result = await resend.emails.send({
      from: resendConfig.fromEmail, to: recipient,
      subject: "Krinay inventory verification code",
      text: `Your inventory verification code is ${otp}. It expires in 5 minutes. Never share it.`,
    });
    if (result.error || !result.data?.id) throw new Error("Email delivery failed.");
  } catch {
    await InventoryAccess.deleteOne({ _id: "otp-challenge", hash });
    console.error("[INVENTORY_OTP] Email delivery failed.");
    return { status: 503, message: "Unable to send the code. Please try again later." };
  }
  return { status: 200, message: "A code has been sent to the configured email address." };
}

export async function verifyInventoryOtp(rawEmail: string, otp: string) {
  const { email, secret } = config();
  if (rawEmail.trim().toLowerCase() !== email || !/^\d{6}$/.test(otp)) {
    return { status: 403, message: "Invalid email or code." };
  }
  await connectDatabase();
  if (!(await takeLimit("verify", 5, 15 * 60_000))) {
    return { status: 429, message: "Too many attempts. Please try again later." };
  }
  const challenge = await InventoryAccess.findOneAndDelete({
    _id: "otp-challenge", email, hash: otpHash(email, otp, secret), expiresAt: { $gt: new Date() },
  }).lean();
  if (!challenge) return { status: 403, message: "Invalid or expired code." };
  const token = randomBytes(32).toString("hex");
  await InventoryAccess.create({
    _id: `session:${tokenHash(token)}`, email,
    expiresAt: new Date(Date.now() + SESSION_SECONDS * 1000),
  });
  (await cookies()).set(COOKIE, token, {
    httpOnly: true, secure: process.env.NODE_ENV === "production",
    sameSite: "strict", path: "/", maxAge: SESSION_SECONDS,
  });
  return { status: 200, message: "Signed in." };
}

export async function requireInventoryOwner() {
  const { email } = config();
  const token = (await cookies()).get(COOKIE)?.value;
  if (!token || !/^[a-f0-9]{64}$/.test(token)) return null;
  await connectDatabase();
  const session = await InventoryAccess.findOne({
    _id: `session:${tokenHash(token)}`, email, expiresAt: { $gt: new Date() },
  }).lean();
  return session ? { email } : null;
}

export async function logoutInventoryOwner() {
  const cookieStore = await cookies();
  const token = cookieStore.get(COOKIE)?.value;
  if (token && /^[a-f0-9]{64}$/.test(token)) {
    await connectDatabase();
    await InventoryAccess.deleteOne({ _id: `session:${tokenHash(token)}` });
  }
  cookieStore.set(COOKIE, "", {
    httpOnly: true, secure: process.env.NODE_ENV === "production",
    sameSite: "strict", path: "/", maxAge: 0,
  });
}
