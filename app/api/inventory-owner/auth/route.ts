import { NextResponse } from "next/server";
import { isSameOrigin, logoutInventoryOwner, requestInventoryOtp, requireInventoryOwner, verifyInventoryOtp } from "@/lib/inventory-owner-auth";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET() {
  try {
    return NextResponse.json({ authenticated: Boolean(await requireInventoryOwner()) }, { headers: { "Cache-Control": "no-store" } });
  } catch {
    console.error("[INVENTORY_AUTH] Unable to check session.");
    return NextResponse.json({ authenticated: false, message: "Inventory login is unavailable." }, { status: 503 });
  }
}

export async function POST(request: Request) {
  if (!isSameOrigin(request)) return NextResponse.json({ message: "Invalid origin." }, { status: 403 });
  try {
    const body: unknown = await request.json();
    if (!body || typeof body !== "object" || !("action" in body)) return NextResponse.json({ message: "Invalid request." }, { status: 400 });
    const input = body as Record<string, unknown>;
    if (input.action === "logout") {
      await logoutInventoryOwner();
      return NextResponse.json({ message: "Signed out." });
    }
    if (typeof input.email !== "string" || input.email.length > 254) return NextResponse.json({ message: "Invalid request." }, { status: 400 });
    const result = input.action === "request"
      ? await requestInventoryOtp(input.email)
      : input.action === "verify" && typeof input.otp === "string"
        ? await verifyInventoryOtp(input.email, input.otp)
        : { status: 400, message: "Invalid request." };
    return NextResponse.json({ message: result.message }, { status: result.status, headers: { "Cache-Control": "no-store" } });
  } catch {
    console.error("[INVENTORY_AUTH] Request failed.");
    return NextResponse.json({ message: "Inventory login is unavailable." }, { status: 503 });
  }
}
