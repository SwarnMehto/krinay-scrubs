import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { runInThisContext } from "node:vm";

const require = createRequire(import.meta.url);
const ts = require("typescript");

function loadModule(relativePath, mocks = {}) {
  const url = new URL(relativePath, import.meta.url);
  const code = ts.transpileModule(readFileSync(url, "utf8"), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, esModuleInterop: true },
  }).outputText;
  const loadedModule = { exports: {} };
  runInThisContext(`(function(require, module, exports) { ${code}\n})`)(
    (name) => name in mocks ? mocks[name] : createRequire(url)(name),
    loadedModule,
    loadedModule.exports,
  );
  return loadedModule.exports;
}

const msg91 = loadModule("../lib/whatsapp/msg91.ts", { "server-only": {} });
const msg91V2 = loadModule("../lib/whatsapp/msg91-v2.ts", { "server-only": {} });
const customer = {
  orderId: "local-order",
  customerName: "Test Customer",
  phone: "+91 98765 43210",
  product: "Scrub",
  size: "M",
  amount: 1599,
  paymentStatus: "paid",
};
const admin = { ...customer, color: "Blue", embroidery: true };

function configure() {
  process.env.MSG91_AUTH_KEY = "local-test-key";
  process.env.MSG91_WHATSAPP_NUMBER = "919599443877";
  process.env.KRINAY_ADMIN_WHATSAPP = "919876543211";
  delete process.env.MSG91_NEW_ORDER_NAMESPACE;
  delete process.env.MSG91_WHATSAPP_V2_ENABLED;
}

function configureV2() {
  process.env.MSG91_AUTHKEY = "test-authkey";
  process.env.MSG91_WHATSAPP_NUMBER = "919599443877";
  process.env.MSG91_ADMIN_WHATSAPP = "919876543211";
  process.env.MSG91_WHATSAPP_LANGUAGE = "en";
}

test("new MSG91 integration sends documented templates with the exact variables", async () => {
  configureV2();
  const originalFetch = globalThis.fetch;
  const calls = [];
  globalThis.fetch = async (url, options) => {
    calls.push({ url, options, body: JSON.parse(options.body) });
    return Response.json({ status: "success", hasError: false, errors: null, request_id: "request-123" });
  };
  try {
    const newAdmin = { ...customer, color: "Blue", embroidery: "Left chest, Name" };
    assert.equal((await msg91V2.sendCustomerV2(customer)).sent, true);
    assert.equal((await msg91V2.sendAdminV2(newAdmin)).sent, true);
    for (const call of calls) {
      assert.equal(call.url, "https://control.msg91.com/api/v5/whatsapp/whatsapp-outbound-message/bulk/");
      assert.equal(call.options.method, "POST");
      assert.equal(call.options.headers.accept, "application/json");
      assert.equal(call.options.headers["content-type"], "application/json");
      assert.equal(call.options.headers.authkey, "test-authkey");
      assert.equal(call.body.integrated_number, "919599443877");
      assert.equal(call.body.content_type, "template");
      assert.equal(call.body.payload.type, "template");
      assert.equal(call.body.payload.messaging_product, "whatsapp");
      assert.equal(call.body.payload.template.namespace, undefined);
      assert.deepEqual(call.body.payload.template.language, { code: "en", policy: "deterministic" });
      for (const component of Object.values(call.body.payload.template.to_and_components[0].components)) {
        assert.equal(component.type, "text");
      }
    }
    const customerTemplate = calls[0].body.payload.template;
    const adminTemplate = calls[1].body.payload.template;
    assert.equal(customerTemplate.name, "krinay_order_confirmed");
    assert.deepEqual(customerTemplate.to_and_components[0].to, ["919876543210"]);
    assert.deepEqual(Object.values(customerTemplate.to_and_components[0].components).map((part) => part.value),
      ["Test Customer", "local-order", "Scrub", "M", "1599", "paid"]);
    assert.equal(adminTemplate.name, "krinay_new_order");
    assert.deepEqual(adminTemplate.to_and_components[0].to, ["919876543211"]);
    assert.deepEqual(Object.values(adminTemplate.to_and_components[0].components).map((part) => part.value),
      ["local-order", "Test Customer", "+91 98765 43210", "Scrub", "M", "Blue", "Left chest, Name", "1599", "paid"]);
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test("new integration validates configuration, recipient and template before network calls", async () => {
  configureV2();
  const originalFetch = globalThis.fetch;
  let calls = 0;
  globalThis.fetch = async () => { calls++; throw new Error("unexpected request"); };
  try {
    delete process.env.MSG91_AUTHKEY;
    assert.equal((await msg91V2.sendCustomerV2(customer)).code, "CONFIG_AUTH");
    configureV2();
    delete process.env.MSG91_ADMIN_WHATSAPP;
    assert.equal((await msg91V2.sendAdminV2({ ...admin, embroidery: "None" })).code, "INVALID_RECIPIENT");
    assert.equal((await msg91V2.sendCustomerV2({ ...customer, phone: "123" })).code, "INVALID_RECIPIENT");
    assert.equal((await msg91V2.sendMsg91V2(customer.phone, "invalid", [])).code, "INVALID_TEMPLATE");
    process.env.MSG91_WHATSAPP_LANGUAGE = "invalid language";
    assert.equal((await msg91V2.sendCustomerV2(customer)).code, "CONFIG_LANGUAGE");
    assert.equal(calls, 0);
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test("new integration records sanitized rejection and treats ambiguous outcomes as unknown", async () => {
  configureV2();
  const originalFetch = globalThis.fetch;
  try {
    globalThis.fetch = async () => Response.json({
      status: "error", hasError: true, request_id: "failure-id", errors: {
        code: 123, message: "Invalid template for +91 98765 43210 using test-authkey",
      },
      detail: "Some unstructured personal data",
    }, { status: 400 });
    const result = await msg91V2.sendCustomerV2(customer);
    assert.equal(result.code, "HTTP_400");
    assert.equal(result.httpStatus, 400);
    assert.equal(result.providerCode, "123");
    assert.equal(result.requestId, "failure-id");
    assert.match(result.responseBody, /"providerCode":"123"/);
    assert.doesNotMatch(result.responseBody, /98765|test-authkey/);
    assert.doesNotMatch(result.responseBody, /unstructured personal data/);
    globalThis.fetch = async () => Response.json({ status: "success", hasError: true, errors: "bad template" });
    assert.equal((await msg91V2.sendCustomerV2(customer)).code, "PROVIDER_REJECTED");
    globalThis.fetch = async () => Response.json({ status: "success", hasError: false });
    assert.equal((await msg91V2.sendCustomerV2(customer)).outcome, "unknown");
    globalThis.fetch = async () => Response.json({}, { status: 500 });
    assert.equal((await msg91V2.sendCustomerV2(customer)).outcome, "unknown");
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test("manual test requires admin, same origin and only uses the authorized test number", async () => {
  configureV2();
  process.env.MSG91_WHATSAPP_V2_ENABLED = "true";
  let authorized = false;
  const sent = [];
  const route = loadModule("../app/api/admin/whatsapp-test/route.ts", {
    "@/lib/require-admin": { requireAdmin: async () => authorized ? {} : null },
    "@/lib/whatsapp/msg91-v2": { sendMsg91V2: async (...args) => {
      sent.push(args);
      return { sent: true, requestId: "test-id", httpStatus: 200 };
    } },
  });
  const request = (channel, origin = "http://localhost") => new Request("http://localhost/api/admin/whatsapp-test", {
    method: "POST",
    headers: { "content-type": "application/json", origin },
    body: JSON.stringify({ channel, recipient: "919999999999" }),
  });
  assert.equal((await route.POST(request("customer"))).status, 401);
  authorized = true;
  assert.equal((await route.POST(request("customer", "https://evil.example"))).status, 403);
  assert.equal((await route.POST(request("other"))).status, 400);
  assert.equal((await route.POST(request("customer"))).status, 200);
  assert.equal((await route.POST(request("admin"))).status, 200);
  assert.equal(sent.length, 2);
  assert.equal(sent[0][0], "919876543211");
  assert.equal(sent[1][0], "919876543211");
  assert.equal(sent[0][1], "krinay_order_confirmed");
  assert.equal(sent[1][1], "krinay_new_order");
  delete process.env.MSG91_WHATSAPP_V2_ENABLED;
});

test("manual test refuses disabled V2 without making any network request", async () => {
  configureV2();
  const previousFlag = process.env.MSG91_WHATSAPP_V2_ENABLED;
  const originalFetch = globalThis.fetch;
  let fetchCalls = 0;
  globalThis.fetch = async () => {
    fetchCalls++;
    return Response.json({ status: "success", hasError: false, errors: null, request_id: "mock-id" });
  };
  const route = loadModule("../app/api/admin/whatsapp-test/route.ts", {
    "@/lib/require-admin": { requireAdmin: async () => ({}) },
    "@/lib/whatsapp/msg91-v2": msg91V2,
  });
  const request = (channel) => new Request("http://localhost/api/admin/whatsapp-test", {
    method: "POST",
    headers: { "content-type": "application/json", origin: "http://localhost" },
    body: JSON.stringify({ channel }),
  });
  try {
    for (const flag of [undefined, "false", "TRUE"]) {
      if (flag === undefined) delete process.env.MSG91_WHATSAPP_V2_ENABLED;
      else process.env.MSG91_WHATSAPP_V2_ENABLED = flag;
      for (const channel of ["customer", "admin"]) {
        const response = await route.POST(request(channel));
        assert.equal(response.status, 503);
        assert.equal((await response.json()).success, false);
      }
    }
    assert.equal(fetchCalls, 0);
    process.env.MSG91_WHATSAPP_V2_ENABLED = "true";
    assert.equal((await route.POST(request("customer"))).status, 200);
    assert.equal(fetchCalls, 1);
  } finally {
    globalThis.fetch = originalFetch;
    if (previousFlag === undefined) delete process.env.MSG91_WHATSAPP_V2_ENABLED;
    else process.env.MSG91_WHATSAPP_V2_ENABLED = previousFlag;
  }
});

test("MSG91 requests use separate recipients, templates and documented acceptance", async () => {
  configure();
  const originalFetch = globalThis.fetch;
  const calls = [];
  globalThis.fetch = async (url, options) => {
    calls.push({ url, options, body: JSON.parse(options.body) });
    return Response.json({
      status: "success",
      hasError: false,
      request_id: "local-request-id",
      data: "Your request is in process, check delivery reports for status",
      errors: null,
    });
  };
  try {
    const adminResult = await msg91.sendNewOrderWhatsApp(admin);
    const customerResult = await msg91.sendCustomerOrderConfirmedWhatsApp(customer);
    assert.deepEqual(adminResult, { sent: true, requestId: "local-request-id", httpStatus: 200 });
    assert.deepEqual(customerResult, { sent: true, requestId: "local-request-id", httpStatus: 200 });
    for (const call of calls) {
      assert.equal(call.url, "https://api.msg91.com/api/v5/whatsapp/whatsapp-outbound-message/bulk/");
      assert.equal(call.options.method, "POST");
      assert.equal(call.options.headers["Content-Type"], "application/json");
      assert.equal(call.options.headers.authkey, "local-test-key");
      assert.equal(call.body.integrated_number, "919599443877");
      assert.equal(call.body.content_type, "template");
      assert.equal(call.body.payload.messaging_product, "whatsapp");
      assert.equal(call.body.payload.type, "template");
      assert.equal(call.body.payload.template.namespace, "cb8d0aed_06fc_4666_a1da_8665eae9f946");
      assert.deepEqual(call.body.payload.template.language, { code: "en", policy: "deterministic" });
    }
    const adminTemplate = calls[0].body.payload.template;
    const customerTemplate = calls[1].body.payload.template;
    assert.equal(adminTemplate.name, "krinay_new_order");
    assert.deepEqual(Object.keys(adminTemplate.to_and_components[0].components),
      Array.from({ length: 9 }, (_, i) => `body_${i + 1}`));
    assert.deepEqual(adminTemplate.to_and_components[0].to, ["919876543211"]);
    assert.deepEqual(Object.values(adminTemplate.to_and_components[0].components).map((part) => part.value),
      ["local-order", "Test Customer", "+91 98765 43210", "Scrub", "M", "Blue", "Yes", "1599", "paid"]);
    assert.equal(customerTemplate.name, "krinay_order_confirmed");
    assert.deepEqual(Object.keys(customerTemplate.to_and_components[0].components),
      Array.from({ length: 6 }, (_, i) => `body_${i + 1}`));
    assert.deepEqual(customerTemplate.to_and_components[0].to, ["919876543210"]);
    assert.deepEqual(Object.values(customerTemplate.to_and_components[0].components).map((part) => part.value),
      ["Test Customer", "local-order", "Scrub", "M", "1599", "paid"]);
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test("invalid phones, authentication, template errors, and ambiguous responses are not accepted", async () => {
  configure();
  const originalFetch = globalThis.fetch;
  let calls = 0;
  try {
    globalThis.fetch = async () => { calls++; return Response.json({ secret: "not logged" }, { status: 401 }); };
    const invalid = await msg91.sendCustomerOrderConfirmedWhatsApp({ ...customer, phone: "1234567890" });
    assert.equal(invalid.code, "INVALID_RECIPIENT");
    assert.equal(calls, 0);
    const unauthorized = await msg91.sendNewOrderWhatsApp(admin);
    assert.equal(unauthorized.code, "HTTP_401");
    assert.equal(unauthorized.httpStatus, 401);
    assert.equal(unauthorized.outcome, "failed");
    assert.ok(!unauthorized.error.includes("secret"));
    globalThis.fetch = async () => Response.json({
      request_id: "failed-request",
      errors: [{ code: 123, message: "private details" }],
    }, { status: 400 });
    const badRequest = await msg91.sendCustomerOrderConfirmedWhatsApp(customer);
    assert.equal(badRequest.code, "HTTP_400");
    assert.equal(badRequest.providerCode, "123");
    assert.equal(badRequest.httpStatus, 400);
    assert.equal(badRequest.requestId, "failed-request");
    assert.ok(!JSON.stringify(badRequest).includes("private details"));
    globalThis.fetch = async () => Response.json({
      status: "error", request_id: "TestCustomer-local-order", errors: [],
    }, { status: 400 });
    const sensitiveId = await msg91.sendCustomerOrderConfirmedWhatsApp(customer);
    assert.equal(sensitiveId.requestId, undefined);
    globalThis.fetch = async () => Response.json({ code: "secret123" }, { status: 403 });
    const forbidden = await msg91.sendCustomerOrderConfirmedWhatsApp(customer);
    assert.equal(forbidden.code, "HTTP_403");
    assert.equal(forbidden.providerCode, undefined);
    globalThis.fetch = async () => Response.json({ status: "error", hasError: true, message: "private details" });
    const rejected = await msg91.sendCustomerOrderConfirmedWhatsApp(customer);
    assert.equal(rejected.code, "PROVIDER_REJECTED");
    assert.equal(rejected.outcome, "failed");
    assert.ok(!rejected.error.includes("private details"));
    globalThis.fetch = async () => Response.json({ status: "success" });
    const malformed = await msg91.sendCustomerOrderConfirmedWhatsApp(customer);
    assert.equal(malformed.outcome, "unknown");
    globalThis.fetch = async () => Response.json({
      status: "success", hasError: false, request_id: "local-request", errors: { template: "invalid" },
    });
    assert.equal((await msg91.sendCustomerOrderConfirmedWhatsApp(customer)).code, "PROVIDER_REJECTED");
    globalThis.fetch = async () => Response.json({}, { status: 500 });
    assert.equal((await msg91.sendCustomerOrderConfirmedWhatsApp(customer)).outcome, "unknown");
    globalThis.fetch = async () => Response.json({}, { status: 429 });
    assert.equal((await msg91.sendCustomerOrderConfirmedWhatsApp(customer)).code, "HTTP_429");
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test("missing configuration and empty variables fail before any request", async () => {
  configure();
  const originalFetch = globalThis.fetch;
  let calls = 0;
  globalThis.fetch = async () => { calls++; throw new Error("Unexpected request"); };
  try {
    delete process.env.MSG91_AUTH_KEY;
    assert.equal((await msg91.sendCustomerOrderConfirmedWhatsApp(customer)).code, "CONFIG_AUTH");
    configure();
    delete process.env.KRINAY_ADMIN_WHATSAPP;
    assert.equal((await msg91.sendNewOrderWhatsApp(admin)).code, "INVALID_RECIPIENT");
    assert.equal((await msg91.sendCustomerOrderConfirmedWhatsApp({ ...customer, size: " " })).code,
      "INVALID_TEMPLATE_VARIABLE");
    process.env.MSG91_WHATSAPP_NUMBER = "919876543210";
    assert.equal((await msg91.sendCustomerOrderConfirmedWhatsApp(customer)).code, "CONFIG_SENDER");
    assert.equal(calls, 0);
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test("a timeout is recorded as unknown rather than safely retryable", async () => {
  configure();
  const originalFetch = globalThis.fetch;
  const originalSetTimeout = globalThis.setTimeout;
  globalThis.setTimeout = (callback) => originalSetTimeout(callback, 0);
  globalThis.fetch = async (_url, options) => new Promise((_resolve, reject) => {
    options.signal.addEventListener("abort", () => reject(new Error("aborted")));
  });
  try {
    const result = await msg91.sendCustomerOrderConfirmedWhatsApp(customer);
    assert.equal(result.code, "TIMEOUT");
    assert.equal(result.outcome, "unknown");
  } finally {
    globalThis.fetch = originalFetch;
    globalThis.setTimeout = originalSetTimeout;
  }
});

test("Mongoose preserves atomic attempt and notified timestamp update paths", () => {
  const Order = loadModule("../models/Order.ts").default;
  const path = "whatsappNotifications.customer";
  const query = Order.updateOne(
    { _id: "507f1f77bcf86cd799439011", [`${path}.status`]: "sending" },
    {
      $set: {
        [`${path}.status`]: "accepted",
        [`${path}.attempts.$[attempt].status`]: "accepted",
        [`${path}.providerCode`]: "123",
        [`${path}.attempts.$[attempt].providerCode`]: "123",
        customerOrderNotifiedAt: new Date(),
      },
    },
    { arrayFilters: [{ "attempt.token": "local-token" }], timestamps: false },
  );
  const update = query._castUpdate(query.getUpdate());
  assert.equal(update.$set[`${path}.status`], "accepted");
  assert.equal(update.$set[`${path}.attempts.$[attempt].status`], "accepted");
  assert.equal(update.$set[`${path}.providerCode`], "123");
  assert.equal(update.$set[`${path}.attempts.$[attempt].providerCode`], "123");
  assert.ok(update.$set.customerOrderNotifiedAt instanceof Date);
});

test("manual retry requires an admin and a valid explicit channel", async () => {
  let authorized = false;
  let sends = 0;
  const route = loadModule("../app/api/admin/orders/[id]/whatsapp-retry/route.ts", {
    "@/lib/require-admin": { requireAdmin: async () => authorized ? {} : null },
    "@/lib/whatsapp/order-notifications": {
      notifyOrderWhatsApp: async (_order, channel, retry) => {
        sends++;
        assert.equal(channel, "customer");
        assert.equal(retry, true);
        return { sent: true, id: "local-request" };
      },
    },
    "@/models/Order": {
      __esModule: true,
      default: { findById: async () => ({ _id: "507f1f77bcf86cd799439011" }) },
    },
  });
  const context = { params: Promise.resolve({ id: "507f1f77bcf86cd799439011" }) };
  const request = (body) => new Request("http://localhost/api/retry", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(body),
  });
  assert.equal((await route.POST(request({ channel: "customer" }), context)).status, 401);
  assert.equal(sends, 0);
  authorized = true;
  assert.equal((await route.POST(request({ channel: "both" }), context)).status, 400);
  assert.equal(sends, 0);
  assert.equal((await route.POST(request({ channel: "customer" }), context)).status, 200);
  assert.equal(sends, 1);
});

function createHarness() {
  const stored = {
    _id: "local-id",
    orderNumber: "local-order",
    customer: { fullName: "Test Customer", phone: "9876543210" },
    items: [{ name: "Scrub", quantity: 1, size: "M", color: "Blue" }],
    pricing: { total: 1599 },
    paymentMethod: "prepaid",
    paymentStatus: "paid",
    orderStatus: "confirmed",
    inventoryDeducted: true,
    whatsappNotifications: {},
  };
  const setPath = (object, path, value) => {
    const parts = path.split(".");
    let target = object;
    for (const part of parts.slice(0, -1)) target = target[part] ??= {};
    target[parts.at(-1)] = value;
  };
  const MockOrder = {
    async findOneAndUpdate(filter, update) {
      const channel = Object.keys(filter).find((key) => key.endsWith(".status")).split(".")[1];
      const notification = stored.whatsappNotifications[channel];
      const condition = filter[`whatsappNotifications.${channel}.status`];
      const eligible = stored.orderStatus !== "cancelled" && stored.orderStatus !== "returned" &&
        ((stored.paymentMethod === "prepaid" && stored.paymentStatus === "paid" && stored.inventoryDeducted) ||
         (stored.paymentMethod === "cod" && stored.paymentStatus === "cod_pending" && stored.orderStatus !== "pending"));
      assert.equal(filter[`${channel}OrderNotifiedAt`], null);
      if (!eligible || stored[`${channel}OrderNotifiedAt`] ||
          (condition === "failed" ? notification?.status !== "failed" : notification?.status !== undefined)) {
        return null;
      }
      for (const [path, value] of Object.entries(update.$set)) setPath(stored, path, value);
      const entry = update.$push[`whatsappNotifications.${channel}.attempts`].$each[0];
      (stored.whatsappNotifications[channel].attempts ??= []).push(structuredClone(entry));
      return structuredClone(stored);
    },
    async updateOne(filter, update, options) {
      const channel = Object.keys(filter).find((key) => key.endsWith(".token")).split(".")[1];
      const notification = stored.whatsappNotifications[channel];
      if (notification.token !== filter[`whatsappNotifications.${channel}.token`] ||
          notification.status !== "sending") return { matchedCount: 0 };
      for (const [path, value] of Object.entries(update.$set)) {
        if (path.includes(".attempts.$[attempt].")) {
          const field = path.split(".").at(-1);
          const attempt = notification.attempts.find((item) => item.token === options.arrayFilters[0]["attempt.token"]);
          assert.ok(attempt);
          attempt[field] = value;
        } else {
          setPath(stored, path, value);
        }
      }
      return { matchedCount: 1 };
    },
  };
  const service = loadModule("../lib/whatsapp/order-notifications.ts", {
    "server-only": {},
    "@/models/Order": { __esModule: true, default: MockOrder },
    "@/lib/whatsapp/msg91": msg91,
    "@/lib/whatsapp/msg91-v2": loadModule("../lib/whatsapp/msg91-v2.ts", { "server-only": {} }),
  });
  return { stored, notify: service.notifyOrderWhatsApp };
}

test("channels persist independently, retry only explicit failures, and suppress duplicates", async () => {
  configure();
  const originalFetch = globalThis.fetch;
  const { stored, notify } = createHarness();
  let calls = 0;
  globalThis.fetch = async (_url, options) => {
    calls++;
    const template = JSON.parse(options.body).payload.template.name;
    if (template === "krinay_new_order" && calls <= 2) {
      return Response.json({}, { status: 401 });
    }
    return Response.json({ status: "success", hasError: false, request_id: "test-request" });
  };
  try {
    const [adminResult, customerResult] = await Promise.all([
      notify(stored, "admin"), notify(stored, "customer"),
    ]);
    assert.equal(adminResult.sent, false);
    assert.equal(customerResult.sent, true);
    assert.equal(stored.whatsappNotifications.admin.status, "failed");
    assert.equal(stored.whatsappNotifications.admin.attempts[0].code, "HTTP_401");
    assert.equal(stored.adminOrderNotifiedAt, undefined);
    assert.ok(stored.customerOrderNotifiedAt instanceof Date);
    assert.equal(stored.whatsappNotifications.customer.status, "accepted");
    assert.equal(stored.whatsappNotifications.customer.attempts[0].requestId, "test-request");
    assert.equal((await notify(stored, "admin")).sent, false);
    assert.equal(calls, 2);
    const [retry, duplicate] = await Promise.all([
      notify(stored, "admin", true), notify(stored, "admin", true),
    ]);
    assert.equal(retry.sent, true);
    assert.equal(duplicate.sent, false);
    assert.equal(calls, 3);
    assert.ok(stored.adminOrderNotifiedAt instanceof Date);
    assert.deepEqual(stored.whatsappNotifications.admin.attempts.map((attempt) => attempt.status),
      ["failed", "accepted"]);
    assert.equal((await notify(stored, "customer", true)).sent, false);
    assert.equal(calls, 3);
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test("unknown outcomes, in-flight attempts and unpaid orders cannot be retried", async () => {
  configure();
  const originalFetch = globalThis.fetch;
  const { stored, notify } = createHarness();
  let calls = 0;
  globalThis.fetch = async () => {
    calls++;
    throw new Error("local network error");
  };
  try {
    stored.paymentStatus = "pending";
    assert.equal((await notify(stored, "customer")).sent, false);
    assert.equal(calls, 0);
    stored.paymentStatus = "paid";
    assert.equal((await notify(stored, "customer")).outcome, "unknown");
    assert.equal(stored.whatsappNotifications.customer.status, "unknown");
    assert.equal(stored.customerOrderNotifiedAt, undefined);
    assert.equal((await notify(stored, "customer", true)).sent, false);
    stored.whatsappNotifications.admin = { status: "sending" };
    assert.equal((await notify(stored, "admin", true)).sent, false);
    assert.equal(calls, 1);
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test("confirmed COD orders notify both channels and do not duplicate accepted sends", async () => {
  configure();
  const originalFetch = globalThis.fetch;
  const { stored, notify } = createHarness();
  stored.paymentMethod = "cod";
  stored.paymentStatus = "cod_pending";
  stored.inventoryDeducted = false;
  const templates = [];
  globalThis.fetch = async (_url, options) => {
    const template = JSON.parse(options.body).payload.template;
    templates.push(template.name);
    assert.equal(template.to_and_components[0].components[
      template.name === "krinay_new_order" ? "body_9" : "body_6"
    ].value, "cod_pending");
    return Response.json({ status: "success", hasError: false, request_id: "cod-request" });
  };
  try {
    const results = await Promise.all([notify(stored, "admin"), notify(stored, "customer")]);
    assert.ok(results.every((result) => result.sent));
    assert.deepEqual(templates.sort(), ["krinay_new_order", "krinay_order_confirmed"]);
    assert.equal((await notify(stored, "customer")).sent, false);
    assert.equal(templates.length, 2);
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test("a customer template rejection does not prevent the admin attempt", async () => {
  configure();
  const originalFetch = globalThis.fetch;
  const { stored, notify } = createHarness();
  const templates = [];
  globalThis.fetch = async (_url, options) => {
    const name = JSON.parse(options.body).payload.template.name;
    templates.push(name);
    return name === "krinay_order_confirmed"
      ? Response.json({ status: "error", hasError: true, errors: [{ code: 123 }] })
      : Response.json({ status: "success", hasError: false, request_id: "admin-request" });
  };
  try {
    const [adminResult, customerResult] = await Promise.all([
      notify(stored, "admin"), notify(stored, "customer"),
    ]);
    assert.equal(adminResult.sent, true);
    assert.equal(customerResult.sent, false);
    assert.deepEqual(templates.sort(), ["krinay_new_order", "krinay_order_confirmed"]);
    assert.equal(stored.whatsappNotifications.customer.attempts[0].code, "PROVIDER_REJECTED");
    assert.equal(stored.whatsappNotifications.customer.providerCode, "123");
    assert.equal(stored.whatsappNotifications.customer.attempts[0].providerCode, "123");
    assert.equal(stored.customerOrderNotifiedAt, undefined);
    assert.ok(stored.adminOrderNotifiedAt instanceof Date);
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test("opt-in integration independently persists diagnostics and prevents duplicate retries", async () => {
  configure();
  configureV2();
  process.env.MSG91_WHATSAPP_V2_ENABLED = "true";
  const originalFetch = globalThis.fetch;
  const { stored, notify } = createHarness();
  stored.items[0].topSize = "L";
  stored.items[0].bottomSize = "M";
  stored.items[0].embroidery = {
    enabled: true, placement: "left-chest", line1: "Doctor Test", font: "block", textColor: "white",
  };
  let calls = 0;
  globalThis.fetch = async (url, options) => {
    calls++;
    assert.match(url, /^https:\/\/control\.msg91\.com/);
    const template = JSON.parse(options.body).payload.template;
    if (template.name === "krinay_new_order") {
      assert.match(template.to_and_components[0].components.body_7.value, /left-chest, Doctor Test/);
      assert.equal(template.to_and_components[0].components.body_5.value, "Top L / Bottom M");
      return Response.json({ status: "error", hasError: true, request_id: "failed-id",
        errors: { code: 123, message: "Invalid template" } });
    }
    return Response.json({ status: "success", hasError: false, request_id: "accepted-id" });
  };
  try {
    const [adminResult, customerResult] = await Promise.all([notify(stored, "admin"), notify(stored, "customer")]);
    assert.equal(adminResult.code, "PROVIDER_REJECTED");
    assert.equal(customerResult.sent, true);
    assert.equal(stored.whatsappNotifications.admin.requestId, "failed-id");
    assert.equal(stored.whatsappNotifications.admin.attempts[0].httpStatus, 200);
    assert.match(stored.whatsappNotifications.admin.attempts[0].responseBody, /"providerCode":"123"/);
    assert.equal(stored.whatsappNotifications.customer.status, "accepted");
    assert.equal((await notify(stored, "customer", true)).sent, false);
    assert.equal(calls, 2);
    globalThis.fetch = async () => { calls++; throw new Error("ambiguous"); };
    assert.equal((await notify(stored, "admin", true)).outcome, "unknown");
    assert.equal((await notify(stored, "admin", true)).sent, false);
    assert.equal(calls, 3);
  } finally {
    globalThis.fetch = originalFetch;
    delete process.env.MSG91_WHATSAPP_V2_ENABLED;
  }
});
