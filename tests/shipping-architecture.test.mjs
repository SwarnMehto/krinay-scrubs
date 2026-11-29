import test from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { readFileSync } from "node:fs";
import { runInThisContext } from "node:vm";
import path from "node:path";
import { createHmac, randomUUID } from "node:crypto";

const root = path.resolve(import.meta.dirname, "..");
const require = createRequire(import.meta.url);
const ts = require("typescript");

function loadModule(relativePath, overrides = {}) {
  const file = path.join(root, relativePath);
  const source = readFileSync(file, "utf8");
  const code = ts.transpileModule(source, {
    compilerOptions: { module: ts.ModuleKind.CommonJS, esModuleInterop: true },
  }).outputText;
  const mod = { exports: {} };
  const localRequire = createRequire(file);
  runInThisContext(`(function(require, module, exports) { ${code}\n})`)(
    (name) => {
      if (name in overrides) return overrides[name];
      if (name === "server-only") return {};
      if (name.startsWith("@/")) return loadModule(`${name.slice(2)}.ts`, overrides);
      return localRequire(name);
    },
    mod,
    mod.exports,
  );
  return mod.exports;
}

function atPath(object, key) {
  return key.split(".").reduce((value, part) => value?.[part], object);
}

function matches(object, filter) {
  return Object.entries(filter).every(([key, condition]) => {
    if (key === "$or") return condition.some((entry) => matches(object, entry));
    const value = atPath(object, key);
    if (condition && typeof condition === "object" && "$in" in condition) {
      return condition.$in.some((candidate) =>
        candidate === null ? value == null : value === candidate,
      );
    }
    return condition === null ? value == null : value === condition;
  });
}

function setPath(object, key, value) {
  const parts = key.split(".");
  let current = object;
  for (const part of parts.slice(0, -1)) current = current[part] ??= {};
  current[parts.at(-1)] = value;
}

function bookingHarness(overrides = {}) {
  const order = {
    _id: "order-1",
    orderStatus: "confirmed",
    inventoryDeducted: true,
    paymentMethod: "cod",
    paymentStatus: "cod_pending",
    ...overrides,
  };
  const Order = {
    async findOneAndUpdate(filter, update) {
      if (!matches(order, filter)) return null;
      for (const [key, value] of Object.entries(update.$set)) setPath(order, key, value);
      return structuredClone(order);
    },
  };
  return {
    order,
    service: loadModule("lib/shipping-booking.ts", {
      "@/models/Order": { __esModule: true, default: Order },
    }),
  };
}

test("concurrent admin selections choose exactly one provider", async () => {
  const { order, service } = bookingHarness();
  const results = await Promise.all([
    service.selectShippingProvider(order._id, "shiprocket"),
    service.selectShippingProvider(order._id, "delhivery"),
  ]);
  assert.equal(results.filter(Boolean).length, 1);
  assert.equal(order.selectedShippingProvider, "shiprocket");
  assert.equal(await service.selectShippingProvider(order._id, "delhivery"), null);
});

test("checkout uniqueness index is partial and old Shiprocket fields remain readable", () => {
  const Order = loadModule("models/Order.ts").default;
  const index = Order.schema.indexes().find(([, options]) => options.name === "checkout_idempotency_unique");
  assert.ok(index);
  assert.equal(index[1].unique, true);
  assert.deepEqual(index[1].partialFilterExpression, { checkoutIdempotencyKey: { $type: "string" } });
  const legacy = Order.hydrate({
    orderNumber: "OLD-ORDER",
    shiprocketOrderId: "old-order",
    shiprocketShipmentId: "old-shipment",
    awbCode: "old-awb",
    trackingUrl: "https://example.test/track",
  });
  assert.equal(legacy.shiprocketShipmentId, "old-shipment");
  assert.equal(legacy.awbCode, "old-awb");
  assert.equal(legacy.trackingUrl, "https://example.test/track");
});

test("booking claim is single-use, provider-specific, and unknown outcomes never retry", async () => {
  const { order, service } = bookingHarness({ selectedShippingProvider: "delhivery" });
  assert.equal(await service.claimShippingBooking(order._id, "shiprocket"), null);
  const [first, second] = await Promise.all([
    service.claimShippingBooking(order._id, "delhivery"),
    service.claimShippingBooking(order._id, "delhivery"),
  ]);
  assert.equal([first, second].filter(Boolean).length, 1);
  assert.equal(order.shippingBooking.merchantReference, order._id);
  assert.equal(await service.markShippingBookingUnknown(order._id, "wrong-token"), null);
  await service.markShippingBookingUnknown(order._id, first.token);
  assert.equal(order.shippingBooking.status, "unknown");
  assert.equal(order.shippingBooking.reconciliationStatus, "required");
  assert.equal(await service.claimShippingBooking(order._id, "delhivery"), null);
  assert.equal(await service.selectShippingProvider(order._id, "shiprocket"), null);
});

test("legacy shipments, unpaid orders, inventory holds and cancellation cannot be claimed", async () => {
  for (const override of [
    { shiprocketShipmentId: "old-shipment" },
    { delhiveryAwb: "old-awb" },
    { delhiveryOperationStatus: "unknown_timeout" },
    { paymentMethod: "prepaid", paymentStatus: "pending" },
    { inventoryDeducted: false },
    { orderStatus: "cancelled" },
  ]) {
    const { order, service } = bookingHarness(override);
    assert.equal(await service.selectShippingProvider(order._id, "shiprocket"), null);
  }
  const prepaid = bookingHarness({ paymentMethod: "prepaid", paymentStatus: "paid" });
  assert.ok(await prepaid.service.selectShippingProvider(prepaid.order._id, "shiprocket"));
});

function checkoutHarness() {
  const orders = new Map();
  let inventoryDeductions = 0;
  let notifications = 0;
  let indexOptions;
  const Order = {
    collection: {
      async createIndex(_keys, options) {
        indexOptions = options;
        return options.name;
      },
    },
    findOne({ checkoutIdempotencyKey }) {
      return { select: async () => orders.get(checkoutIdempotencyKey) ?? null };
    },
    async exists() { return false; },
  };
  const inventory = {
    async releaseExpiredPrepaidReservations() {},
    async createOrderWithInventoryReservation(data) {
      await new Promise((resolve) => setTimeout(resolve, 10));
      if (orders.has(data.checkoutIdempotencyKey)) {
        throw Object.assign(new Error("duplicate"), { code: 11000 });
      }
      inventoryDeductions++;
      const order = {
        ...data,
        _id: "mongo-order",
        createdAt: new Date(),
        inventoryReservationStatus: "reserved",
        inventoryReservationExpiresAt: data.paymentMethod === "prepaid"
          ? new Date(Date.now() + 60000) : null,
        get(key) { return this[key]; },
      };
      orders.set(data.checkoutIdempotencyKey, order);
      return order;
    },
  };
  const overrides = {
    "next/server": { NextResponse: { json: (body, init = {}) => ({ body, status: init.status ?? 200 }) } },
    "@/models/Order": { __esModule: true, default: Order },
    "@/lib/mongodb": { connectDatabase: async () => {} },
    "@/lib/inventory": inventory,
    "@/lib/auth/account": { getAuthenticatedUserOrNull: async () => null },
    "@/lib/order-notifications": { safelyNotifyConfirmedOrder: async () => { notifications++; return {}; } },
    "@/data/products": { products: [{ id: "p1", name: "Product", slug: "product", image: "", inStock: true, stock: 5, colors: ["Blue"], sizes: ["M"], price: 100, productType: "other" }] },
    "@/lib/shipping": { calculateOrderCharges: (subtotal) => ({ discountedSubtotal: subtotal, shippingCharge: 99, codCharge: 0, total: subtotal + 99 }) },
    "@/lib/coupon": { calculateCouponDiscount: () => ({ couponCode: "", discount: 0 }) },
    "@/lib/size-pricing": { getProductSizeSurcharge: () => 0 },
    "@/lib/scrub-pricing": { getScrubSetBasePrice: () => 0 },
    "@/lib/is-apron-product": {},
    "@/lib/product-availability": { isProductComingSoon: () => false, COMING_SOON_PURCHASE_MESSAGE: "" },
  };
  const route = loadModule("app/api/orders/route.ts", overrides);
  const body = {
    customer: { fullName: "Test Customer", phone: "9876543210", addressLine1: "Example street", city: "City", state: "State", pinCode: "123456" },
    items: [{ productId: "p1", size: "M", color: "Blue", quantity: 1 }],
    paymentMethod: "cod",
  };
  const request = (key, payload = body) => new Request("http://local/api/orders", {
    method: "POST",
    headers: { "content-type": "application/json", "x-checkout-idempotency-key": key },
    body: JSON.stringify(payload),
  });
  return { route, body, request, orders, count: () => inventoryDeductions, notifications: () => notifications, indexOptions: () => indexOptions };
}

test("concurrent duplicate COD checkouts create and reserve only once", async () => {
  const h = checkoutHarness();
  const key = randomUUID();
  const [first, second] = await Promise.all([
    h.route.POST(h.request(key)),
    h.route.POST(h.request(key)),
  ]);
  assert.deepEqual([first.status, second.status].sort(), [200, 201]);
  assert.equal(first.body.order.id, second.body.order.id);
  assert.equal(h.orders.size, 1);
  assert.equal(h.count(), 1);
  assert.equal(h.notifications(), 1);
  assert.equal(h.indexOptions().unique, true);
  assert.deepEqual(h.indexOptions().partialFilterExpression, { checkoutIdempotencyKey: { $type: "string" } });
  const conflict = await h.route.POST(h.request(key, { ...h.body, paymentMethod: "prepaid" }));
  assert.equal(conflict.status, 409);
  assert.equal(h.orders.size, 1);
});

test("prepaid checkout retries reuse the order and do not notify before payment", async () => {
  const h = checkoutHarness();
  const key = randomUUID();
  const body = { ...h.body, paymentMethod: "prepaid" };
  const first = await h.route.POST(h.request(key, body));
  const replay = await h.route.POST(h.request(key, body));
  assert.equal(first.status, 201);
  assert.equal(replay.status, 200);
  assert.equal(replay.body.order.paymentStatus, "pending");
  assert.equal(h.count(), 1);
  assert.equal(h.notifications(), 0);
  assert.equal((await h.route.POST(h.request("invalid", body))).status, 400);
  const stored = [...h.orders.values()][0];
  stored.paymentStatus = "paid";
  assert.equal((await h.route.POST(h.request(key, body))).body.order.paymentStatus, "paid");
  stored.paymentStatus = "pending";
  stored.inventoryReservationExpiresAt = new Date(0);
  assert.equal((await h.route.POST(h.request(key, body))).status, 409);
  assert.equal(h.count(), 1);
});

test("browser retries keep the key and refuse changed unresolved checkout details", async () => {
  const previousStorage = globalThis.sessionStorage;
  const values = new Map();
  globalThis.sessionStorage = {
    getItem: (key) => values.get(key) ?? null,
    setItem: (key, value) => values.set(key, value),
    removeItem: (key) => values.delete(key),
  };
  try {
    const session = loadModule("lib/checkout-session.ts");
    const key = await session.getCheckoutAttemptKey('{"items":[1]}');
    assert.equal(await session.getCheckoutAttemptKey('{"items":[1]}'), key);
    await assert.rejects(session.getCheckoutAttemptKey('{"items":[2]}'), /previous checkout/i);
    session.clearCheckoutAttempt();
    assert.notEqual(await session.getCheckoutAttemptKey('{"items":[2]}'), key);
  } finally {
    if (previousStorage === undefined) delete globalThis.sessionStorage;
    else globalThis.sessionStorage = previousStorage;
  }
});

test("shipping API requires admin and cannot book a shipment", async () => {
  let authorized = false;
  let selections = 0;
  const route = loadModule("app/api/admin/shipping/route.ts", {
    "next/server": { NextResponse: { json: (body, init = {}) => ({ body, status: init.status ?? 200 }) } },
    "@/lib/require-admin": { requireAdmin: async () => authorized },
    "@/lib/mongodb": { connectDatabase: async () => {} },
    "@/lib/delhivery": { getDelhiveryConfigurationStatus: () => ({ configured: false, missing: [] }) },
    "@/lib/shipping-booking": { selectShippingProvider: async () => { selections++; return {}; } },
    "@/models/Order": { __esModule: true, default: {} },
  });
  const request = (body) => new Request("http://local/api/admin/shipping", {
    method: "POST",
    body: JSON.stringify(body),
  });
  const body = { action: "select", orderId: "507f1f77bcf86cd799439011", provider: "shiprocket" };
  assert.equal((await route.POST(request(body))).status, 401);
  assert.equal(selections, 0);
  authorized = true;
  assert.equal((await route.POST(request({ orderId: body.orderId }))).status, 503);
  assert.equal(selections, 0);
  assert.equal((await route.POST(request(body))).status, 200);
  assert.equal(selections, 1);
});

test("prepaid verification remains idempotent and does not book shipping", async () => {
  const previousSecret = process.env.RAZORPAY_KEY_SECRET;
  process.env.RAZORPAY_KEY_SECRET = "test-only-secret";
  let confirmations = 0;
  let deductions = 0;
  const order = {
    _id: "507f1f77bcf86cd799439011",
    orderNumber: "KRN-TEST",
    razorpayOrderId: "razorpay-order",
    paymentStatus: "pending",
    orderStatus: "pending",
    inventoryDeducted: true,
    get(key) { return this[key]; },
  };
  try {
    const route = loadModule("app/api/payments/verify/route.ts", {
      "next/server": { NextResponse: { json: (body, init = {}) => ({ body, status: init.status ?? 200 }) } },
      "@/lib/mongodb": { connectDatabase: async () => {} },
      "@/lib/inventory": {
        confirmPaidOrderAndReserveInventory: async (value, paymentId) => {
          confirmations++;
          value.paymentStatus = "paid";
          value.orderStatus = "confirmed";
          value.razorpayPaymentId = paymentId;
          return value;
        },
        deductInventoryForOrder: async () => { deductions++; },
      },
      "@/lib/order-notifications": { safelyNotifyConfirmedOrder: async () => ({}) },
      "@/lib/rewards": { awardOrderRewardIfEligible: async () => ({}) },
      "@/models/Order": { __esModule: true, default: { findById: async () => order } },
    });
    const payload = {
      krinayOrderId: order._id,
      razorpayOrderId: order.razorpayOrderId,
      razorpayPaymentId: "payment-1",
      razorpaySignature: createHmac("sha256", "test-only-secret")
        .update("razorpay-order|payment-1").digest("hex"),
    };
    const request = () => new Request("http://local/api/payments/verify", {
      method: "POST", body: JSON.stringify(payload),
    });
    assert.equal((await route.POST(request())).status, 200);
    assert.equal((await route.POST(request())).status, 200);
    assert.equal(confirmations, 1);
    assert.equal(deductions, 0);
    assert.equal(order.paymentStatus, "paid");
  } finally {
    if (previousSecret === undefined) delete process.env.RAZORPAY_KEY_SECRET;
    else process.env.RAZORPAY_KEY_SECRET = previousSecret;
  }
});
