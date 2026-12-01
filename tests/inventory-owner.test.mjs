import test from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { readFileSync } from "node:fs";
import { runInThisContext } from "node:vm";
import { products } from "../data/products.ts";

const require = createRequire(import.meta.url);
const ts = require("typescript");
const React = require("react");
const { renderToStaticMarkup } = require("react-dom/server");

function load(path, mocks) {
  const url = new URL(path, import.meta.url);
  const code = ts.transpileModule(readFileSync(url, "utf8"), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, jsx: ts.JsxEmit.ReactJSX, esModuleInterop: true },
  }).outputText;
  const loaded = { exports: {} };
  runInThisContext(`(function(require,module,exports){${code}\n})`)(
    (name) => mocks[name] ?? createRequire(url)(name), loaded, loaded.exports,
  );
  return loaded.exports;
}

function authHarness() {
  const records = new Map();
  const cookie = new Map();
  let deliveredCode = "";
  const matches = (record, filter) => record && Object.entries(filter).every(([key, value]) => {
    if (value && typeof value === "object" && "$gt" in value) return record[key] > value.$gt;
    if (value && typeof value === "object" && "$lte" in value) return record[key] <= value.$lte;
    return record[key] === value;
  });
  const access = {
    findOneAndUpdate(filter, update, options) {
      return { lean: async () => {
        let record = records.get(filter._id);
        if (record && !matches(record, filter)) {
          if (options.upsert) throw Object.assign(new Error("duplicate"), { code: 11000 });
          return null;
        }
        if (!record) {
          record = { _id: filter._id, ...update.$setOnInsert };
          records.set(filter._id, record);
        }
        Object.assign(record, update.$set);
        for (const [key, value] of Object.entries(update.$inc ?? {})) record[key] = (record[key] ?? 0) + value;
        return { ...record };
      }, then(resolve, reject) { return this.lean().then(resolve, reject); } };
    },
    findOneAndDelete(filter) {
      return { lean: async () => {
        const record = records.get(filter._id);
        if (!matches(record, filter)) return null;
        records.delete(filter._id);
        return record;
      } };
    },
    findOne(filter) {
      return { lean: async () => {
        const record = records.get(filter._id);
        return matches(record, filter) ? record : null;
      } };
    },
    async deleteOne(filter) {
      const record = records.get(filter._id);
      if (matches(record, filter)) records.delete(filter._id);
    },
    async create(record) { records.set(record._id, { ...record }); },
  };
  const service = load("../lib/inventory-owner-auth.ts", {
    "server-only": {},
    "next/headers": { cookies: async () => ({
      get: (name) => cookie.has(name) ? { value: cookie.get(name).value } : undefined,
      set: (name, value, options) => cookie.set(name, { value, options }),
    }) },
    "@/lib/mongodb": { connectDatabase: async () => {} },
    "@/models/InventoryAccess": { __esModule: true, default: access },
    "@/lib/resend": {
      resendConfig: { fromEmail: "sender@example.test" },
      resend: { emails: { send: async (message) => {
        assert.equal(message.to, "recipient@example.test");
        deliveredCode = message.text.match(/\b\d{6}\b/)[0];
        return { data: { id: "sent" } };
      } } },
    },
  });
  return { service, records, cookie, getCode: () => deliveredCode };
}

test("owner OTP is private, expires, is single-use, and sessions are revocable", async () => {
  const original = { ...process.env };
  process.env.INVENTORY_ADMIN_EMAIL = "owner@example.test";
  process.env.INVENTORY_OTP_EMAIL = "recipient@example.test";
  process.env.INVENTORY_AUTH_SECRET = "x".repeat(32);
  try {
    const h = authHarness();
    assert.equal((await h.service.requestInventoryOtp("other@example.test")).status, 403);
    const requested = await h.service.requestInventoryOtp("owner@example.test");
    assert.equal(requested.status, 200);
    assert.doesNotMatch(JSON.stringify(requested), new RegExp(h.getCode()));
    assert.notEqual(h.records.get("otp-challenge").hash, h.getCode());
    assert.equal((await h.service.requestInventoryOtp("owner@example.test")).status, 429);
    assert.equal((await h.service.verifyInventoryOtp("owner@example.test", h.getCode())).status, 200);
    assert.equal((await h.service.verifyInventoryOtp("owner@example.test", h.getCode())).status, 403);
    assert.equal((await h.service.requireInventoryOwner()).email, "owner@example.test");
    const sessionCookie = h.cookie.get("krinay_inventory_session");
    assert.equal(sessionCookie.options.httpOnly, true);
    assert.equal(sessionCookie.options.sameSite, "strict");
    process.env.INVENTORY_ADMIN_EMAIL = "different@example.test";
    assert.equal(await h.service.requireInventoryOwner(), null);
    process.env.INVENTORY_ADMIN_EMAIL = "owner@example.test";
    await h.service.logoutInventoryOwner();
    h.cookie.set("krinay_inventory_session", sessionCookie);
    assert.equal(await h.service.requireInventoryOwner(), null);
    h.records.delete("otp-cooldown");
    assert.equal((await h.service.requestInventoryOtp("owner@example.test")).status, 200);
    h.records.get("otp-challenge").expiresAt = new Date(Date.now() - 1);
    assert.equal((await h.service.verifyInventoryOtp("owner@example.test", h.getCode())).status, 403);
    delete process.env.INVENTORY_ADMIN_EMAIL;
    await assert.rejects(() => h.service.requireInventoryOwner(), /not configured/);
  } finally { process.env = original; }
});

test("verification attempts are rate limited even when the code is correct", async () => {
  const original = { ...process.env };
  process.env.INVENTORY_ADMIN_EMAIL = "owner@example.test";
  process.env.INVENTORY_OTP_EMAIL = "recipient@example.test";
  process.env.INVENTORY_AUTH_SECRET = "x".repeat(32);
  try {
    const h = authHarness();
    await h.service.requestInventoryOtp("owner@example.test");
    const wrong = h.getCode() === "000000" ? "000001" : "000000";
    for (let i = 0; i < 5; i++) assert.equal((await h.service.verifyInventoryOtp("owner@example.test", wrong)).status, 403);
    assert.equal((await h.service.verifyInventoryOtp("owner@example.test", h.getCode())).status, 429);
  } finally { process.env = original; }
});

test("stock changes accept only configured variants and safe, nonnegative quantities", () => {
  const { validateStockChanges } = load("../lib/inventory-owner-stock.ts", {
    "server-only": {},
    "@/data/products": { products },
    "@/models/Inventory": { __esModule: true, default: {} },
    "@/models/InventoryChange": { __esModule: true, default: {} },
  });
  const coat = { productId: "4-female", color: "White", part: "top", size: "M", previousStock: null, stock: 7 };
  assert.deepEqual(validateStockChanges([coat]), [coat]);
  assert.equal(validateStockChanges([{ ...coat, part: "bottom" }]), null);
  assert.equal(validateStockChanges([{ ...coat, stock: -1 }]), null);
  assert.equal(validateStockChanges([{ ...coat, stock: 1.5 }]), null);
  assert.equal(validateStockChanges([{ ...coat, size: "INVALID" }]), null);
  assert.equal(validateStockChanges([coat, coat]), null);
  assert.equal(validateStockChanges([{ ...coat, productId: "2-airforce", color: "Royal Blue" }]), null);
});

test("inventory write and history endpoints reject unauthenticated and cross-origin requests", async () => {
  let saved = false;
  const route = load("../app/api/inventory-owner/stock/route.ts", {
    "next/server": { NextResponse: { json: (body, options = {}) => ({ body, status: options.status ?? 200 }) } },
    "@/lib/inventory-owner-auth": {
      requireInventoryOwner: async () => null,
      isSameOrigin: (request) => request.headers.get("origin") === new URL(request.url).origin,
    },
    "@/lib/inventory-owner-stock": {
      InventoryConflict: class extends Error {},
      validateStockChanges: () => [],
      saveInventoryChanges: async () => { saved = true; },
    },
    "@/models/InventoryChange": { __esModule: true, default: {} },
  });
  assert.equal((await route.GET()).status, 401);
  const request = (origin) => new Request("https://example.test/api/inventory-owner/stock", {
    method: "PATCH", headers: { origin, "content-type": "application/json" }, body: JSON.stringify({ changes: [] }),
  });
  assert.equal((await route.PATCH(request("https://example.test"))).status, 401);
  assert.equal((await route.PATCH(request("https://attacker.test"))).status, 403);
  assert.equal(saved, false);
});

test("transactional stock updates record audit history and reject stale edits", async () => {
  const rows = new Map([["4-female:White", {
    _id: "one", productId: "4-female", color: "White", topStock: [{ size: "M", stock: 5 }], bottomStock: [],
  }]]);
  const audit = [];
  const inventory = {
    init: async () => {},
    findOne(key) { return { session: async () => rows.get(`${key.productId}:${key.color}`) ?? null }; },
    async create(docs) {
      const doc = { _id: `new-${rows.size}`, ...docs[0] };
      rows.set(`${doc.productId}:${doc.color}`, doc);
      return [doc];
    },
    async updateOne(filter, update) {
      const row = [...rows.values()].find((item) => item._id === filter._id);
      const field = filter.topStock ? "topStock" : "bottomStock";
      const constraint = filter[field];
      const entries = row[field];
      if (constraint.$not) {
        if (entries.some((entry) => entry.size === constraint.$not.$elemMatch.size)) return { matchedCount: 0 };
        entries.push(update.$push[field]);
      } else {
        const variant = entries.find((entry) => entry.size === constraint.$elemMatch.size && entry.stock === constraint.$elemMatch.stock);
        if (!variant) return { matchedCount: 0 };
        variant.stock = update.$set[`${field}.$.stock`];
      }
      return { matchedCount: 1 };
    },
  };
  const mongoose = { async startSession() { return {
    async withTransaction(callback) {
      const before = structuredClone([...rows.entries()]);
      const auditBefore = structuredClone(audit);
      try { await callback(); } catch (error) {
        rows.clear(); for (const [key, value] of before) rows.set(key, value);
        audit.splice(0, audit.length, ...auditBefore);
        throw error;
      }
    },
    async endSession() {},
  }; } };
  const service = load("../lib/inventory-owner-stock.ts", {
    "server-only": {}, mongoose: { __esModule: true, default: mongoose },
    "@/data/products": { products },
    "@/models/Inventory": { __esModule: true, default: inventory },
    "@/models/InventoryChange": { __esModule: true, default: { async init() {}, async create(docs) { audit.push(...docs); } } },
  });
  const edit = { productId: "4-female", color: "White", part: "top", size: "M", previousStock: 5, stock: 3 };
  await service.saveInventoryChanges([edit], "owner@example.test");
  assert.equal(rows.get("4-female:White").topStock[0].stock, 3);
  assert.equal(audit[0].previousStock, 5);
  assert.equal(audit[0].newStock, 3);
  assert.equal(audit[0].actor, "owner@example.test");
  const add = { ...edit, size: "S", previousStock: null, stock: 2 };
  await assert.rejects(service.saveInventoryChanges([add, edit], "owner@example.test"), /Stock changed/);
  assert.deepEqual(rows.get("4-female:White").topStock, [{ size: "M", stock: 3 }]);
  assert.equal(audit.length, 1);
  await service.saveInventoryChanges([add], "owner@example.test");
  assert.equal(rows.get("4-female:White").topStock.find((entry) => entry.size === "S").stock, 2);
});

test("public dashboard displays live configured and unconfigured stock without editing controls", () => {
  const dashboard = load("../app/inventory/inventory-dashboard.tsx", {
    "@/data/products": {
      products,
      getScrubCollection: (product) => product.productType === "scrub" ? "athletic" : null,
    },
    "@/context/InventoryContext": { useInventory: () => ({ status: "ready", inventory: [{
      productId: "4-female", color: "White", topStock: [
        { size: "S", stock: 0 }, { size: "M", stock: 3 }, { size: "L", stock: 8 },
      ], bottomStock: [],
    }] }) },
  }).default;
  const markup = renderToStaticMarkup(React.createElement(dashboard));
  assert.match(markup, /Inventory Dashboard/);
  assert.match(markup, /Out of Stock/);
  assert.match(markup, /Low Stock/);
  assert.match(markup, /In Stock/);
  assert.match(markup, /Not configured/);
  assert.match(markup, /3 available/);
  assert.doesNotMatch(markup, /Save Changes|New quantity|Recent stock changes/);
});
