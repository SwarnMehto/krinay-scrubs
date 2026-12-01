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
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2017, esModuleInterop: true },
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
    if (key === "$and") return condition.every((entry) => matches(object, entry));
    const value = atPath(object, key);
    if (condition instanceof RegExp) return typeof value === "string" && condition.test(value);
    if (condition && typeof condition === "object" && "$in" in condition) {
      return condition.$in.some((candidate) =>
        candidate === null ? value == null : value === candidate,
      );
    }
    if (condition && typeof condition === "object" && !(condition instanceof Date)) {
      return Object.entries(condition).every(([operator, candidate]) => {
        if (operator === "$ne") return value !== candidate;
        if (operator === "$lt") return value != null && value < candidate;
        if (operator === "$gte") return value != null && value >= candidate;
        throw new Error(`Unsupported test operator: ${operator}`);
      });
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

function shiprocketSyncHarness(paymentMethod = "cod", admin = true) {
  const order = {
    _id: "507f1f77bcf86cd799439011",
    orderNumber: "TEST-ORDER",
    createdAt: new Date("2026-01-01T00:00:00Z"),
    orderStatus: "confirmed",
    inventoryDeducted: true,
    paymentMethod,
    paymentStatus: paymentMethod === "cod" ? "cod_pending" : "paid",
    selectedShippingProvider: "shiprocket",
    customer: { fullName: "Test", phone: "9876543210", addressLine1: "Test street",
      city: "Test", state: "Test", pinCode: "123456", country: "India" },
    items: [{ productId: "test", name: "Test", size: "M", color: "Blue", quantity: 1, price: 100 }],
    pricing: { shippingCharge: 0, codCharge: 0, discount: 0, subtotal: 100 },
    async save() {},
  };
  const Order = {
    async findOneAndUpdate(filter, update) {
      if (!matches(order, filter)) return null;
      for (const [key, value] of Object.entries(update.$set)) setPath(order, key, value);
      return order;
    },
    async updateOne(filter, update) {
      if (!matches(order, filter)) return { matchedCount: 0 };
      for (const [key, value] of Object.entries(update.$set)) setPath(order, key, value);
      return { matchedCount: 1 };
    },
    findById() {
      return { select: () => ({ lean: async () => ({ selectedShippingProvider: order.selectedShippingProvider }) }) };
    },
  };
  const model = { __esModule: true, default: Order };
  const booking = loadModule("lib/shipping-booking.ts", { "@/models/Order": model });
  const shiprocket = loadModule("lib/shiprocket.ts", { "@/models/Order": model });
  const sync = loadModule("lib/shiprocket-order-sync.ts", {
    "@/lib/shipping-booking": booking,
    "@/lib/shiprocket": shiprocket,
  });
  const route = loadModule("app/api/admin/shipping/route.ts", {
    "next/server": { NextResponse: { json: (body, init = {}) => ({ body, status: init.status ?? 200 }) } },
    "@/lib/require-admin": { requireAdmin: async () => admin ? {} : null },
    "@/lib/mongodb": { connectDatabase: async () => {} },
    "@/lib/delhivery": { getDelhiveryConfigurationStatus: () => ({ configured: false, missing: [] }) },
    "@/lib/shipping-booking": booking,
    "@/lib/shiprocket-order-sync": sync,
    "@/models/Order": model,
  });
  const request = () => new Request("http://local/api/admin/shipping", {
    method: "POST",
    headers: { "content-type": "application/json", origin: "http://local" },
    body: JSON.stringify({ action: "sync-shiprocket", orderId: order._id }),
  });
  return { order, model: Order, route, request, sync, booking };
}

async function withMockShiprocket(run) {
  const keys = ["SHIPROCKET_ADMIN_SYNC_ENABLED", "SHIPROCKET_API_EMAIL", "SHIPROCKET_API_PASSWORD", "SHIPROCKET_PICKUP_LOCATION"];
  const previous = Object.fromEntries(keys.map((key) => [key, process.env[key]]));
  const originalFetch = globalThis.fetch;
  process.env.SHIPROCKET_ADMIN_SYNC_ENABLED = "true";
  process.env.SHIPROCKET_API_EMAIL = "test@example.test";
  process.env.SHIPROCKET_API_PASSWORD = "mock-password";
  process.env.SHIPROCKET_PICKUP_LOCATION = "test-warehouse";
  try {
    await run();
  } finally {
    globalThis.fetch = originalFetch;
    for (const key of keys) {
      if (previous[key] === undefined) delete process.env[key];
      else process.env[key] = previous[key];
    }
  }
}

test("admin Shiprocket sync handles COD and prepaid once under concurrent clicks", async () => {
  await withMockShiprocket(async () => {
    for (const paymentMethod of ["cod", "prepaid"]) {
      const { order, route, request } = shiprocketSyncHarness(paymentMethod);
      const paths = [];
      globalThis.fetch = async (url, options) => {
        paths.push(new URL(url).pathname);
        if (url.endsWith("/auth/login")) return Response.json({ token: "mock-token" });
        assert.ok(url.endsWith("/orders/create/adhoc"));
        assert.equal(JSON.parse(options.body).payment_method, paymentMethod === "cod" ? "COD" : "Prepaid");
        return Response.json({ order_id: 123, shipment_id: 456 });
      };
      const results = await Promise.all([route.POST(request()), route.POST(request())]);
      assert.deepEqual(results.map((result) => result.status).sort(), [200, 409]);
      assert.equal(order.shiprocketSync.status, "synced");
      assert.equal(order.shiprocketOrderId, "123");
      assert.equal(order.shiprocketShipmentId, "456");
      assert.deepEqual(paths, ["/v1/external/auth/login", "/v1/external/orders/create/adhoc"]);
      assert.equal((await route.POST(request())).status, 409);
      assert.equal(paths.length, 2);
    }
  });
});

test("disabled, ineligible or Delhivery-selected orders cannot call Shiprocket", async () => {
  await withMockShiprocket(async () => {
    const { order, route, request } = shiprocketSyncHarness();
    let calls = 0;
    globalThis.fetch = async () => { calls++; throw new Error("unexpected network request"); };
    delete process.env.SHIPROCKET_ADMIN_SYNC_ENABLED;
    assert.equal((await route.POST(request())).status, 503);
    process.env.SHIPROCKET_ADMIN_SYNC_ENABLED = "true";
    order.selectedShippingProvider = "delhivery";
    assert.equal((await route.POST(request())).status, 409);
    order.selectedShippingProvider = "shiprocket";
    order.paymentMethod = "prepaid";
    order.paymentStatus = "pending";
    assert.equal((await route.POST(request())).status, 409);
    order.paymentStatus = "paid";
    order.delhiveryAwb = "existing";
    assert.equal((await route.POST(request())).status, 409);
    assert.equal(calls, 0);
  });
});

test("November backfill lists only local candidates and blocks existing November orders", async () => {
  const base = {
    orderStatus: "confirmed", inventoryDeducted: true, paymentMethod: "cod",
    paymentStatus: "cod_pending", createdAt: new Date("2026-10-31T18:30:00Z"),
  };
  const orders = [
    base,
    { ...base, createdAt: new Date("2026-11-30T18:29:59.999Z") },
    { ...base, createdAt: new Date("2026-10-31T18:29:59.999Z") },
    { ...base, createdAt: new Date("2026-11-30T18:30:00Z") },
    { ...base, orderStatus: "cancelled" },
    { ...base, paymentMethod: "prepaid", paymentStatus: "pending" },
    { ...base, shiprocketOrderId: "existing" },
    { ...base, shiprocketSync: { status: "unknown" } },
    { ...base, selectedShippingProvider: "delhivery" },
    { ...base, shiprocketAutoSyncEligible: true },
  ];
  const booking = loadModule("lib/shipping-booking.ts", {
    "@/models/Order": { __esModule: true, default: {
      find: (filter) => ({
        select: () => ({ sort: () => ({ lean: async () => orders.filter((order) => matches(order, filter)) }) }),
      }),
    } },
  });
  assert.equal((await booking.listNovemberShiprocketCandidates()).length, 2);
  await withMockShiprocket(async () => {
    const { order, route, request, sync } = shiprocketSyncHarness();
    order.createdAt = base.createdAt;
    globalThis.fetch = async () => { throw new Error("unexpected network request"); };
    assert.equal((await route.POST(request())).status, 409);
    assert.equal((await sync.safelyRunAutomaticShiprocketSync(order._id)).status, "unavailable");
    assert.equal(order.shiprocketSync, undefined);
  });
});

test("automatic sync atomically selects Shiprocket for new eligible orders", async () => {
  await withMockShiprocket(async () => {
    for (const paymentMethod of ["cod", "prepaid"]) {
      const { order, sync } = shiprocketSyncHarness(paymentMethod);
      let creates = 0;
      globalThis.fetch = async (url) => {
        if (url.endsWith("/auth/login")) return Response.json({ token: "mock-token" });
        assert.ok(url.endsWith("/orders/create/adhoc"));
        creates++;
        return Response.json({ order_id: 123, shipment_id: 456 });
      };
      assert.equal((await sync.safelyRunAutomaticShiprocketSync(order._id)).status, "unavailable");
      order.shiprocketAutoSyncEligible = true;
      process.env.SHIPROCKET_ADMIN_SYNC_ENABLED = "false";
      assert.equal((await sync.safelyRunAutomaticShiprocketSync(order._id)).status, "disabled");
      process.env.SHIPROCKET_ADMIN_SYNC_ENABLED = "true";
      order.selectedShippingProvider = "delhivery";
      assert.equal((await sync.safelyRunAutomaticShiprocketSync(order._id)).status, "unavailable");
      order.selectedShippingProvider = undefined;
      const correctPaymentStatus = order.paymentStatus;
      order.paymentStatus = "pending";
      assert.equal((await sync.safelyRunAutomaticShiprocketSync(order._id)).status, "unavailable");
      order.paymentStatus = correctPaymentStatus;
      const results = await Promise.all([
        sync.safelyRunAutomaticShiprocketSync(order._id),
        sync.safelyRunAutomaticShiprocketSync(order._id),
      ]);
      assert.deepEqual(results.map((result) => result.status).sort(), ["synced", "unavailable"]);
      assert.equal(creates, 1);
      assert.equal(order.selectedShippingProvider, "shiprocket");
      assert.ok(order.shippingProviderSelectedAt instanceof Date);
    }
  });
});

test("automatic claims accept confirmed eligible COD and paid prepaid orders with either allowed provider", async () => {
  for (const [paymentMethod, paymentStatus] of [["cod", "cod_pending"], ["prepaid", "paid"]]) {
    for (const selectedShippingProvider of [null, "shiprocket"]) {
      const { order, service } = bookingHarness({
        shiprocketAutoSyncEligible: true,
        paymentMethod,
        paymentStatus,
        selectedShippingProvider,
      });
      const claims = await Promise.all([
        service.claimShiprocketSync(order._id, true),
        service.claimShiprocketSync(order._id, true),
      ]);
      assert.equal(claims.filter(Boolean).length, 1);
      assert.equal(order.selectedShippingProvider, "shiprocket");
      assert.equal(order.shiprocketSync.status, "processing");
      if (selectedShippingProvider === null) {
        assert.ok(order.shippingProviderSelectedAt instanceof Date);
      }
    }
  }
});

test("automatic claims reject ineligible status, payment, inventory and historical orders", async () => {
  const invalid = [
    ...["processing", "cancelled", "refunded", "shipped", "fulfilled", "delivered"].map(
      (orderStatus) => ({ orderStatus }),
    ),
    { inventoryDeducted: false },
    { paymentMethod: "cod", paymentStatus: "pending" },
    { paymentMethod: "cod", paymentStatus: "paid" },
    { paymentMethod: "cod", paymentStatus: "refunded" },
    { paymentMethod: "prepaid", paymentStatus: "pending" },
    { paymentMethod: "prepaid", paymentStatus: "refunded" },
    { paymentMethod: "prepaid", paymentStatus: "cod_pending" },
    { selectedShippingProvider: "delhivery" },
    { shiprocketAutoSyncEligible: false, createdAt: new Date("2026-11-15T00:00:00Z") },
    { shiprocketAutoSyncEligible: undefined, createdAt: new Date("2026-11-15T00:00:00Z") },
  ];
  for (const override of invalid) {
    const { order, service } = bookingHarness({
      shiprocketAutoSyncEligible: true,
      selectedShippingProvider: null,
      ...override,
    });
    assert.equal(await service.claimShiprocketSync(order._id, true), null, JSON.stringify(override));
    assert.equal(order.shiprocketSync, undefined);
  }
  const future = bookingHarness({
    shiprocketAutoSyncEligible: true,
    selectedShippingProvider: null,
    createdAt: new Date("2026-11-30T12:00:00Z"),
  });
  assert.ok(await future.service.claimShiprocketSync(future.order._id, true));
});

test("automatic claims preserve existing courier and shipping operation guards", async () => {
  for (const override of [
    { activeShippingProvider: "shiprocket" },
    { shiprocketOrderId: "existing" },
    { shiprocketShipmentId: "existing" },
    { awbCode: "existing" },
    { delhiveryShipmentRef: "existing" },
    { delhiveryAwb: "existing" },
    { delhiveryPickupRequestId: "existing" },
    { delhiveryOperationStatus: "unknown_timeout" },
    { delhiveryOperationLockUntil: new Date() },
    { delhiveryStatus: "manifested" },
    { delhiveryPickupStatus: "requested" },
    { shippingProviders: { shiprocket: { orderId: "existing" } } },
    { shippingProviders: { delhivery: { shipmentId: "existing" } } },
    { shippingAwbOperation: { status: "processing" } },
    { shippingPickupOperation: { status: "unknown" } },
    { shippingBooking: { status: "processing" } },
  ]) {
    const { order, service } = bookingHarness({
      shiprocketAutoSyncEligible: true,
      selectedShippingProvider: null,
      ...override,
    });
    assert.equal(await service.claimShiprocketSync(order._id, true), null, JSON.stringify(override));
  }
});

test("failed sync claims require an explicit pre-creation authentication rejection", async () => {
  for (const errorCode of ["AUTH_HTTP_400", "AUTH_HTTP_401", "AUTH_HTTP_403", "AUTH_HTTP_500"]) {
    const { order, service } = bookingHarness({
      shiprocketAutoSyncEligible: true,
      selectedShippingProvider: "shiprocket",
      shiprocketSync: { status: "failed", errorCode },
    });
    assert.ok(await service.claimShiprocketSync(order._id, true), errorCode);
    assert.equal(order.shiprocketSync.errorCode, "");
  }
  for (const syncState of [
    { status: "failed" },
    { status: "failed", errorCode: "AUTH_FAILED" },
    { status: "failed", errorCode: "AUTH_TIMEOUT" },
    { status: "failed", errorCode: "AUTH_HTTP_200" },
    { status: "failed", errorCode: "AUTH_HTTP_401_extra" },
    { status: "failed", errorCode: "PROVIDER_HTTP_401" },
    { status: "unknown", errorCode: "TIMEOUT" },
    { status: "unknown", errorCode: "AUTH_HTTP_401" },
    { status: "processing", errorCode: "AUTH_HTTP_401" },
    { status: "synced", errorCode: "AUTH_HTTP_401" },
  ]) {
    const { order, service } = bookingHarness({
      shiprocketAutoSyncEligible: true,
      selectedShippingProvider: "shiprocket",
      shiprocketSync: syncState,
    });
    assert.equal(await service.claimShiprocketSync(order._id, true), null, JSON.stringify(syncState));
    assert.equal(await service.claimShiprocketSync(order._id, false), null, JSON.stringify(syncState));
  }
});

test("automatic sync cannot race a Delhivery selection into a second provider", async () => {
  await withMockShiprocket(async () => {
    const { order, sync, booking } = shiprocketSyncHarness();
    order.shiprocketAutoSyncEligible = true;
    order.selectedShippingProvider = undefined;
    let creates = 0;
    globalThis.fetch = async (url) => {
      if (url.endsWith("/auth/login")) return Response.json({ token: "mock-token" });
      assert.ok(url.endsWith("/orders/create/adhoc"));
      creates++;
      return Response.json({ order_id: 123, shipment_id: 456 });
    };
    const [automatic, delhivery] = await Promise.all([
      sync.safelyRunAutomaticShiprocketSync(order._id),
      booking.selectShippingProvider(order._id, "delhivery"),
    ]);
    if (delhivery) {
      assert.equal(order.selectedShippingProvider, "delhivery");
      assert.equal(automatic.status, "unavailable");
      assert.equal(creates, 0);
    } else {
      assert.equal(order.selectedShippingProvider, "shiprocket");
      assert.equal(automatic.status, "synced");
      assert.equal(creates, 1);
    }
  });
});

test("November candidate identities are returned only to an authorized admin", async () => {
  let authorized = false;
  const candidates = [{
    _id: "candidate", orderNumber: "TEST-NOVEMBER",
    customer: { fullName: "Example Customer" }, createdAt: new Date("2026-11-15T00:00:00Z"),
  }];
  const route = loadModule("app/api/admin/shipping/route.ts", {
    "next/server": { NextResponse: { json: (body, init = {}) => ({ body, status: init.status ?? 200 }) } },
    "@/lib/require-admin": { requireAdmin: async () => authorized },
    "@/lib/mongodb": { connectDatabase: async () => {} },
    "@/lib/delhivery": { getDelhiveryConfigurationStatus: () => ({ configured: false, missing: [] }) },
    "@/lib/shipping-booking": { listNovemberShiprocketCandidates: async () => candidates },
    "@/lib/shiprocket-order-sync": {},
    "@/models/Order": { __esModule: true, default: {
      find: () => ({ sort: () => ({ limit: () => ({ lean: async () => [] }) }) }),
    } },
  });
  assert.equal((await route.GET()).status, 401);
  authorized = true;
  const response = await route.GET();
  assert.equal(response.status, 200);
  assert.deepEqual(response.body.novemberShiprocketCandidates, [{
    id: "candidate", orderNumber: "TEST-NOVEMBER",
    customerName: "Example Customer", createdAt: candidates[0].createdAt,
  }]);
});

function lookupPage(records, { total = records.length, page = 1, perPage = 100, pages = total ? Math.ceil(total / perPage) : 0, next } = {}) {
  return {
    data: records,
    meta: { pagination: {
      total, count: records.length, per_page: perPage, current_page: page, total_pages: pages,
      links: next ? { next } : {},
    } },
  };
}

test("read-only lookup requires exact channel ID and complete pagination", async () => {
  await withMockShiprocket(async () => {
    for (const scenario of [
      { pages: [lookupPage([])], expected: "not_found" },
      { pages: [lookupPage([{ channel_order_id: "TEST-ORDER-extra" }])], expected: "not_found" },
      { pages: [
        lookupPage([{ channel_order_id: "TEST-ORDER-extra" }], {
          total: 2, perPage: 1, pages: 2,
          next: "https://apiv2.shiprocket.in/v1/external/orders?page=2",
        }),
        lookupPage([{ channel_order_id: "other" }], { total: 2, page: 2, perPage: 1, pages: 2 }),
      ], expected: "not_found" },
      { pages: [
        lookupPage([{ channel_order_id: "other" }], {
          total: 2, perPage: 1, pages: 2,
          next: "https://apiv2.shiprocket.in/v1/external/orders?page=2",
        }),
        lookupPage([{ channel_order_id: "TEST-ORDER" }], { total: 2, page: 2, perPage: 1, pages: 2 }),
      ], expected: "found" },
      { pages: [
        lookupPage([{ channel_order_id: "other" }], { total: 2, perPage: 1, pages: 2 }),
        lookupPage([{ channel_order_id: "TEST-ORDER" }], { total: 2, page: 2, perPage: 1, pages: 2 }),
      ], expected: "found" },
      { pages: [
        lookupPage([{ channel_order_id: "TEST-ORDER" }], {
          total: 2, perPage: 1, pages: 2,
          next: "https://apiv2.shiprocket.in/v1/external/orders?page=2",
        }),
        { data: [] },
      ], expected: "verification_failed" },
    ]) {
      const service = loadModule("lib/shiprocket.ts", { "@/models/Order": { __esModule: true, default: {} } });
      let requests = 0;
      globalThis.fetch = async (url, options) => {
        if (url.endsWith("/auth/login")) return Response.json({ token: "mock-token" });
        const parsed = new URL(url);
        assert.equal(parsed.pathname, "/v1/external/orders");
        assert.equal(options.method, "GET");
        assert.equal(parsed.searchParams.get("filter_by"), "channel_order_id");
        assert.equal(parsed.searchParams.get("filter"), "TEST-ORDER");
        assert.equal(parsed.searchParams.get("page"), String(++requests));
        return Response.json(scenario.pages[requests - 1]);
      };
      assert.equal((await service.verifyShiprocketOrderByChannelId("TEST-ORDER")).status, scenario.expected);
      assert.equal(requests, scenario.pages.length);
    }
  });
});

test("read-only lookup fails closed on API errors, timeouts and incomplete pagination", async () => {
  await withMockShiprocket(async () => {
    const originalSetTimeout = globalThis.setTimeout;
    try {
      for (const scenario of ["auth", "http", "timeout", "missing-meta", "missing-next", "invalid-next", "bad-count", "error-status"]) {
        const service = loadModule("lib/shiprocket.ts", { "@/models/Order": { __esModule: true, default: {} } });
        globalThis.fetch = async (url, options) => {
          if (url.endsWith("/auth/login")) {
            return scenario === "auth" ? Response.json({ message: "private" }, { status: 401 }) : Response.json({ token: "mock-token" });
          }
          assert.equal(new URL(url).pathname, "/v1/external/orders");
          if (scenario === "http") return Response.json({ message: "private" }, { status: 503 });
          if (scenario === "timeout") return new Promise((_resolve, reject) => {
            options.signal.addEventListener("abort", () => reject(new Error("aborted")));
          });
          if (scenario === "missing-meta") return Response.json({ data: [] });
          if (scenario === "missing-next") return Response.json(lookupPage([{ channel_order_id: "other" }], { total: 2, perPage: 1, pages: 2 }));
          if (scenario === "invalid-next") return Response.json(lookupPage([{ channel_order_id: "other" }], {
            total: 2, perPage: 1, pages: 2, next: "https://other.invalid/v1/external/orders?page=2",
          }));
          const result = lookupPage([]);
          if (scenario === "error-status") return Response.json({ ...result, status: "failed" });
          result.meta.pagination.count = 1;
          return Response.json(result);
        };
        if (scenario === "timeout") globalThis.setTimeout = (callback) => originalSetTimeout(callback, 1);
        const result = await service.verifyShiprocketOrderByChannelId("TEST-ORDER");
        globalThis.setTimeout = originalSetTimeout;
        assert.equal(result.status, "verification_failed");
        assert.doesNotMatch(JSON.stringify(result), /private/);
        if (scenario === "timeout") assert.equal(result.errorCode, "TIMEOUT");
        if (scenario === "auth") assert.equal(result.errorCode, "AUTH_HTTP_401");
        if (scenario === "http") assert.equal(result.errorCode, "PROVIDER_HTTP_503");
      }
    } finally {
      globalThis.setTimeout = originalSetTimeout;
    }
  });
});

test("read-only lookup reports missing credentials without calling Shiprocket", async () => {
  await withMockShiprocket(async () => {
    const service = loadModule("lib/shiprocket.ts", { "@/models/Order": { __esModule: true, default: {} } });
    let calls = 0;
    globalThis.fetch = async () => { calls++; throw new Error("unexpected network request"); };
    const email = process.env.SHIPROCKET_API_EMAIL;
    delete process.env.SHIPROCKET_API_EMAIL;
    assert.equal((await service.verifyShiprocketOrderByChannelId("TEST-ORDER")).errorCode, "MISSING_SHIPROCKET_API_EMAIL");
    process.env.SHIPROCKET_API_EMAIL = email;
    delete process.env.SHIPROCKET_API_PASSWORD;
    assert.equal((await service.verifyShiprocketOrderByChannelId("TEST-ORDER")).errorCode, "MISSING_SHIPROCKET_API_PASSWORD");
    assert.equal(calls, 0);
  });
});

test("November verification checks authorization and only accepts current candidates", async () => {
  let authorized = false;
  const id = "507f1f77bcf86cd799439011";
  let lookups = 0;
  const route = loadModule("app/api/admin/shipping/route.ts", {
    "next/server": { NextResponse: { json: (body, init = {}) => ({ body, status: init.status ?? 200 }) } },
    "@/lib/require-admin": { requireAdmin: async () => authorized },
    "@/lib/mongodb": { connectDatabase: async () => {} },
    "@/lib/delhivery": {},
    "@/lib/shipping-booking": { listNovemberShiprocketCandidates: async () => [{ _id: id, orderNumber: "TEST-ORDER" }] },
    "@/lib/shiprocket-order-sync": {},
    "@/lib/shiprocket": { verifyShiprocketOrderByChannelId: async (number) => {
      assert.equal(number, "TEST-ORDER");
      lookups++;
      return { status: "not_found" };
    } },
    "@/models/Order": { __esModule: true, default: {} },
  });
  const request = (orderId, origin = "http://local") => new Request("http://local/api/admin/shipping", {
    method: "POST", headers: { "content-type": "application/json", origin },
    body: JSON.stringify({ action: "verify-november", orderId }),
  });
  assert.equal((await route.POST(request(id))).status, 401);
  authorized = true;
  assert.equal((await route.POST(request(id, "http://other"))).status, 403);
  assert.equal((await route.POST(request("507f1f77bcf86cd799439012"))).status, 409);
  assert.equal(lookups, 0);
  assert.equal((await route.POST(request(id))).body.status, "not_found");
  assert.equal(lookups, 1);
});

test("selecting Shiprocket triggers one automatic sync for a new eligible order", async () => {
  await withMockShiprocket(async () => {
    const { order, route } = shiprocketSyncHarness();
    order.shiprocketAutoSyncEligible = true;
    order.selectedShippingProvider = undefined;
    let creates = 0;
    globalThis.fetch = async (url) => {
      if (url.endsWith("/auth/login")) return Response.json({ token: "mock-token" });
      assert.ok(url.endsWith("/orders/create/adhoc"));
      creates++;
      return Response.json({ order_id: 123, shipment_id: 456 });
    };
    const request = () => new Request("http://local/api/admin/shipping", {
      method: "POST",
      headers: { "content-type": "application/json", origin: "http://local" },
      body: JSON.stringify({ action: "select", orderId: order._id, provider: "shiprocket" }),
    });
    assert.equal((await route.POST(request())).status, 200);
    assert.equal(order.shiprocketSync.status, "synced");
    assert.equal((await route.POST(request())).status, 200);
    assert.equal(creates, 1);
  });
});

test("an uncertain automatic sync cannot be retried", async () => {
  await withMockShiprocket(async () => {
    const { order, sync } = shiprocketSyncHarness();
    order.shiprocketAutoSyncEligible = true;
    let creates = 0;
    globalThis.fetch = async (url) => {
      if (url.endsWith("/auth/login")) return Response.json({ token: "mock-token" });
      assert.ok(url.endsWith("/orders/create/adhoc"));
      creates++;
      throw new Error("network failed after dispatch");
    };
    assert.equal((await sync.safelyRunAutomaticShiprocketSync(order._id)).status, "unknown");
    assert.equal(order.shiprocketSync.status, "unknown");
    assert.equal((await sync.safelyRunAutomaticShiprocketSync(order._id)).status, "unavailable");
    assert.equal(creates, 1);
  });
});

test("only definitive authentication rejection can be retried before order creation", async () => {
  await withMockShiprocket(async () => {
    for (const scenario of ["rejected", "network", "timeout"]) {
      const { order, sync } = shiprocketSyncHarness();
      order.shiprocketAutoSyncEligible = true;
      order.selectedShippingProvider = undefined;
      const originalSetTimeout = globalThis.setTimeout;
      let authCalls = 0;
      let creates = 0;
      globalThis.fetch = async (url, options) => {
        if (url.endsWith("/auth/login")) {
          authCalls++;
          if (authCalls > 1) return Response.json({ token: "mock-token" });
          if (scenario === "rejected") return Response.json({ message: "private details" }, { status: 401 });
          if (scenario === "network") throw new Error("network failed");
          return new Promise((_resolve, reject) => {
            options.signal.addEventListener("abort", () => reject(new Error("aborted")));
          });
        }
        assert.ok(url.endsWith("/orders/create/adhoc"));
        creates++;
        return Response.json({ order_id: 123, shipment_id: 456 });
      };
      if (scenario === "timeout") globalThis.setTimeout = (callback) => originalSetTimeout(callback, 1);
      try {
        const result = await sync.safelyRunAutomaticShiprocketSync(order._id);
        assert.equal(result.status, scenario === "rejected" ? "failed" : "unknown");
        assert.equal(order.shiprocketSync.errorCode, scenario === "rejected" ? "AUTH_HTTP_401" :
          scenario === "timeout" ? "AUTH_TIMEOUT" : "AUTH_FAILED");
        assert.doesNotMatch(JSON.stringify(result), /private details/);
        assert.equal(creates, 0);
      } finally {
        globalThis.setTimeout = originalSetTimeout;
      }
      const results = await Promise.all([
        sync.safelyRunAutomaticShiprocketSync(order._id),
        sync.safelyRunAutomaticShiprocketSync(order._id),
      ]);
      if (scenario === "rejected") {
        assert.deepEqual(results.map((result) => result.status).sort(), ["synced", "unavailable"]);
        assert.equal(creates, 1);
        assert.equal(order.shiprocketSync.status, "synced");
      } else {
        assert.deepEqual(results.map((result) => result.status), ["unavailable", "unavailable"]);
        assert.equal(creates, 0);
        assert.equal(authCalls, 1);
        assert.equal(order.shiprocketSync.status, "unknown");
      }
    }
  });
});

test("Shiprocket sync rejects unauthorized and cross-origin requests without calling the provider", async () => {
  await withMockShiprocket(async () => {
    let calls = 0;
    globalThis.fetch = async () => { calls++; throw new Error("unexpected network request"); };
    const unauthorized = shiprocketSyncHarness("cod", false);
    assert.equal((await unauthorized.route.POST(unauthorized.request())).status, 401);
    const { order, route } = shiprocketSyncHarness();
    const request = new Request("http://local/api/admin/shipping", {
      method: "POST",
      headers: { "content-type": "application/json", origin: "http://other" },
      body: JSON.stringify({ action: "sync-shiprocket", orderId: order._id }),
    });
    assert.equal((await route.POST(request)).status, 403);
    assert.equal(calls, 0);
    assert.equal(order.shiprocketSync, undefined);
  });
});

test("Shiprocket timeout and provider rejection remain unknown and cannot retry", async () => {
  await withMockShiprocket(async () => {
    for (const scenario of ["timeout", "rejection"]) {
      const { order, route, request, sync } = shiprocketSyncHarness();
      order.shiprocketAutoSyncEligible = true;
      const originalSetTimeout = globalThis.setTimeout;
      let creates = 0;
      globalThis.fetch = async (url, options) => {
        if (url.endsWith("/auth/login")) return Response.json({ token: "mock-token" });
        assert.ok(url.endsWith("/orders/create/adhoc"));
        creates++;
        if (scenario === "rejection") return Response.json({ message: "private details" }, { status: 400 });
        return new Promise((_resolve, reject) => {
          options.signal.addEventListener("abort", () => reject(new Error("aborted")));
        });
      };
      if (scenario === "timeout") globalThis.setTimeout = (callback) => originalSetTimeout(callback, 1);
      try {
        const result = await route.POST(request());
        assert.equal(result.status, 409);
        assert.equal(order.shiprocketSync.status, "unknown");
        assert.equal(order.shiprocketSync.errorCode, scenario === "timeout" ? "TIMEOUT" : "PROVIDER_HTTP_400");
        assert.doesNotMatch(JSON.stringify(result.body), /private details/);
        assert.equal((await route.POST(request())).status, 409);
        assert.equal((await sync.safelyRunAutomaticShiprocketSync(order._id)).status, "unavailable");
        assert.equal(creates, 1);
      } finally {
        globalThis.setTimeout = originalSetTimeout;
      }
    }
  });
});

test("a database failure after provider acceptance leaves the claim locked", async () => {
  await withMockShiprocket(async () => {
    const { order, model, route, request } = shiprocketSyncHarness();
    let creates = 0;
    globalThis.fetch = async (url) => {
      if (url.endsWith("/auth/login")) return Response.json({ token: "mock-token" });
      assert.ok(url.endsWith("/orders/create/adhoc"));
      creates++;
      return Response.json({ order_id: 123, shipment_id: 456 });
    };
    model.updateOne = async () => { throw new Error("database unavailable"); };
    assert.equal((await route.POST(request())).status, 500);
    assert.equal(order.shiprocketSync.status, "processing");
    assert.equal((await route.POST(request())).status, 409);
    assert.equal(creates, 1);
  });
});

test("unexpected provider AWB and rejected success-shaped responses are not reported as success", async () => {
  await withMockShiprocket(async () => {
    for (const payload of [
      { order_id: 123, shipment_id: 456, awb_code: "unexpected-awb" },
      { order_id: 123, shipment_id: 456, success: false },
      { order_id: 123 },
    ]) {
      const { order, route, request } = shiprocketSyncHarness();
      globalThis.fetch = async (url) => url.endsWith("/auth/login")
        ? Response.json({ token: "mock-token" }) : Response.json(payload);
      const result = await route.POST(request());
      assert.equal(result.status, 409);
      assert.equal(order.shiprocketSync.status, "unknown");
      if (payload.awb_code) {
        assert.equal(order.awbCode, "unexpected-awb");
        assert.equal(order.shiprocketSync.errorCode, "UNEXPECTED_AWB");
      }
      assert.equal((await route.POST(request())).status, 409);
    }
  });
});

function checkoutHarness() {
  const orders = new Map();
  let inventoryDeductions = 0;
  let notifications = 0;
  let indexOptions;
  let automaticSyncs = 0;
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
        inventoryDeducted: true,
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
    "@/lib/shiprocket-order-sync": { safelyRunAutomaticShiprocketSync: async () => { automaticSyncs++; return { status: "unavailable", message: "Not selected." }; } },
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
  return { route, body, request, orders, count: () => inventoryDeductions, notifications: () => notifications, syncs: () => automaticSyncs, indexOptions: () => indexOptions };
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
  assert.equal(h.syncs(), 2);
  assert.equal([...h.orders.values()][0].shiprocketAutoSyncEligible, true);
  assert.equal(h.indexOptions().unique, true);
  assert.deepEqual(h.indexOptions().partialFilterExpression, { checkoutIdempotencyKey: { $type: "string" } });
  const conflict = await h.route.POST(h.request(key, { ...h.body, paymentMethod: "prepaid" }));
  assert.equal(conflict.status, 409);
  assert.equal(h.orders.size, 1);
});

test("COD checkout replay resumes a missed sync only for the matching eligible order", async () => {
  const h = checkoutHarness();
  const key = randomUUID();
  await h.route.POST(h.request(key));
  assert.equal(h.syncs(), 1);
  assert.equal((await h.route.POST(h.request(key, { ...h.body, paymentMethod: "prepaid" }))).status, 409);
  assert.equal(h.syncs(), 1);
  assert.equal((await h.route.POST(h.request(key))).status, 200);
  assert.equal(h.syncs(), 2);
  const order = [...h.orders.values()][0];
  order.inventoryDeducted = false;
  assert.equal((await h.route.POST(h.request(key))).status, 200);
  assert.equal(h.syncs(), 2);
  order.orderStatus = "cancelled";
  assert.equal((await h.route.POST(h.request(key))).status, 409);
  assert.equal(h.syncs(), 2);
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
  assert.equal(h.syncs(), 0);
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
    "@/lib/shiprocket-order-sync": { safelyRunAutomaticShiprocketSync: async () => ({ status: "disabled", message: "Disabled." }) },
    "@/models/Order": { __esModule: true, default: {} },
  });
  const request = (body) => new Request("http://local/api/admin/shipping", {
    method: "POST",
    headers: { "content-type": "application/json", origin: "http://local" },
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
  let automaticSyncs = 0;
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
      "@/lib/shiprocket-order-sync": { safelyRunAutomaticShiprocketSync: async () => { automaticSyncs++; return { status: "unavailable", message: "Not selected." }; } },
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
    assert.equal(automaticSyncs, 2);
    assert.equal(order.paymentStatus, "paid");
  } finally {
    if (previousSecret === undefined) delete process.env.RAZORPAY_KEY_SECRET;
    else process.env.RAZORPAY_KEY_SECRET = previousSecret;
  }
});
