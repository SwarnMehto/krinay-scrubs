import { NextResponse } from "next/server";

import { requireAdmin } from "@/lib/require-admin";
import { sendMsg91V2 } from "@/lib/whatsapp/msg91-v2";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  if (!(await requireAdmin())) {
    return NextResponse.json({ success: false, message: "Unauthorized." }, { status: 401 });
  }
  if (process.env.MSG91_WHATSAPP_V2_ENABLED !== "true") {
    return NextResponse.json({ success: false, message: "MSG91 WhatsApp V2 is disabled." }, { status: 503 });
  }
  if (request.headers.get("origin") !== new URL(request.url).origin) {
    return NextResponse.json({ success: false, message: "Invalid origin." }, { status: 403 });
  }
  if (!request.headers.get("content-type")?.toLowerCase().startsWith("application/json")) {
    return NextResponse.json({ success: false, message: "JSON required." }, { status: 415 });
  }
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ success: false, message: "Invalid JSON." }, { status: 400 });
  }
  if (!body || typeof body !== "object" || !("channel" in body) ||
      (body.channel !== "admin" && body.channel !== "customer")) {
    return NextResponse.json({ success: false, message: "Choose admin or customer." }, { status: 400 });
  }
  const recipient = process.env.MSG91_ADMIN_WHATSAPP?.trim();
  if (!recipient) {
    return NextResponse.json({ success: false, message: "MSG91_ADMIN_WHATSAPP missing." }, { status: 400 });
  }
  const result = body.channel === "customer"
    ? await sendMsg91V2(recipient, "krinay_order_confirmed",
        ["Test Customer", "TEST-ORDER", "Test Product", "M", "100", "test"])
    : await sendMsg91V2(recipient, "krinay_new_order",
        ["TEST-ORDER", "Test Customer", recipient, "Test Product", "M", "Test Color", "None", "100", "test"]);
  return NextResponse.json({ success: result.sent, notification: result }, { status: result.sent ? 200 : 409 });
}
