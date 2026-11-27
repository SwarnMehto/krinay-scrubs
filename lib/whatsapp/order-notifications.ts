import "server-only";

import { randomUUID } from "node:crypto";
import Order from "@/models/Order";
import {
  sendCustomerOrderConfirmedWhatsApp,
  sendNewOrderWhatsApp,
  type Msg91Result,
} from "@/lib/whatsapp/msg91";

type Channel = "admin" | "customer";
type OrderInstance = InstanceType<typeof Order>;

export async function notifyOrderWhatsApp(
  order: OrderInstance,
  channel: Channel,
  retry = false,
) {
  const path = `whatsappNotifications.${channel}`;
  const notifiedAt = channel === "admin"
    ? "adminOrderNotifiedAt"
    : "customerOrderNotifiedAt";
  const token = randomUUID();
  const startedAt = new Date();
  const claim = await Order.findOneAndUpdate(
    {
      _id: order._id,
      [notifiedAt]: null,
      [`${path}.status`]: retry ? "failed" : { $exists: false },
      orderStatus: { $nin: ["cancelled", "returned"] },
      $or: [
        { paymentMethod: "prepaid", paymentStatus: "paid", inventoryDeducted: true },
        { paymentMethod: "cod", paymentStatus: "cod_pending", orderStatus: { $ne: "pending" } },
      ],
    },
    {
      $set: {
        [`${path}.status`]: "sending",
        [`${path}.token`]: token,
        [`${path}.startedAt`]: startedAt,
        [`${path}.completedAt`]: null,
        [`${path}.code`]: "",
        [`${path}.providerCode`]: "",
        [`${path}.message`]: "",
        [`${path}.requestId`]: "",
      },
      $push: {
        [`${path}.attempts`]: {
          $each: [{ token, startedAt, status: "sending" }],
          $slice: -20,
        },
      },
    },
    { new: true, timestamps: false },
  ).catch(() => {
    console.error(`[WHATSAPP_NOTIFICATION] ${JSON.stringify({ channel, event: "claim_failed" })}`);
    throw new Error("Unable to claim WhatsApp notification.");
  });
  if (!claim) {
    return { sent: false, skipped: "not_eligible_or_already_attempted" };
  }

  let result: Msg91Result;
  try {
    const product = claim.items
      .map((item) => `${item.name} x${item.quantity}`)
      .join(" | ");
    const size = claim.items.map((item) => {
      const parts = [
        item.topSize ? `Top ${item.topSize}` : "",
        item.bottomSize ? `Bottom ${item.bottomSize}` : "",
      ].filter(Boolean);
      return parts.length ? parts.join(" / ") : item.size;
    }).join(" | ");
    const payload = {
      orderId: claim.orderNumber,
      customerName: claim.customer.fullName,
      phone: claim.customer.phone,
      product,
      size,
      amount: claim.pricing.total,
      paymentStatus: claim.paymentStatus,
    };
    result = channel === "admin"
      ? await sendNewOrderWhatsApp({
          ...payload,
          size: claim.items.map((item) => `${item.name}: ${item.size}`).join(" | "),
          color: claim.items.map((item) => `${item.name}: ${item.color}`).join(" | "),
          embroidery: claim.items.some((item) => Boolean(item.embroidery?.enabled)),
        })
      : await sendCustomerOrderConfirmedWhatsApp(payload);
  } catch {
    result = {
      sent: false,
      outcome: "unknown",
      code: "UNEXPECTED_ERROR",
      error: "Notification outcome is unknown; review MSG91 logs.",
    };
  }

  const completedAt = new Date();
  const status = result.sent ? "accepted" : result.outcome;
  const code = result.sent ? "" : result.code;
  const providerCode = result.sent ? "" : result.providerCode ?? "";
  const message = result.sent ? "" : result.error;
  const requestId = result.sent ? result.requestId : "";
  const update = await Order.updateOne(
    { _id: claim._id, [`${path}.token`]: token, [`${path}.status`]: "sending" },
    {
      $set: {
        [`${path}.status`]: status,
        [`${path}.completedAt`]: completedAt,
        [`${path}.code`]: code,
        [`${path}.providerCode`]: providerCode,
        [`${path}.message`]: message,
        [`${path}.requestId`]: requestId,
        [`${path}.attempts.$[attempt].status`]: status,
        [`${path}.attempts.$[attempt].completedAt`]: completedAt,
        [`${path}.attempts.$[attempt].code`]: code,
        [`${path}.attempts.$[attempt].providerCode`]: providerCode,
        [`${path}.attempts.$[attempt].message`]: message,
        [`${path}.attempts.$[attempt].requestId`]: requestId,
        ...(result.sent ? { [notifiedAt]: completedAt } : {}),
      },
    },
    { arrayFilters: [{ "attempt.token": token }], timestamps: false },
  ).catch(() => {
    console.error(`[WHATSAPP_NOTIFICATION] ${JSON.stringify({ channel, event: "persistence_failed" })}`);
    throw new Error("Unable to persist WhatsApp notification outcome.");
  });
  if (update.matchedCount !== 1) {
    console.error(`[WHATSAPP_NOTIFICATION] ${JSON.stringify({ channel, event: "persistence_conflict" })}`);
    throw new Error("Unable to persist WhatsApp notification outcome.");
  }

  console.info(`[WHATSAPP_NOTIFICATION] ${JSON.stringify({ channel, status, code, providerCode })}`);
  return result.sent
    ? { sent: true, id: result.requestId }
    : { sent: false, error: result.error, code: result.code, outcome: result.outcome,
        ...(result.providerCode ? { providerCode: result.providerCode } : {}) };
}
