import "server-only";

import crypto from "crypto";
import type { QueryFilter } from "mongoose";
import Order from "@/models/Order";
import type { OrderDocument } from "@/models/Order";
import type { ShippingProvider } from "@/types/shipping";

const noLegacyShipment: QueryFilter<OrderDocument> = {
  activeShippingProvider: { $in: ["", null] },
  shiprocketOrderId: { $in: ["", null] },
  shiprocketShipmentId: { $in: ["", null] },
  awbCode: { $in: ["", null] },
  delhiveryShipmentRef: { $in: ["", null] },
  delhiveryAwb: { $in: ["", null] },
  delhiveryPickupRequestId: { $in: ["", null] },
  delhiveryOperationStatus: { $in: ["idle", null] },
  delhiveryOperationLockUntil: null,
  delhiveryStatus: { $in: ["not_started", null] },
  delhiveryPickupStatus: { $in: ["not_requested", "not_required", null] },
  "shippingProviders.shiprocket.orderId": { $in: ["", null] },
  "shippingProviders.shiprocket.shipmentId": { $in: ["", null] },
  "shippingProviders.shiprocket.awb": { $in: ["", null] },
  "shippingProviders.shiprocket.pickupRequestId": { $in: ["", null] },
  "shippingProviders.delhivery.orderId": { $in: ["", null] },
  "shippingProviders.delhivery.shipmentId": { $in: ["", null] },
  "shippingProviders.delhivery.awb": { $in: ["", null] },
  "shippingProviders.delhivery.pickupRequestId": { $in: ["", null] },
  "shippingAwbOperation.status": { $in: ["not_started", null] },
  "shippingPickupOperation.status": { $in: ["not_started", null] },
};

const eligibleOrder: QueryFilter<OrderDocument> = {
  orderStatus: { $in: ["confirmed", "processing"] },
  inventoryDeducted: true,
  $or: [
    { paymentMethod: "cod", paymentStatus: "cod_pending" },
    { paymentMethod: "prepaid", paymentStatus: "paid" },
  ],
};

export async function selectShippingProvider(orderId: string, provider: ShippingProvider) {
  return Order.findOneAndUpdate(
    {
      _id: orderId,
      ...noLegacyShipment,
      ...eligibleOrder,
      selectedShippingProvider: null,
      "shippingBooking.status": { $in: ["not_started", null] },
    },
    { $set: { selectedShippingProvider: provider, shippingProviderSelectedAt: new Date() } },
    { new: true, runValidators: true },
  );
}

export async function claimShippingBooking(orderId: string, provider: ShippingProvider) {
  const token = crypto.randomUUID();
  const order = await Order.findOneAndUpdate(
    {
      _id: orderId,
      ...noLegacyShipment,
      ...eligibleOrder,
      selectedShippingProvider: provider,
      "shippingBooking.status": { $in: ["not_started", null] },
    },
    {
      $set: {
        "shippingBooking.status": "processing",
        "shippingBooking.attemptToken": token,
        "shippingBooking.merchantReference": orderId,
        "shippingBooking.startedAt": new Date(),
        "shippingBooking.reconciliationStatus": "not_required",
        "shippingBooking.errorCode": "",
      },
    },
    { new: true, runValidators: true },
  );
  return order ? { token } : null;
}

export async function markShippingBookingUnknown(orderId: string, token: string) {
  return Order.findOneAndUpdate(
    {
      _id: orderId,
      "shippingBooking.status": "processing",
      "shippingBooking.attemptToken": token,
    },
    {
      $set: {
        "shippingBooking.status": "unknown",
        "shippingBooking.completedAt": new Date(),
        "shippingBooking.reconciliationStatus": "required",
        "shippingBooking.errorCode": "BOOKING_OUTCOME_UNKNOWN",
      },
    },
    { new: true, runValidators: true },
  );
}
