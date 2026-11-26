import test from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { readFileSync } from "node:fs";
import path from "node:path";
import { runInThisContext } from "node:vm";

const require = createRequire(import.meta.url);
const ts = require("typescript");
const sourcePath = path.resolve("lib/whatsapp/msg91.ts");
const source = readFileSync(sourcePath, "utf8");
const code = ts.transpileModule(source, {
  compilerOptions: {
    module: ts.ModuleKind.CommonJS,
    esModuleInterop: true,
  },
}).outputText;
const loadedModule = { exports: {} };
runInThisContext(`(function(require, moduleObject, exports) { ${code}\n})`)(
  (specifier) => {
    if (specifier === "server-only") return {};
    return createRequire(sourcePath)(specifier);
  },
  loadedModule,
  loadedModule.exports,
);

const {
  sendCustomerOrderConfirmedWhatsApp,
  sendNewOrderWhatsApp,
} = loadedModule.exports;

test("MSG91 refuses to send when the sender is missing or invalid", async () => {
  const previous = {
    authKey: process.env.MSG91_AUTH_KEY,
    adminNumber: process.env.KRINAY_ADMIN_WHATSAPP,
    senderNumber: process.env.MSG91_WHATSAPP_NUMBER,
  };
  const previousFetch = globalThis.fetch;
  let fetchCalls = 0;
  globalThis.fetch = async () => {
    fetchCalls++;
    throw new Error("Network calls must remain mocked.");
  };

  try {
    process.env.MSG91_AUTH_KEY = "local-test-value";
    process.env.KRINAY_ADMIN_WHATSAPP = "919876543210";
    delete process.env.MSG91_WHATSAPP_NUMBER;

    const adminResult = await sendNewOrderWhatsApp({
      orderId: "local-order",
      customerName: "Local Test",
      phone: "9876543210",
      product: "Local Product",
      size: "M",
      color: "Black",
      embroidery: false,
      amount: 100,
      paymentStatus: "pending",
    });
    const customerResult = await sendCustomerOrderConfirmedWhatsApp({
      orderId: "local-order",
      customerName: "Local Test",
      phone: "9876543210",
      product: "Local Product",
      size: "M",
      amount: 100,
      paymentStatus: "paid",
    });

    assert.match(adminResult.error, /MSG91_WHATSAPP_NUMBER/);
    assert.match(customerResult.error, /MSG91_WHATSAPP_NUMBER/);
    assert.equal(fetchCalls, 0);

    process.env.MSG91_WHATSAPP_NUMBER = "1234";
    const invalidResult = await sendNewOrderWhatsApp({
      orderId: "local-order",
      customerName: "Local Test",
      phone: "9876543210",
      product: "Local Product",
      size: "M",
      color: "Black",
      embroidery: false,
      amount: 100,
      paymentStatus: "pending",
    });
    assert.match(invalidResult.error, /valid Indian WhatsApp number/);
    assert.equal(fetchCalls, 0);
  } finally {
    globalThis.fetch = previousFetch;
    for (const [key, value] of [
      ["MSG91_AUTH_KEY", previous.authKey],
      ["KRINAY_ADMIN_WHATSAPP", previous.adminNumber],
      ["MSG91_WHATSAPP_NUMBER", previous.senderNumber],
    ]) {
      if (value === undefined) delete process.env[key];
      else process.env[key] = value;
    }
  }
});
