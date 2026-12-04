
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
    compilerOptions: {
      module: ts.ModuleKind.CommonJS,
      esModuleInterop: true,
    },
  }).outputText;

  const loadedModule = { exports: {} };

  runInThisContext(
    `(function(require, module, exports) { ${code}\n})`,
  )(
    (name) =>
      name in mocks ? mocks[name] : createRequire(url)(name),
    loadedModule,
    loadedModule.exports,
  );

  return loadedModule.exports;
}

const msg91 = loadModule("../lib/whatsapp/msg91.ts", {
  "server-only": {},
});

const ADMIN_NAMESPACE =
  "cb8d0aed_06fc_4666_a1da_8665eae9f946";

const ADMIN_NUMBER = "919876543211";
const CUSTOMER_NUMBER = "919876543210";
const SENDER_NUMBER = "919599443877";

const customerPayload = {
  orderId: "TEST-KRINAY-001",
  customerName: "Test Customer",
  phone: CUSTOMER_NUMBER,
  product: "Athletic Scrubs",
  color: "Mediterranean Olive",
  size: "M",
  quantity: 1,
  amount: 1899,
  paymentMethod: "Prepaid",
};

const adminPayload = {
  orderId: "TEST-KRINAY-001",
  customerName: "Test Customer",
  phone: CUSTOMER_NUMBER,
  product: "Athletic Scrubs x1",
  amount: 1899,
  paymentMethod: "Prepaid",
  address: "Test Address, Delhi, 110001",
};

function configure() {
  process.env.MSG91_AUTHKEY = "local-test-auth-key";
  process.env.MSG91_WHATSAPP_NUMBER = SENDER_NUMBER;
  process.env.MSG91_ADMIN_WHATSAPP = ADMIN_NUMBER;
}

function mockSuccess() {
  return Response.json({
    status: "success",
    hasError: false,
    errors: null,
    request_id: "mock-request-123",
  });
}

test("Admin template uses the new name and exactly 7 variables", async () => {
  configure();

  const originalFetch = globalThis.fetch;
  const calls = [];

  globalThis.fetch = async (url, options) => {
    calls.push({
      url,
      options,
      body: JSON.parse(options.body),
    });

    return mockSuccess();
  };

  try {
    const result = await msg91.sendNewOrderWhatsApp(adminPayload);

    assert.equal(result.sent, true);
    assert.equal(calls.length, 1);

    const call = calls[0];
    const template = call.body.payload.template;

    assert.equal(
      call.url,
      "https://api.msg91.com/api/v5/whatsapp/whatsapp-outbound-message/bulk/",
    );

    assert.equal(call.options.method, "POST");
    assert.equal(call.options.headers.authkey, "local-test-auth-key");

    assert.equal(call.body.integrated_number, SENDER_NUMBER);
    assert.equal(template.name, "krinay_new_order_admin");

    assert.equal(template.namespace, ADMIN_NAMESPACE);

    assert.deepEqual(
      template.to_and_components[0].to,
      [ADMIN_NUMBER],
    );

    const components = template.to_and_components[0].components;

    assert.equal(Object.keys(components).length, 7);

    assert.deepEqual(
      Object.values(components).map((item) => item.value),
      [
        "TEST-KRINAY-001",
        "Test Customer",
        CUSTOMER_NUMBER,
        "Athletic Scrubs x1",
        "1899",
        "Prepaid",
        "Test Address, Delhi, 110001",
      ],
    );
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test("Customer template uses the new name and exactly 8 variables", async () => {
  configure();

  const originalFetch = globalThis.fetch;
  const calls = [];

  globalThis.fetch = async (url, options) => {
    calls.push({
      url,
      body: JSON.parse(options.body),
    });

    return mockSuccess();
  };

  try {
    const result =
      await msg91.sendCustomerOrderConfirmedWhatsApp(customerPayload);

    assert.equal(result.sent, true);
    assert.equal(calls.length, 1);

    const template = calls[0].body.payload.template;

    assert.equal(
      template.name,
      "krinay_order_confirmation_customer",
    );

    assert.equal(template.namespace, undefined);

    assert.deepEqual(
      template.to_and_components[0].to,
      [CUSTOMER_NUMBER],
    );

    const components = template.to_and_components[0].components;

    assert.equal(Object.keys(components).length, 8);

    assert.deepEqual(
      Object.values(components).map((item) => item.value),
      [
        "Test Customer",
        "TEST-KRINAY-001",
        "Athletic Scrubs",
        "Mediterranean Olive",
        "M",
        "1",
        "1899",
        "Prepaid",
      ],
    );
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test("Both templates use the approved integrated sender", async () => {
  configure();

  const originalFetch = globalThis.fetch;
  const senders = [];

  globalThis.fetch = async (_url, options) => {
    senders.push(
      JSON.parse(options.body).integrated_number,
    );

    return mockSuccess();
  };

  try {
    await msg91.sendNewOrderWhatsApp(adminPayload);
    await msg91.sendCustomerOrderConfirmedWhatsApp(customerPayload);

    assert.deepEqual(senders, [
      SENDER_NUMBER,
      SENDER_NUMBER,
    ]);
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test("Missing authentication key stops request before network call", async () => {
  configure();

  const originalFetch = globalThis.fetch;
  let calls = 0;

  globalThis.fetch = async () => {
    calls++;
    throw new Error("Unexpected network request");
  };

  try {
    delete process.env.MSG91_AUTHKEY;

    const result =
      await msg91.sendCustomerOrderConfirmedWhatsApp(customerPayload);

    assert.equal(result.code, "CONFIG_AUTH");
    assert.equal(calls, 0);
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test("Invalid recipient is rejected before network request", async () => {
  configure();

  const originalFetch = globalThis.fetch;
  let calls = 0;

  globalThis.fetch = async () => {
    calls++;
    throw new Error("Unexpected network request");
  };

  try {
    const result =
      await msg91.sendCustomerOrderConfirmedWhatsApp({
        ...customerPayload,
        phone: "12345",
      });

    assert.equal(result.code, "INVALID_RECIPIENT");
    assert.equal(calls, 0);
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test("Incorrect sender number is rejected", async () => {
  configure();

  const originalFetch = globalThis.fetch;
  let calls = 0;

  globalThis.fetch = async () => {
    calls++;
    throw new Error("Unexpected network request");
  };

  try {
    process.env.MSG91_WHATSAPP_NUMBER = "919876543210";

    const result =
      await msg91.sendNewOrderWhatsApp(adminPayload);

    assert.equal(result.code, "CONFIG_SENDER");
    assert.equal(calls, 0);
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test("MSG91 rejection is recorded without exposing private response data", async () => {
  configure();

  const originalFetch = globalThis.fetch;

  globalThis.fetch = async () =>
    Response.json(
      {
        status: "error",
        hasError: true,
        request_id: "failed-request",
        errors: {
          code: 123,
          message: "Private provider details",
        },
      },
      { status: 400 },
    );

  try {
    const result =
      await msg91.sendCustomerOrderConfirmedWhatsApp(customerPayload);

    assert.equal(result.sent, false);
    assert.equal(result.code, "HTTP_400");
    assert.equal(result.httpStatus, 400);
    assert.equal(result.providerCode, "123");

    assert.doesNotMatch(
      JSON.stringify(result),
      /Private provider details/,
    );
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test("Ambiguous provider response is not marked as sent", async () => {
  configure();

  const originalFetch = globalThis.fetch;

  globalThis.fetch = async () =>
    Response.json({
      status: "success",
      hasError: false,
    });

  try {
    const result =
      await msg91.sendCustomerOrderConfirmedWhatsApp(customerPayload);

    assert.equal(result.sent, false);
    assert.equal(result.outcome, "unknown");
    assert.equal(result.code, "INVALID_RESPONSE");
  } finally {
    globalThis.fetch = originalFetch;
  }
});
