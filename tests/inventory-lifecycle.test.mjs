import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { runInThisContext } from "node:vm";
import {
  getInventoryStock,
  hasProductInventoryStock,
} from "../lib/inventory-availability.ts";
import { products } from "../data/products.ts";
import { getProductSizeSurcharge } from "../lib/size-pricing.ts";
import {
  getClassicScrubPartPrice,
  getScrubSetBasePrice,
  isClassicScrub,
} from "../lib/scrub-pricing.ts";

const require = createRequire(import.meta.url);
const ts = require("typescript");

function loadPrepareOrderItems() {
  const source = readFileSync(new URL("../app/api/orders/route.ts", import.meta.url), "utf8");
  const js = ts.transpileModule(source, {
    compilerOptions: { module: ts.ModuleKind.CommonJS },
  }).outputText;
  const orderModule = { exports: {} };
  const mocks = {
    "@/data/products": { products },
    "@/lib/size-pricing": { getProductSizeSurcharge },
    "@/lib/scrub-pricing": {
      getClassicScrubPartPrice,
      getScrubSetBasePrice,
      isClassicScrub,
    },
  };
  runInThisContext(
    `(function(require, module, exports) { ${js}\n exports.prepareOrderItems = prepareOrderItems; })`,
  )(
    (name) => mocks[name] ?? (name.startsWith("@/") ? {} : require(name)),
    orderModule,
    orderModule.exports,
  );
  return orderModule.exports.prepareOrderItems;
}

function createInventoryHarness(initialStock) {
  const orders = new Map();
  const inventory = initialStock.map((record) => structuredClone(record));
  let nextId = 1;

  class MockOrder {
    constructor(data = {}) {
      Object.assign(this, data);
      this._id ??= `order-${nextId++}`;
    }

    async save() {
      orders.set(this._id, structuredClone(this));
      return this;
    }

    static findById(id) {
      return {
        session() {
          return this;
        },
        then(resolve, reject) {
          const stored = orders.get(String(id));
          const order = stored
            ? new MockOrder(structuredClone(stored))
            : null;
          return Promise.resolve(order).then(resolve, reject);
        },
      };
    }

    static find(criteria) {
      const matches = [...orders.values()]
        .filter((order) =>
          order.paymentMethod === criteria.paymentMethod &&
          order.paymentStatus === criteria.paymentStatus &&
          order.inventoryReservationStatus === criteria.inventoryReservationStatus &&
          order.inventoryReservationExpiresAt <= criteria.inventoryReservationExpiresAt.$lte,
        )
        .map(({ _id }) => ({ _id }));

      return {
        select() {
          return this;
        },
        lean() {
          return Promise.resolve(matches);
        },
      };
    }
  }

  const MockInventory = {
    async updateOne(filter, update) {
      const field = Object.keys(filter).find((key) =>
        ["topStock", "bottomStock"].includes(key),
      );
      const variantFilter = filter[field]?.$elemMatch;
      const stockPath = Object.keys(update.$inc)[0];
      const delta = update.$inc[stockPath];
      const record = inventory.find((entry) =>
        entry.productId === filter.productId &&
        entry.color === filter.color,
      );
      const variant = record?.[field]?.find((entry) =>
        entry.size === variantFilter?.size &&
        (variantFilter.stock?.$gte === undefined ||
          entry.stock >= variantFilter.stock.$gte),
      );

      if (!variant) {
        return { matchedCount: 0 };
      }

      variant.stock += delta;
      return { matchedCount: 1 };
    },
  };

  const MockMongoose = {
    async startSession() {
      return {
        async withTransaction(callback) {
          const ordersBefore = structuredClone([...orders.entries()]);
          const inventoryBefore = structuredClone(inventory);

          try {
            await callback();
          } catch (error) {
            orders.clear();
            for (const [id, order] of ordersBefore) {
              orders.set(id, order);
            }
            inventory.splice(0, inventory.length, ...inventoryBefore);
            throw error;
          }
        },
        async endSession() {},
      };
    },
  };

  const modulePath = new URL("../lib/inventory.ts", import.meta.url);
  const source = readFileSync(modulePath, "utf8");
  const js = ts.transpileModule(source, {
    compilerOptions: { module: ts.ModuleKind.CommonJS },
  }).outputText;
  const inventoryModule = { exports: {} };
  const mocks = {
    "server-only": {},
    mongoose: { __esModule: true, default: MockMongoose },
    "@/models/Inventory": { __esModule: true, default: MockInventory },
    "@/models/Order": { __esModule: true, default: MockOrder },
  };

  runInThisContext(`(function(require, module, exports) { ${js}\n})`)(
    (name) => mocks[name] ?? require(name),
    inventoryModule,
    inventoryModule.exports,
  );

  return {
    service: inventoryModule.exports,
    inventory,
    orders,
  };
}

function makeInventory(stock = 1) {
  return [
    {
      productId: "scrub-1",
      color: "Navy Blue",
      topStock: [{ size: "M", stock }],
      bottomStock: [{ size: "M", stock }],
    },
  ];
}

function makeOrder(paymentMethod = "cod") {
  return {
    orderNumber: "KRN260101000001",
    paymentMethod,
    paymentStatus: paymentMethod === "cod" ? "cod_pending" : "pending",
    orderStatus: paymentMethod === "cod" ? "confirmed" : "pending",
    items: [
      {
        productId: "scrub-1",
        color: "Navy Blue",
        purchaseType: "set",
        topSize: "M",
        bottomSize: "M",
        quantity: 1,
      },
    ],
  };
}

test("catalog inventory availability is color- and size-specific", () => {
  const inventory = makeInventory(0);
  inventory[0].topStock[0].stock = 3;

  assert.equal(
    getInventoryStock(inventory, "scrub-1", "navy blue", "top", "M"),
    3,
  );
  assert.equal(
    getInventoryStock(inventory, "scrub-1", "Navy Blue", "bottom", "M"),
    0,
  );
  assert.equal(
    getInventoryStock(inventory, "scrub-1", "Royal Blue", "top", "M"),
    0,
  );
  assert.equal(
    hasProductInventoryStock(inventory, "scrub-1", ["Navy Blue"]),
    true,
  );
  assert.equal(
    hasProductInventoryStock(inventory, "scrub-1", ["Royal Blue"]),
    false,
  );
});

test("single-size Classic sets reserve both selected sizes and use live stock", async () => {
  const prepareOrderItems = loadPrepareOrderItems();
  const product = products.find((item) => item.id === "classic-v-neck-womens-black");
  assert.ok(product);
  const [item] = prepareOrderItems([{
    productId: product.id,
    color: "Black",
    size: "M",
    topSize: "M",
    bottomSize: "M",
    purchaseType: "set",
    quantity: 50,
  }]);

  assert.equal(item.purchaseType, "set");
  assert.equal(item.topSize, "M");
  assert.equal(item.bottomSize, "M");
  assert.equal(item.basePrice, 1099);

  const harness = createInventoryHarness([{
    productId: product.id,
    color: "Black",
    topStock: [{ size: "M", stock: 50 }],
    bottomStock: [{ size: "M", stock: 50 }],
  }]);
  await harness.service.createOrderWithInventoryReservation({
    ...makeOrder(),
    items: [item],
  });
  assert.equal(harness.inventory[0].topStock[0].stock, 0);
  assert.equal(harness.inventory[0].bottomStock[0].stock, 0);
  await assert.rejects(
    harness.service.createOrderWithInventoryReservation({
      ...makeOrder(),
      items: [{ ...item, quantity: 1 }],
    }),
    /does not have enough stock/,
  );
});

test("lab coat orders reserve the selected configured size without changing legacy orders", async () => {
  const prepareOrderItems = loadPrepareOrderItems();
  const [item] = prepareOrderItems([{ productId: "4-female", color: "White", size: "M", quantity: 1 }]);
  assert.equal(item.purchaseType, "");
  assert.equal(item.inventoryTrackedPart, "top");
  const harness = createInventoryHarness([{
    productId: "4-female", color: "White", topStock: [{ size: "M", stock: 1 }], bottomStock: [],
  }]);
  const order = await harness.service.createOrderWithInventoryReservation({ ...makeOrder(), items: [item] });
  assert.equal(harness.inventory[0].topStock[0].stock, 0);
  await assert.rejects(harness.service.createOrderWithInventoryReservation({ ...makeOrder(), items: [item] }), /does not have enough stock/);
  await harness.service.cancelOrderAndRestoreInventory(order._id);
  assert.equal(harness.inventory[0].topStock[0].stock, 1);
  const legacy = { ...item, inventoryTrackedPart: "" };
  await harness.service.createOrderWithInventoryReservation({ ...makeOrder(), items: [legacy] });
  assert.equal(harness.inventory[0].topStock[0].stock, 1);
  const missing = createInventoryHarness([]);
  await assert.rejects(missing.service.createOrderWithInventoryReservation({ ...makeOrder(), items: [item] }), /does not have enough stock/);
});

test("Classic Top, Bottom and Set use separate prices and deduct only their own inventory", async () => {
  const prepareOrderItems = loadPrepareOrderItems();
  const liveClassic = products.filter(
    (item) => item.style === "v-neck" && item.inStock,
  );
  assert.deepEqual(
    liveClassic.map((item) => item.colors[0]).sort(),
    ["Black", "Coffee", "Navy Blue", "Purple"],
  );

  for (const product of liveClassic) {
    const color = product.colors[0];
    const base = { productId: product.id, color, quantity: 1, topSize: "M", bottomSize: "M" };
    const priceOf = (purchaseType, extra = {}) =>
      prepareOrderItems([{ ...base, purchaseType, ...extra }])[0].basePrice;

    assert.equal(priceOf("top"), 500, `${color} top`);
    assert.equal(priceOf("bottom"), 599, `${color} bottom`);
    assert.equal(priceOf("set"), 1099, `${color} set`);
    assert.equal(priceOf("top", { topSize: "XXL" }), 600, `${color} top XXL`);
    assert.equal(priceOf("set", { topSize: "XXL", bottomSize: "XXL" }), 1199, `${color} set XXL`);

    const stock = (n) => product.sizes.map((size) => ({ size, stock: n }));
    const harness = createInventoryHarness([
      { productId: product.id, color, topStock: stock(50), bottomStock: stock(50) },
    ]);
    const [top] = prepareOrderItems([{ ...base, purchaseType: "top" }]);
    const [bottom] = prepareOrderItems([{ ...base, purchaseType: "bottom", bottomSize: "L" }]);
    const [set] = prepareOrderItems([{ ...base, purchaseType: "set", topSize: "S", bottomSize: "XL" }]);
    const stockOf = (part, size) =>
      harness.inventory[0][`${part}Stock`].find((entry) => entry.size === size).stock;

    await harness.service.createOrderWithInventoryReservation({ ...makeOrder(), items: [top] });
    assert.equal(stockOf("top", "M"), 49);
    assert.equal(stockOf("bottom", "M"), 50);

    await harness.service.createOrderWithInventoryReservation({ ...makeOrder(), items: [bottom] });
    assert.equal(stockOf("top", "L"), 50);
    assert.equal(stockOf("bottom", "L"), 49);

    await harness.service.createOrderWithInventoryReservation({ ...makeOrder(), items: [set] });
    assert.equal(stockOf("top", "S"), 49);
    assert.equal(stockOf("bottom", "XL"), 49);
    assert.equal(stockOf("top", "XL"), 50);
    assert.equal(stockOf("bottom", "S"), 50);
  }
});

test("Athletic Top, Bottom and Set prices are unchanged", () => {
  const prepareOrderItems = loadPrepareOrderItems();
  const black = products.find((item) => item.id === "2-black");
  assert.ok(black);
  const base = { productId: black.id, color: "Black", quantity: 1, topSize: "M", bottomSize: "M" };
  const price = (purchaseType) =>
    prepareOrderItems([{ ...base, purchaseType }])[0].basePrice;
  assert.equal(price("top"), 949);
  assert.equal(price("bottom"), 950);
  assert.equal(price("set"), 1999);
});

test("atomic stock condition prevents negative inventory and rolls back partial variant deductions", async () => {
  const harness = createInventoryHarness(makeInventory(1));
  const { createOrderWithInventoryReservation } = harness.service;

  await createOrderWithInventoryReservation(makeOrder());

  await assert.rejects(
    createOrderWithInventoryReservation(makeOrder()),
    /does not have enough stock/,
  );
  assert.equal(harness.inventory[0].topStock[0].stock, 0);
  assert.equal(harness.inventory[0].bottomStock[0].stock, 0);
  assert.equal(harness.orders.size, 1);

  const partialHarness = createInventoryHarness([
    {
      ...makeInventory(1)[0],
      bottomStock: [{ size: "M", stock: 0 }],
    },
  ]);
  await assert.rejects(
    partialHarness.service.createOrderWithInventoryReservation(makeOrder()),
    /does not have enough stock/,
  );
  assert.equal(partialHarness.inventory[0].topStock[0].stock, 1);
  assert.equal(partialHarness.orders.size, 0);
});

test("COD and prepaid orders reserve stock once, including duplicate payment verification", async () => {
  const codHarness = createInventoryHarness(makeInventory(2));
  const codOrder =
    await codHarness.service.createOrderWithInventoryReservation(
      makeOrder("cod"),
    );
  assert.equal(codHarness.inventory[0].topStock[0].stock, 1);
  assert.equal(codOrder.inventoryReservationStatus, "reserved");
  assert.equal(codOrder.inventoryReservationExpiresAt, null);

  const prepaidHarness = createInventoryHarness(makeInventory(2));
  const prepaidOrder =
    await prepaidHarness.service.createOrderWithInventoryReservation(
      makeOrder("prepaid"),
    );
  assert.equal(prepaidHarness.inventory[0].topStock[0].stock, 1);
  assert.ok(prepaidOrder.inventoryReservationExpiresAt instanceof Date);

  await prepaidHarness.service.confirmPaidOrderAndReserveInventory(
    prepaidOrder,
    "pay-1",
  );
  await prepaidHarness.service.confirmPaidOrderAndReserveInventory(
    prepaidOrder,
    "pay-1",
  );
  assert.equal(prepaidHarness.inventory[0].topStock[0].stock, 1);
  assert.equal(prepaidHarness.orders.get(prepaidOrder._id).paymentStatus, "paid");
  await assert.rejects(
    prepaidHarness.service.cancelOrderAndRestoreInventory(
      prepaidOrder._id,
    ),
    /already refunded/,
  );
  assert.equal(prepaidHarness.inventory[0].topStock[0].stock, 1);
});

test("expired prepaid reservation and valid cancellation restore stock idempotently", async () => {
  const prepaidHarness = createInventoryHarness(makeInventory(2));
  const prepaidOrder =
    await prepaidHarness.service.createOrderWithInventoryReservation(
      makeOrder("prepaid"),
    );
  prepaidHarness.orders.get(prepaidOrder._id).inventoryReservationExpiresAt =
    new Date(0);

  assert.equal(
    await prepaidHarness.service.releaseExpiredPrepaidReservations(),
    1,
  );
  assert.equal(prepaidHarness.inventory[0].topStock[0].stock, 2);
  assert.equal(
    prepaidHarness.orders.get(prepaidOrder._id).inventoryReservationStatus,
    "released",
  );

  const codHarness = createInventoryHarness(makeInventory(2));
  const codOrder =
    await codHarness.service.createOrderWithInventoryReservation(makeOrder());
  const firstCancel =
    await codHarness.service.cancelOrderAndRestoreInventory(codOrder._id);
  const secondCancel =
    await codHarness.service.cancelOrderAndRestoreInventory(codOrder._id);

  assert.deepEqual(firstCancel, {
    cancelled: true,
    alreadyCancelled: false,
  });
  assert.deepEqual(secondCancel, {
    cancelled: false,
    alreadyCancelled: true,
  });
  assert.equal(codHarness.inventory[0].topStock[0].stock, 2);
});

test("unknown shipping outcomes block cancellation and stock restoration", async () => {
  const harness = createInventoryHarness(makeInventory(2));
  const order = await harness.service.createOrderWithInventoryReservation(makeOrder());
  harness.orders.get(order._id).shippingBooking = {
    status: "unknown",
    reconciliationStatus: "required",
  };
  await assert.rejects(
    harness.service.cancelOrderAndRestoreInventory(order._id),
    /active or created shipment/,
  );
  assert.equal(harness.inventory[0].topStock[0].stock, 1);
});

test("Shiprocket sync attempts block cancellation and stock restoration", async () => {
  for (const status of ["processing", "synced", "unknown"]) {
    const harness = createInventoryHarness(makeInventory(2));
    const order = await harness.service.createOrderWithInventoryReservation(makeOrder());
    harness.orders.get(order._id).shiprocketSync = { status };
    await assert.rejects(
      harness.service.cancelOrderAndRestoreInventory(order._id),
      /active or created shipment/,
    );
    assert.equal(harness.inventory[0].topStock[0].stock, 1);
  }
});
