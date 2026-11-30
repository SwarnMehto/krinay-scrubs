import mongoose from "mongoose";
import { NextResponse } from "next/server";

import { connectDatabase } from "@/lib/mongodb";
import { requireAdmin } from "@/lib/require-admin";
import { getDelhiveryConfigurationStatus } from "@/lib/delhivery";
import { listNovemberShiprocketCandidates, selectShippingProvider } from "@/lib/shipping-booking";
import { runShiprocketOrderSync, safelyRunAutomaticShiprocketSync } from "@/lib/shiprocket-order-sync";
import { verifyShiprocketOrderByChannelId } from "@/lib/shiprocket";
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
    const novemberCandidates = await listNovemberShiprocketCandidates();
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
        inventoryDeducted: order.inventoryDeducted,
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
        shiprocketAutoSyncEligible: order.shiprocketAutoSyncEligible === true,
        shiprocketSync: {
          status: order.shiprocketSync?.status ?? (
            order.shiprocketOrderId && order.shiprocketShipmentId ? "synced" : "not_started"
          ),
          errorCode: order.shiprocketSync?.errorCode ?? "",
          startedAt: order.shiprocketSync?.startedAt ?? null,
          completedAt: order.shiprocketSync?.completedAt ?? null,
        },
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
      shiprocketSyncEnabled: process.env.SHIPROCKET_ADMIN_SYNC_ENABLED === "true",
      novemberShiprocketCandidates: novemberCandidates.map((order) => ({
        id: String(order._id),
        orderNumber: order.orderNumber,
        customerName: order.customer.fullName,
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
    if (!body || typeof body !== "object" || !("action" in body) ||
        (body.action !== "select" && body.action !== "sync-shiprocket" && body.action !== "verify-november")) {
      return NextResponse.json(
        { success: false, message: "Shipment booking is not available in this phase." },
        { status: 503 },
      );
    }
    if (
      !("orderId" in body) ||
      typeof body.orderId !== "string" ||
      !mongoose.Types.ObjectId.isValid(body.orderId) ||
      (body.action === "select" &&
        (!("provider" in body) || (body.provider !== "shiprocket" && body.provider !== "delhivery")))
    ) {
      return NextResponse.json({ success: false, message: "A valid order and provider are required." }, { status: 400 });
    }
    if (request.headers.get("origin") !== new URL(request.url).origin ||
        !request.headers.get("content-type")?.toLowerCase().startsWith("application/json")) {
      return NextResponse.json({ success: false, message: "Same-origin JSON request required." }, { status: 403 });
    }
    if (body.action === "verify-november") {
      await connectDatabase();
      const candidates = await listNovemberShiprocketCandidates();
      const candidate = candidates.find((order) => String(order._id) === body.orderId);
      if (!candidate) {
        return NextResponse.json({ success: false, message: "Order is not an eligible November candidate." }, { status: 409 });
      }
      const result = await verifyShiprocketOrderByChannelId(candidate.orderNumber);
      return NextResponse.json({ success: result.status !== "verification_failed", ...result }, {
        status: result.status === "verification_failed" ? 502 : 200,
      });
    }
    if (body.action === "sync-shiprocket") {
      await connectDatabase();
      const result = await runShiprocketOrderSync(body.orderId);
      return NextResponse.json({ success: result.status === "synced", ...result }, {
        status: result.status === "synced" ? 200 : result.status === "disabled" ? 503 : 409,
      });
    }
    if (!("provider" in body) || (body.provider !== "shiprocket" && body.provider !== "delhivery")) {
      return NextResponse.json({ success: false, message: "A valid provider is required." }, { status: 400 });
    }
    await connectDatabase();
    const selected = await selectShippingProvider(body.orderId, body.provider);
    if (selected) {
      const sync = body.provider === "shiprocket"
        ? await safelyRunAutomaticShiprocketSync(body.orderId)
        : null;
      return NextResponse.json({
        success: true, selectedShippingProvider: body.provider,
        message: sync ? `Provider selected. ${sync.message}` : "Provider selected. Booking remains disabled.",
      });
    }
    const existing = await Order.findById(body.orderId).select("selectedShippingProvider").lean();
    if (!existing) {
      return NextResponse.json({ success: false, message: "Order not found." }, { status: 404 });
    }
    if (existing.selectedShippingProvider === body.provider) {
      const sync = body.provider === "shiprocket"
        ? await safelyRunAutomaticShiprocketSync(body.orderId)
        : null;
      return NextResponse.json({
        success: true, selectedShippingProvider: body.provider,
        message: sync ? `Provider was already selected. ${sync.message}` : "Provider was already selected. Booking remains disabled.",
      });
    }
    return NextResponse.json(
      { success: false, message: "Provider selection is unavailable: the order is ineligible, already selected, or has existing shipping activity." },
      { status: 409 },
    );
  } catch {
    console.error("[ADMIN_SHIPPING_POST_ERROR]");
    return NextResponse.json({ success: false, message: "Unable to complete the shipping request. Check the order status before retrying." }, { status: 500 });
  }
}
