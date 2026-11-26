import { NextResponse } from "next/server";

import { normalizeIdentity } from "@/lib/auth/identity";
import { sendOtp } from "@/lib/auth/otp";
import {
  TRACKING_OTP_REQUEST_MESSAGE,
} from "@/lib/auth/verification-proof";
import { connectDatabase } from "@/lib/mongodb";
import Order from "@/models/Order";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const genericResponse = () =>
  NextResponse.json(
    {
      success: true,
      message: TRACKING_OTP_REQUEST_MESSAGE,
    },
    {
      status: 202,
      headers: { "Cache-Control": "no-store" },
    },
  );

export async function POST(request: Request) {
  try {
    const body = (await request.json()) as {
      trackingId?: unknown;
      phone?: unknown;
    };
    const trackingId =
      typeof body.trackingId === "string"
        ? body.trackingId.trim().slice(0, 100)
        : "";
    const phone =
      typeof body.phone === "string"
        ? body.phone.trim().slice(0, 40)
        : "";

    let requestedPhone: string;
    try {
      const identity = normalizeIdentity(phone);
      if (identity.type !== "phone") return genericResponse();
      requestedPhone = identity.value;
    } catch {
      return genericResponse();
    }

    if (!trackingId) return genericResponse();

    await connectDatabase();
    const order = await Order.findOne({
      $or: [
        { orderNumber: trackingId.toUpperCase() },
        { awbCode: trackingId },
      ],
    })
      .select("customer.phone")
      .lean();

    if (!order?.customer?.phone) return genericResponse();

    let orderPhone: string;
    try {
      const identity = normalizeIdentity(order.customer.phone);
      if (identity.type !== "phone") return genericResponse();
      orderPhone = identity.value;
    } catch {
      return genericResponse();
    }

    if (orderPhone !== requestedPhone) return genericResponse();

    await sendOtp(requestedPhone);
    return genericResponse();
  } catch (error) {
    console.error("[ORDER_TRACK_OTP_REQUEST_ERROR]", error);
    return genericResponse();
  }
}
