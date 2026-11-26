import crypto from "node:crypto";

import { normalizeIdentity, type IdentityType } from "@/lib/auth/identity";

type VerificationProofPayload = {
  identity: string;
  type: IdentityType;
  expiresAt: number;
};

function getSecret() {
  const secret = process.env.AUTH_OTP_SECRET?.trim();
  if (!secret) {
    throw new Error("AUTH_OTP_SECRET is not configured.");
  }
  return secret;
}

export function createVerificationProof(
  identity: string,
  type: IdentityType,
  now = Date.now(),
) {
  const normalized = normalizeIdentity(identity);
  if (normalized.type !== type) {
    throw new Error("Verification identity type does not match.");
  }

  const payload = Buffer.from(
    JSON.stringify({
      identity: normalized.value,
      type,
      expiresAt: now + 10 * 60 * 1000,
    } satisfies VerificationProofPayload),
  ).toString("base64url");
  const signature = crypto
    .createHmac("sha256", getSecret())
    .update(payload)
    .digest("base64url");

  return `${payload}.${signature}`;
}

export function verifyVerificationProof(
  proof: string,
  now = Date.now(),
): VerificationProofPayload | null {
  if (proof.length > 2048) return null;

  const [payload, receivedSignature, ...extra] = proof.split(".");
  if (!payload || !receivedSignature || extra.length > 0) return null;

  const expectedSignature = crypto
    .createHmac("sha256", getSecret())
    .update(payload)
    .digest("base64url");
  const received = Buffer.from(receivedSignature);
  const expected = Buffer.from(expectedSignature);
  if (
    received.length !== expected.length ||
    !crypto.timingSafeEqual(received, expected)
  ) {
    return null;
  }

  try {
    const parsed = JSON.parse(
      Buffer.from(payload, "base64url").toString("utf8"),
    ) as Partial<VerificationProofPayload>;
    if (
      typeof parsed.identity !== "string" ||
      (parsed.type !== "email" && parsed.type !== "phone") ||
      typeof parsed.expiresAt !== "number" ||
      !Number.isFinite(parsed.expiresAt) ||
      parsed.expiresAt <= now
    ) {
      return null;
    }

    const normalized = normalizeIdentity(parsed.identity);
    if (normalized.type !== parsed.type || normalized.value !== parsed.identity) {
      return null;
    }

    return parsed as VerificationProofPayload;
  } catch {
    return null;
  }
}

export function canTrackOrderWithProof(
  orderPhone: string,
  proof: string,
) {
  const verified = verifyVerificationProof(proof);
  if (!verified || verified.type !== "phone") return false;

  try {
    const orderIdentity = normalizeIdentity(orderPhone);
    return (
      orderIdentity.type === "phone" &&
      orderIdentity.value === verified.identity
    );
  } catch {
    return false;
  }
}

export const TRACKING_ACCESS_DENIED = {
  success: false,
  message: "Tracking details could not be verified.",
} as const;

export const TRACKING_OTP_REQUEST_MESSAGE =
  "If the order details match, a verification code will be sent to the phone on the order.";
