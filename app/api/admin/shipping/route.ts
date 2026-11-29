import mongoose from "mongoose";
import { NextResponse } from "next/server";

import { connectDatabase } from "@/lib/mongodb";
import { requireAdmin } from "@/lib/require-admin";
import { getDelhiveryConfigurationStatus } from "@/lib/delhivery";
import { selectShippingProvider } from "@/lib/shipping-booking";
import Order from "@/models/Order";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET() {
  if (!(await requireAdmin())) {
    return NextResponse.json({ success: false, message: "Unauthorized." }, { status: 401 });
  }
  try {
    await connectDatabase();
    const orders = await Order.find({}).sort({ createdAt: -1 }).limit(200).lean();
    return NextResponse.json({
      success: true,
      delhivery: getDelhiveryConfigurationStatus(),
      orders: orders.map((order) => ({
        id: String(order._id),
        orderNumber: order.orderNumber,
        customer: order.customer,
        items: order.items,
        pricing: order.pricing,
        paymentMethod: order.paymentMethod,
        paymentStatus: order.paymentStatus,
        orderStatus: order.orderStatus,
        selectedShippingProvider: order.selectedShippingProvider ?? "",
        bookingStatus: order.shippingBooking?.status ?? "not_started",
        reconciliationStatus: order.shippingBooking?.reconciliationStatus ?? "not_required",
        quotes: {
          shiprocket: order.shippingProviders?.shiprocket?.quote ?? null,
          delhivery: order.shippingProviders?.delhivery?.quote ?? null,
        },
        activeShippingProvider: order.activeShippingProvider ?? "",
        shiprocketOrderId: order.shiprocketOrderId ?? "",
        shiprocketShipmentId: order.shiprocketShipmentId ?? "",
        courierName: order.courierName ?? "",
        awbCode: order.awbCode ?? "",
        trackingUrl: order.trackingUrl ?? "",
        delhivery: {
          shipmentRef: order.delhiveryShipmentRef ?? "",
          awb: order.delhiveryAwb ?? "",
          status: order.delhiveryStatus ?? "not_started",
          labelUrl: order.delhiveryLabelUrl ?? "",
          labelStatus: order.delhiveryLabelStatus ?? "not_requested",
          pickupRequestId: order.delhiveryPickupRequestId ?? "",
          pickupStatus: order.delhiveryPickupStatus ?? "not_requested",
          operationStatus: order.delhiveryOperationStatus ?? "idle",
          trackingUrl: order.delhiveryTrackingUrl ?? "",
        },
        createdAt: order.createdAt,
      })),
    });
  } catch {
    console.error("[ADMIN_SHIPPING_GET_ERROR]");
    return NextResponse.json({ success: false, message: "Unable to load shipping orders." }, { status: 500 });
  }
}

export async function POST(request: Request) {
  if (!(await requireAdmin())) {
    return NextResponse.json({ success: false, message: "Unauthorized." }, { status: 401 });
  }
  try {
    const body: unknown = await request.json();
    if (!body || typeof body !== "object" || !("action" in body) || body.action !== "select") {
      return NextResponse.json(
        { success: false, message: "Shipment booking is not available in this phase." },
        { status: 503 },
      );
    }
    if (
      !("orderId" in body) ||
      typeof body.orderId !== "string" ||
      !mongoose.Types.ObjectId.isValid(body.orderId) ||
      !("provider" in body) ||
      (body.provider !== "shiprocket" && body.provider !== "delhivery")
    ) {
      return NextResponse.json({ success: false, message: "A valid order and provider are required." }, { status: 400 });
    }
    await connectDatabase();
    const selected = await selectShippingProvider(body.orderId, body.provider);
    if (selected) {
      return NextResponse.json({ success: true, selectedShippingProvider: body.provider, message: "Provider selected. Booking remains disabled." });
    }
    const existing = await Order.findById(body.orderId).select("selectedShippingProvider").lean();
    if (!existing) {
      return NextResponse.json({ success: false, message: "Order not found." }, { status: 404 });
    }
    if (existing.selectedShippingProvider === body.provider) {
      return NextResponse.json({ success: true, selectedShippingProvider: body.provider, message: "Provider was already selected. Booking remains disabled." });
    }
    return NextResponse.json(
      { success: false, message: "Provider selection is unavailable: the order is ineligible, already selected, or has existing shipping activity." },
      { status: 409 },
    );
  } catch {
    console.error("[ADMIN_SHIPPING_SELECT_ERROR]");
    return NextResponse.json({ success: false, message: "Unable to select shipping provider." }, { status: 500 });
  }
}
