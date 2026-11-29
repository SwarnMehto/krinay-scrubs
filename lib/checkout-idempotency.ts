import "server-only";

import crypto from "crypto";
import Order from "@/models/Order";

let indexPromise: Promise<string> | undefined;

export async function ensureCheckoutIdempotencyIndex() {
  if (!indexPromise) {
    indexPromise = Order.collection.createIndex(
      { checkoutIdempotencyKey: 1 },
      {
        name: "checkout_idempotency_unique",
        unique: true,
        partialFilterExpression: { checkoutIdempotencyKey: { $type: "string" } },
      },
    ).catch((error: unknown) => {
      indexPromise = undefined;
      throw error;
    });
  }
  await indexPromise;
}

export function checkoutRequestIdentity(key: string, body: unknown) {
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(key)) {
    throw new Error("A valid checkout idempotency key is required.");
  }
  return {
    key: crypto.createHash("sha256").update(key.toLowerCase()).digest("hex"),
    requestHash: crypto.createHash("sha256").update(JSON.stringify(body)).digest("hex"),
  };
}

export async function findCheckoutOrder(key: string) {
  return Order.findOne({ checkoutIdempotencyKey: key }).select("+checkoutRequestHash");
}
