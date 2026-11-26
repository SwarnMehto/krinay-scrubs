import mongoose from "mongoose";
import { NextResponse } from "next/server";

import { requireAdmin } from "@/lib/require-admin";
import { notifyOrderWhatsApp } from "@/lib/whatsapp/order-notifications";
import Order from "@/models/Order";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function POST(
  request: Request,
  context: { params: Promise<{ id: string }> },
) {
  try {
    if (!(await requireAdmin())) {
      return NextResponse.json({ success: false, message: "Unauthorized." }, { status: 401 });
    }
    if (!request.headers.get("content-type")?.toLowerCase().startsWith("application/json")) {
      return NextResponse.json({ success: false, message: "JSON required." }, { status: 415 });
    }
    const { id } = await context.params;
    if (!mongoose.Types.ObjectId.isValid(id)) {
      return NextResponse.json({ success: false, message: "Invalid order ID." }, { status: 400 });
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
    const order = await Order.findById(id);
    if (!order) {
      return NextResponse.json({ success: false, message: "Order not found." }, { status: 404 });
    }
    const result = await notifyOrderWhatsApp(order, body.channel, true);
    return NextResponse.json(
      { success: result.sent, notification: result },
      { status: result.sent ? 200 : 409 },
    );
  } catch {
    console.error("[WHATSAPP_RETRY] Unable to retry notification.");
    return NextResponse.json({ success: false, message: "Unable to retry notification." }, { status: 500 });
  }
}
