
import { NextResponse } from "next/server";

import { requireAdmin } from "@/lib/require-admin";
import {
  sendNewOrderWhatsApp,
  sendCustomerOrderConfirmedWhatsApp,
} from "@/lib/whatsapp/msg91";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  if (!(await requireAdmin())) {
    return NextResponse.json(
      { success: false, message: "Unauthorized." },
      { status: 401 },
    );
  }

  if (
    request.headers.get("origin") !== new URL(request.url).origin
  ) {
    return NextResponse.json(
      { success: false, message: "Invalid origin." },
      { status: 403 },
    );
  }

  if (
    !request.headers
      .get("content-type")
      ?.toLowerCase()
      .startsWith("application/json")
  ) {
    return NextResponse.json(
      { success: false, message: "JSON required." },
      { status: 415 },
    );
  }

  let body: unknown;

  try {
    body = await request.json();
  } catch {
    return NextResponse.json(
      { success: false, message: "Invalid JSON." },
      { status: 400 },
    );
  }

  if (
    !body ||
    typeof body !== "object" ||
    !("channel" in body) ||
    (body.channel !== "admin" && body.channel !== "customer")
  ) {
    return NextResponse.json(
      { success: false, message: "Choose admin or customer." },
      { status: 400 },
    );
  }

  const testOrderId = "TEST-KRINAY-001";

  const result =
    body.channel === "admin"
      ? await sendNewOrderWhatsApp({
          orderId: testOrderId,
          customerName: "Test Customer",
          phone: process.env.MSG91_ADMIN_WHATSAPP || "",
          product: "Athletic Scrubs x 1",
          amount: 1899,
          paymentMethod: "Prepaid",
          address: "Test Address, Delhi, 110001",
        })
      : await sendCustomerOrderConfirmedWhatsApp({
          orderId: testOrderId,
          customerName: "Test Customer",
          phone: process.env.MSG91_ADMIN_WHATSAPP || "",
          product: "Athletic Scrubs",
          color: "Mediterranean Olive",
          size: "M",
          quantity: 1,
          amount: 1899,
          paymentMethod: "Prepaid",
        });

  return NextResponse.json(
    {
      success: result.sent,
      channel: body.channel,
      notification: result,
    },
    { status: result.sent ? 200 : 409 },
  );
}
