import crypto from "crypto";
import { NextResponse } from "next/server";

import { connectDatabase } from "@/lib/mongodb";
import { requireAdmin } from "@/lib/require-admin";
import { getDelhiveryConfigurationStatus } from "@/lib/delhivery";
import Order from "@/models/Order";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET() {
  const auth = await requireAdmin();
  if (!auth) {
    return NextResponse.json(
      { success: false, message: "Unauthorized." },
      { status: 401 },
    );
  }

  try {
    await connectDatabase();
    const orders = await Order.find({})
      .sort({ createdAt: -1 })
      .limit(200)
      .lean();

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
        activeShippingProvider: order.activeShippingProvider ?? "",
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
          lastError: order.delhiveryLastError ?? "",
          trackingUrl: order.delhiveryTrackingUrl ?? "",
        },
        createdAt: order.createdAt,
      })),
    });
  } catch (error) {
    console.error("[ADMIN_SHIPPING_GET_ERROR]", error);
    return NextResponse.json(
      { success: false, message: "Unable to load shipping orders." },
      { status: 500 },
    );
  }
}

export async function POST(request: Request) {
  const auth = await requireAdmin();
  if (!auth) {
    return NextResponse.json(
      { success: false, message: "Unauthorized." },
      { status: 401 },
    );
  }

  try {
    const body = await request.json();
    const orderId = String(body.orderId ?? "").trim();
    if (!orderId) {
      return NextResponse.json(
        { success: false, message: "Order ID is required." },
        { status: 400 },
      );
    }

    await connectDatabase();
    let order = await Order.findById(orderId);
    if (!order) {
      return NextResponse.json(
        { success: false, message: "Order not found." },
        { status: 404 },
      );
    }

    if (order.orderStatus === "cancelled") {
      return NextResponse.json(
        { success: false, message: "Cancelled orders cannot be shipped." },
        { status: 409 },
      );
    }

    if (order.delhiveryShipmentRef || order.delhiveryAwb) {
      return NextResponse.json({
        success: true,
        alreadyCreated: true,
        message: "Delhivery shipment already exists for this order.",
      });
    }

    if (
      order.delhiveryOperationLockUntil &&
      order.delhiveryOperationLockUntil.getTime() > Date.now()
    ) {
      return NextResponse.json(
        { success: false, message: "Shipment creation is already in progress." },
        { status: 409 },
      );
    }

    if (order.paymentMethod === "prepaid" && order.paymentStatus !== "paid") {
      return NextResponse.json(
        { success: false, message: "Prepaid payment is not verified." },
        { status: 400 },
      );
    }

    if (order.paymentMethod === "cod" && order.paymentStatus !== "cod_pending") {
      return NextResponse.json(
        { success: false, message: "COD payment status is not eligible." },
        { status: 400 },
      );
    }

    if (!/^\d{6}$/.test(order.customer.pinCode)) {
      return NextResponse.json(
        { success: false, message: "Invalid customer PIN code." },
        { status: 400 },
      );
    }

    const operationToken =
      crypto.randomBytes(16).toString("hex");
    const now = new Date();
    const claimedOrder =
      await Order.findOneAndUpdate(
        {
          _id: order._id,
          orderStatus: { $ne: "cancelled" },
          $or: [
            { delhiveryOperationLockUntil: null },
            { delhiveryOperationLockUntil: { $exists: false } },
            { delhiveryOperationLockUntil: { $lte: now } },
          ],
        },
        {
          $set: {
            delhiveryOperationToken: operationToken,
            delhiveryOperationStatus: "processing",
            delhiveryOperationLockUntil:
              new Date(now.getTime() + 2 * 60 * 1000),
          },
        },
        { new: true },
      );

    if (!claimedOrder) {
      return NextResponse.json(
        {
          success: false,
          message: "Order is cancelled or shipment creation is already in progress.",
        },
        { status: 409 },
      );
    }

    order = claimedOrder;

    const delhivery = getDelhiveryConfigurationStatus();
    if (!delhivery.configured) {
      order.delhiveryOperationStatus = "failed";
      order.delhiveryLastError =
        `Delhivery configuration missing: ${delhivery.missing.join(", ")}`;
      await order.save();

      return NextResponse.json(
        {
          success: false,
          message: "Delhivery account configuration is incomplete.",
          missing: delhivery.missing,
        },
        { status: 503 },
      );
    }

    order.delhiveryOperationStatus = "unknown_timeout";
    order.delhiveryLastError =
      "Delhivery API specification is not yet wired for account-specific production endpoints.";
    await order.save();

    return NextResponse.json(
      {
        success: false,
        message:
          "Delhivery manifest operation is blocked until the official account-specific API specification is verified.",
      },
      { status: 503 },
    );
  } catch (error) {
    console.error("[ADMIN_DELHIVERY_MANIFEST_ERROR]", error);
    return NextResponse.json(
      { success: false, message: "Unable to process shipment request." },
      { status: 500 },
    );
  }
}
