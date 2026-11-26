import test from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { readFileSync } from "node:fs";
import path from "node:path";
import { runInThisContext } from "node:vm";

const root = path.resolve(import.meta.dirname, "..");
const require = createRequire(import.meta.url);
const ts = require("typescript");

function loadTypeScriptModule(relativePath, overrides = {}) {
  const filePath = path.join(root, relativePath);
  const source = readFileSync(filePath, "utf8");
  const code = ts.transpileModule(source, {
    compilerOptions: {
      module: ts.ModuleKind.CommonJS,
      esModuleInterop: true,
    },
  }).outputText;
  const loadedModule = { exports: {} };
  const localRequire = createRequire(filePath);
  const resolveImport = (specifier) => {
    if (specifier in overrides) return overrides[specifier];
    if (specifier.startsWith("@/")) {
      return loadTypeScriptModule(`${specifier.slice(2)}.ts`, overrides);
    }
    return localRequire(specifier);
  };
  runInThisContext(`(function(require, moduleObject, exports) { ${code}\n})`)(
    resolveImport,
    loadedModule,
    loadedModule.exports,
  );
  return loadedModule.exports;
}

process.env.AUTH_OTP_SECRET = "local-test-secret";
const {
  canTrackOrderWithProof,
  createVerificationProof,
  TRACKING_ACCESS_DENIED,
  verifyVerificationProof,
} = loadTypeScriptModule("lib/auth/verification-proof.ts");

let orderLookupCount = 0;
let carrierCallCount = 0;
let otpSendCount = 0;
const mockOrder = {
  orderNumber: "KR-TEST-ORDER",
  customer: { phone: "+919876543210" },
  activeShippingProvider: "delhivery",
  delhiveryAwb: "AWB-TEST",
  delhiveryStatus: "in_transit",
  delhiveryTrackingHistory: [],
  delhiveryOperationStatus: "complete",
  delhiveryLatestScanAt: null,
  orderStatus: "shipped",
  paymentStatus: "paid",
  shipmentApprovalStatus: "approved",
};
const trackingRoute = loadTypeScriptModule(
  "app/api/orders/track/route.ts",
  {
    "next/server": {
      NextResponse: {
        json: (body, init = {}) => ({
          body,
          status: init.status ?? 200,
          headers: init.headers ?? {},
        }),
      },
    },
    "@/lib/whatsapp/msg91": { sendNewOrderWhatsApp: async () => {} },
    "@/lib/mongodb": { connectDatabase: async () => {} },
    "@/lib/shiprocket": {
      getShiprocketShipmentDetails: async () => {
        carrierCallCount++;
        return {};
      },
      getShiprocketTrackingByAwb: async () => {
        carrierCallCount++;
        return {};
      },
      getShiprocketTrackingByShipmentId: async () => {
        carrierCallCount++;
        return {};
      },
    },
    "@/models/Order": {
      __esModule: true,
      default: {
        findOne: async (query) => {
          orderLookupCount++;
          const ids = query.$or.map((entry) =>
            Object.values(entry)[0],
          );
          return ids.includes(mockOrder.orderNumber) ||
            ids.includes(mockOrder.delhiveryAwb)
            ? mockOrder
            : null;
        },
      },
    },
  },
);
const otpRequestRoute = loadTypeScriptModule(
  "app/api/orders/track/request-otp/route.ts",
  {
    "next/server": {
      NextResponse: {
        json: (body, init = {}) => ({
          body,
          status: init.status ?? 200,
          headers: init.headers ?? {},
        }),
      },
    },
    "@/lib/auth/otp": {
      sendOtp: async () => {
        otpSendCount++;
      },
    },
    "@/lib/mongodb": { connectDatabase: async () => {} },
    "@/models/Order": {
      __esModule: true,
      default: {
        findOne: (query) => {
          const ids = query.$or.map((entry) =>
            Object.values(entry)[0],
          );
          const found = ids.includes(mockOrder.orderNumber);
          return {
            select: () => ({
              lean: async () =>
                found
                  ? { customer: { phone: mockOrder.customer.phone } }
                  : null,
            }),
          };
        },
      },
    },
  },
);

test("tracking access requires an unexpired verified phone matching the order", () => {
  const now = 1_800_000_000_000;
  const proof = createVerificationProof("9876543210", "phone", now);

  assert.equal(
    canTrackOrderWithProof("+91 98765 43210", proof),
    true,
  );
  assert.equal(canTrackOrderWithProof("9876543211", proof), false);
  assert.equal(
    canTrackOrderWithProof("9876543210", `${proof}tampered`),
    false,
  );
  assert.equal(
    verifyVerificationProof(proof, now + 10 * 60 * 1000),
    null,
  );
});

test("email verification cannot authorize phone-based order tracking", () => {
  const proof = createVerificationProof("buyer@example.com", "email");
  assert.equal(canTrackOrderWithProof("9876543210", proof), false);
});

test("unauthorized response contains no order or customer information", () => {
  assert.deepEqual(Object.keys(TRACKING_ACCESS_DENIED).sort(), [
    "message",
    "success",
  ]);
  assert.equal("tracking" in TRACKING_ACCESS_DENIED, false);
  assert.equal("phone" in TRACKING_ACCESS_DENIED, false);
  assert.equal("paymentStatus" in TRACKING_ACCESS_DENIED, false);
});

test("unauthorized tracking is indistinguishable and never reaches carrier APIs", async () => {
  const proofForAnotherCustomer = createVerificationProof(
    "9876543211",
    "phone",
  );
  const request = (trackingId) =>
    new Request("http://local/api/orders/track", {
      method: "POST",
      body: JSON.stringify({
        trackingId,
        verificationProof: proofForAnotherCustomer,
      }),
    });

  const existingOrder = await trackingRoute.POST(request(mockOrder.orderNumber));
  const unknownOrder = await trackingRoute.POST(request("KR-UNKNOWN"));

  assert.equal(existingOrder.status, 404);
  assert.deepEqual(existingOrder.body, unknownOrder.body);
  assert.equal("tracking" in existingOrder.body, false);
  assert.equal(carrierCallCount, 0);
  assert.equal(orderLookupCount, 2);
});

test("a verified matching customer can retrieve tracking details", async () => {
  const proof = createVerificationProof("9876543210", "phone");
  const response = await trackingRoute.POST(
    new Request("http://local/api/orders/track", {
      method: "POST",
      body: JSON.stringify({
        trackingId: mockOrder.orderNumber,
        verificationProof: proof,
      }),
    }),
  );

  assert.equal(response.status, 200);
  assert.equal(response.body.success, true);
  assert.equal(response.body.tracking.paymentStatus, "paid");
});

test("OTP requests do not disclose order matches and send only to the matching order phone", async () => {
  const request = (trackingId, phone) =>
    new Request("http://local/api/orders/track/request-otp", {
      method: "POST",
      body: JSON.stringify({ trackingId, phone }),
    });

  const wrongPhone = await otpRequestRoute.POST(
    request(mockOrder.orderNumber, "9876543211"),
  );
  const unknownOrder = await otpRequestRoute.POST(
    request("KR-UNKNOWN", "9876543210"),
  );
  assert.equal(wrongPhone.status, 202);
  assert.deepEqual(wrongPhone.body, unknownOrder.body);
  assert.equal("orderNumber" in wrongPhone.body, false);
  assert.equal(otpSendCount, 0);

  const matchingPhone = await otpRequestRoute.POST(
    request(mockOrder.orderNumber, "9876543210"),
  );
  assert.deepEqual(matchingPhone.body, wrongPhone.body);
  assert.equal(otpSendCount, 1);
});
