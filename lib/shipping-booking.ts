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

const noUnclaimedShipment: QueryFilter<OrderDocument> = {
  ...noLegacyShipment,
  "shiprocketSync.status": { $in: [null] },
};

const eligibleOrder: QueryFilter<OrderDocument> = {
  orderStatus: { $in: ["confirmed", "processing"] },
  inventoryDeducted: true,
  $or: [
    { paymentMethod: "cod", paymentStatus: "cod_pending" },
    { paymentMethod: "prepaid", paymentStatus: "paid" },
  ],
};

export const november2026Start = new Date("2026-10-31T18:30:00Z");
export const november2026End = new Date("2026-11-30T18:30:00Z");

export async function listNovemberShiprocketCandidates() {
  return Order.find({
    ...noUnclaimedShipment,
    ...eligibleOrder,
    orderStatus: "confirmed",
    createdAt: { $gte: november2026Start, $lt: november2026End },
    shiprocketAutoSyncEligible: { $ne: true },
    selectedShippingProvider: { $in: ["shiprocket", null] },
    "shippingBooking.status": { $in: ["not_started", null] },
  }).select("orderNumber customer.fullName createdAt").sort({ createdAt: 1, _id: 1 }).lean();
}

export async function selectShippingProvider(orderId: string, provider: ShippingProvider) {
  return Order.findOneAndUpdate(
    {
      _id: orderId,
      ...noUnclaimedShipment,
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
      ...noUnclaimedShipment,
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

export async function claimShiprocketSync(orderId: string, automatic = false) {
  const token = crypto.randomUUID();
  const filter: QueryFilter<OrderDocument> = {
      _id: orderId,
      ...noLegacyShipment,
      ...eligibleOrder,
      ...(automatic ? {
        orderStatus: "confirmed",
        shiprocketAutoSyncEligible: true,
      } : {}),
      $and: [
        {
          $or: [
            { "shiprocketSync.status": null },
            {
              "shiprocketSync.status": "failed",
              "shiprocketSync.errorCode": /^AUTH_HTTP_[45]\d{2}$/,
            },
          ],
        },
        ...(!automatic ? [{
          $or: [
            { shiprocketAutoSyncEligible: true },
            { createdAt: { $lt: november2026Start } },
            { createdAt: { $gte: november2026End } },
          ],
        }] : []),
      ],
      "shippingBooking.status": { $in: ["not_started", null] },
  };
  const now = new Date();
  const fields = {
    "shiprocketSync.status": "processing",
    "shiprocketSync.attemptToken": token,
    "shiprocketSync.startedAt": now,
    "shiprocketSync.completedAt": null,
    "shiprocketSync.errorCode": "",
  };
  let order = await Order.findOneAndUpdate(
    { ...filter, selectedShippingProvider: "shiprocket" },
    { $set: fields },
    { new: true, runValidators: true },
  );
  if (!order && automatic) {
    order = await Order.findOneAndUpdate(
      { ...filter, selectedShippingProvider: null },
      { $set: { ...fields, selectedShippingProvider: "shiprocket", shippingProviderSelectedAt: now } },
      { new: true, runValidators: true },
    );
  }
  return order ? { order, token } : null;
}

export async function finishShiprocketSync(
  orderId: string,
  token: string,
  status: "synced" | "failed" | "unknown",
  errorCode = "",
  result?: { orderId: string; shipmentId: string; awbCode: string; courierName: string },
) {
  return Order.updateOne(
    { _id: orderId, "shiprocketSync.status": "processing", "shiprocketSync.attemptToken": token },
    { $set: {
      "shiprocketSync.status": status,
      "shiprocketSync.completedAt": new Date(),
      "shiprocketSync.errorCode": errorCode,
      ...(result ? {
        shiprocketOrderId: result.orderId,
        shiprocketShipmentId: result.shipmentId,
        ...(result.awbCode ? { awbCode: result.awbCode } : {}),
        ...(result.courierName ? { courierName: result.courierName } : {}),
      } : {}),
    } },
    { runValidators: true },
  );
}
