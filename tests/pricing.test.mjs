import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { existsSync } from "node:fs";
import { createRequire } from "node:module";
import { runInThisContext } from "node:vm";

import { products } from "../data/products.ts";
import { navigationSections } from "../data/navigation.ts";
import { calculateOrderCharges } from "../lib/shipping.ts";
import { calculateCouponDiscount } from "../lib/coupon.ts";
import { getHomeProductCollections } from "../lib/home-product-collections.ts";
import {
  assertValidApronEmbroidery,
  isApronProduct,
} from "../lib/is-apron-product.ts";
import {
  getProductSizeSurcharge,
  getScrubSizeSurcharge,
} from "../lib/size-pricing.ts";
import {
  getClassicScrubPartPrice,
  getScrubSetBasePrice,
  isClassicScrub,
} from "../lib/scrub-pricing.ts";

const require = createRequire(import.meta.url);
const ts = require("typescript");
const modelPath = new URL("../models/Order.ts", import.meta.url);
const modelCode = ts.transpileModule(readFileSync(modelPath, "utf8"), {
  compilerOptions: { module: ts.ModuleKind.CommonJS },
}).outputText;
const modelModule = { exports: {} };
runInThisContext(`(function(require, module, exports) { ${modelCode}\n})`)(
  createRequire(modelPath),
  modelModule,
  modelModule.exports,
);
const Order = modelModule.exports.default;

test("available athletic sets cost 1599 for Royal Blue and 1999 for other colours", () => {
  const athletic = products.filter((product) => product.style === "athletic" && product.inStock);
  assert.ok(athletic.length > 0);
  for (const product of athletic) {
    assert.equal(product.price, 1999, product.slug);
    assert.equal(product.setPrice, 1999, product.slug);
    if (product.slug.includes("royal-blue")) {
      assert.equal(getScrubSetBasePrice(product), 1599, product.slug);
    } else {
      assert.equal(product.discountPercent, 20, product.slug);
      assert.equal(getScrubSetBasePrice(product), 1999, product.slug);
    }
  }
  const athleticSet = athletic.find((product) => !product.slug.includes("royal-blue"));
  assert.ok(athleticSet);
  assert.equal(athleticSet.price + getProductSizeSurcharge("scrub", "athletic", "M"), 1999);
  assert.equal(athleticSet.price + getProductSizeSurcharge("scrub", "athletic", "XXL"), 2249);
  assert.equal(athleticSet.price + getProductSizeSurcharge("scrub", "athletic", "XXXL"), 2249);
  const royalBlueProducts = athletic.filter((product) => product.slug.includes("royal-blue"));
  assert.equal(royalBlueProducts.length, 2);
  for (const product of royalBlueProducts) {
    assert.equal(product.originalPrice, 2499, product.slug);
    assert.equal(product.setOriginalPrice, 2499, product.slug);
    assert.equal(product.discountPercent, 36, product.slug);
    assert.equal(product.topPrice, 799);
    assert.equal(product.bottomPrice, 800);
    assert.equal(getScrubSetBasePrice(product, "Royal Blue"), 1599);
    assert.equal(getScrubSetBasePrice(product, "Black"), 1999);
    assert.equal(
      getScrubSetBasePrice(product, "Royal Blue") +
        getProductSizeSurcharge("scrub", "athletic", "M"),
      1599,
    );
    assert.equal(
      getScrubSetBasePrice(product, "Royal Blue") +
        getProductSizeSurcharge("scrub", "athletic", "XXL"),
      1849,
    );
  }
  for (const product of athletic) {
    assert.ok(product.sizes.includes("XXXL"), product.slug);
    assert.ok(product.topSizes.includes("XXXL"), product.slug);
    assert.ok(product.bottomSizes.includes("XXXL"), product.slug);
  }
  assert.equal(getProductSizeSurcharge("scrub", "athletic", "M"), 0);
  assert.equal(getProductSizeSurcharge("scrub", "athletic", "XXL"), 250);
  assert.equal(getProductSizeSurcharge("scrub", "athletic", "XXXL"), 250);
  assert.equal(getScrubSizeSurcharge("scrub", "XXL", "XXL"), 250);
});

test("order pricing uses the new athletic set price without changing separate pieces", () => {
  const routePath = new URL("../app/api/orders/route.ts", import.meta.url);
  const routeCode = ts.transpileModule(readFileSync(routePath, "utf8"), {
    compilerOptions: { module: ts.ModuleKind.CommonJS },
  }).outputText;
  const routeModule = { exports: {} };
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
    `(function(require, module, exports) { ${routeCode}\n exports.prepareOrderItems = prepareOrderItems; })`,
  )(
    (name) => mocks[name] ?? (name.startsWith("@/") ? {} : require(name)),
    routeModule,
    routeModule.exports,
  );
  const prepare = routeModule.exports.prepareOrderItems;
  for (const product of products.filter((p) => p.style === "athletic" && p.inStock)) {
    for (const color of product.colors) {
      const item = { productId: product.id, color, quantity: 1, topSize: "M", bottomSize: "M" };
      const expectedSetPrice = color === "Royal Blue" ? 1599 : 1999;
      assert.equal(prepare([{ ...item, purchaseType: "set" }])[0].basePrice, expectedSetPrice, `${product.slug}: ${color}`);
    }
  }
  const product = products.find((p) => p.slug === "womens-athletic-scrub-set-royal-blue");
  const item = { productId: product.id, color: "Royal Blue", quantity: 1, topSize: "M", bottomSize: "M" };
  assert.equal(prepare([{ ...item, purchaseType: "top" }])[0].basePrice, 799);
  assert.equal(prepare([{ ...item, purchaseType: "bottom" }])[0].basePrice, 800);
});

test("Coming Soon collections use distinct model photos and preserve their catalog status", () => {
  const expectedImages = {
    "101": "/images/products/scrubs/men/airforce-blue/01-full-front.jpg",
    "102": "/images/products/scrubs/men/black/MBLK-2.jpg",
    "103": "/images/products/scrubs/women/wine/01-full-front.jpg",
    "104": "/images/products/scrubs/women/olive/01-full-front.jpg",
    "105": "/images/products/scrubs/men/wine/01-full-front.jpg",
  };
  const selectedProducts = Object.keys(expectedImages).map((id) =>
    products.find((product) => product.id === id),
  );
  const imagePaths = selectedProducts.map((product) => {
    assert.ok(product);
    assert.equal(product.inStock, false, product.slug);
    assert.equal(product.image, expectedImages[product.id], product.slug);
    assert.ok(
      existsSync(new URL(`../public${product.image}`, import.meta.url)),
      `${product.slug}: missing ${product.image}`,
    );
    assert.ok(!product.image.includes("classic-v-neck.jpg"), product.slug);
    return product.image;
  });
  assert.equal(new Set(imagePaths).size, imagePaths.length);
});

test("Classic V-Neck prices include their extended-size price instead of Athletic surcharge", () => {
  const classic = products.filter(
    (product) => product.style === "v-neck" && product.inStock,
  );
  assert.equal(classic.length, 3);
  for (const product of classic) {
    assert.equal(product.price, 1099, product.slug);
    assert.ok(product.sizes.includes("XL"), product.slug);
    assert.ok(product.sizes.includes("XXL"), product.slug);
    assert.ok(product.sizes.includes("XXXL"), product.slug);
    assert.equal(product.price + getProductSizeSurcharge("scrub", "v-neck", "XL"), 1099);
    assert.equal(product.price + getProductSizeSurcharge("scrub", "v-neck", "XXL"), 1199);
    assert.equal(product.price + getProductSizeSurcharge("scrub", "v-neck", "XXXL"), 1199);
  }
  assert.equal(getProductSizeSurcharge("scrub", "v-neck", "XL"), 0);
  assert.equal(getProductSizeSurcharge("scrub", "v-neck", "XXL"), 100);
  assert.equal(getProductSizeSurcharge("scrub", "v-neck", "XXXL"), 100);
});

test("delivery and COD are independent and based on discounted subtotal", () => {
  const cases = [
    [1899, 0, "prepaid", 0, 0, 1899],
    [1899, 0, "cod", 0, 100, 1999],
    [1500, 0, "prepaid", 99, 0, 1599],
    [1500, 0, "cod", 99, 100, 1699],
    [1599, 0, "prepaid", 99, 0, 1698],
    [1599, 0, "cod", 99, 100, 1798],
    [1600, 0, "prepaid", 0, 0, 1600],
    [1600, 0, "cod", 0, 100, 1700],
    [1699, 100, "prepaid", 99, 0, 1698],
    [1700, 100, "cod", 0, 100, 1700],
    [1899, 190, "prepaid", 0, 0, 1709],
    [1899, 189.9, "cod", 0, 100, 1809.1],
    [1899, 399, "cod", 99, 100, 1699],
    [0, 0, "cod", 0, 0, 0],
  ];
  for (const [subtotal, discount, method, shipping, cod, total] of cases) {
    const result = calculateOrderCharges(subtotal, discount, method);
    assert.equal(result.shippingCharge, shipping);
    assert.equal(result.codCharge, cod);
    assert.equal(result.total, total);
  }
});

test("SHUBHAM10 applies one backend discount to every validated product type and mixed cart", () => {
  const athletic = products.find((product) => product.style === "athletic" && product.inStock);
  const classic = products.find((product) => product.style === "v-neck" && product.inStock);
  const apron = products.find((product) => product.productType === "lab-coat" && product.inStock);
  assert.ok(athletic?.colors.includes("Royal Blue"));
  assert.ok(classic);
  assert.ok(apron);
  const subtotals = [
    athletic.price,
    classic.price,
    apron.price,
    athletic.price + classic.price + apron.price,
  ];
  for (const subtotal of subtotals) {
    const result = calculateCouponDiscount(" shubham10 ", subtotal);
    assert.equal(result.couponCode, "SHUBHAM10");
    assert.equal(result.discount, Math.round(subtotal * 0.1 * 100) / 100);
  }
  assert.deepEqual(calculateCouponDiscount("", 1000), {
    couponCode: "",
    discount: 0,
  });

  assert.throws(
    () => calculateCouponDiscount("SHUBHAM10 SHUBHAM10", 1000),
    /Invalid coupon code/,
  );
  assert.throws(
    () => calculateCouponDiscount("SHUBHAM10", 0),
    /empty cart/,
  );
});

test("apron product identification rejects scrub-only embroidery choices", () => {
  assert.equal(isApronProduct("Flex-U Premium Medical Apron"), true);
  assert.equal(isApronProduct("Women's Lab Coat"), true);
  assert.equal(isApronProduct("Women's Athletic Scrub Set"), false);
  assert.doesNotThrow(() =>
    assertValidApronEmbroidery("Flex-U Medical Apron", "top", false),
  );
  assert.throws(
    () => assertValidApronEmbroidery("Flex-U Medical Apron", "bottom", false),
    /top embroidery only/,
  );
  assert.throws(
    () => assertValidApronEmbroidery("Flex-U Medical Apron", "top", true),
    /top embroidery only/,
  );
  assert.doesNotThrow(() =>
    assertValidApronEmbroidery("Athletic Scrub Set", "bottom", true),
  );
});

test("homepage New Launch and New Arrivals use catalog metadata without duplicates", () => {
  const { newLaunchProducts, newArrivals } =
    getHomeProductCollections(products);
  const launchIds = new Set(newLaunchProducts.map((product) => product.id));

  assert.ok(newLaunchProducts.length > 0);
  assert.ok(newArrivals.length > 0);
  assert.ok(
    newLaunchProducts.every(
      (product) =>
        product.badge?.toLowerCase() === "new" &&
        product.inStock &&
        product.stock > 0,
    ),
  );
  assert.ok(
    newArrivals.every(
      (product) =>
        product.isNewArrival &&
        product.inStock &&
        product.stock > 0 &&
        !launchIds.has(product.id),
    ),
  );
  for (const collection of [newLaunchProducts, newArrivals]) {
    for (let index = 1; index < collection.length; index++) {
      assert.ok(
        Date.parse(collection[index - 1].createdAt ?? "") >=
          Date.parse(collection[index].createdAt ?? ""),
      );
    }
  }
});

test("category navigation separates Athletic, Classic V-Neck and Mandarin Coming Soon", () => {
  const women = navigationSections.find((section) => section.label === "Women");
  const men = navigationSections.find((section) => section.label === "Men");
  assert.ok(women?.items.some(
    (item) =>
      item.name === "Athletic V-Neck Scrubs" &&
      item.href === "/shop?category=Women&style=athletic",
  ));
  assert.ok(women?.items.some(
    (item) =>
      item.name === "Classic V-Neck Scrubs" &&
      item.href === "/shop?category=Women&style=v-neck",
  ));
  assert.ok(women?.extraLinks.some(
    (item) => item.href === "/coming-soon?category=Women&type=mandarin",
  ));
  assert.ok(men?.extraLinks.some(
    (item) => item.href === "/coming-soon?category=Men&type=mandarin",
  ));
});

test("active catalog images exist and Classic products only use verified Classic galleries", () => {
  for (const product of products) {
    const imagePaths = [
      product.image,
      ...(product.images ?? []),
      ...Object.values(product.colorImages ?? {}).flat(),
    ].filter((src) => typeof src === "string" && src.startsWith("/images/"));
    for (const src of imagePaths) {
      assert.ok(
        existsSync(new URL(`../public${src}`, import.meta.url)),
        `${product.slug}: missing ${src}`,
      );
    }
  }

  const classic = products.filter(
    (product) => product.style === "v-neck" && product.inStock,
  );
  assert.ok(classic.length > 0);
  for (const product of classic) {
    assert.ok(
      product.images.every((src) =>
        src.includes("/images/products/scrubs/classic/women/"),
      ),
      product.slug,
    );
  }
});

test("order charge defaults preserve historical shipping and totals", () => {
  const historicalOrder = new Order({
    pricing: { subtotal: 1500, discount: 0, shippingCharge: 100, gstIncluded: 0, total: 1600 },
  });
  assert.equal(historicalOrder.pricing.codCharge, 0);
  assert.equal(historicalOrder.pricing.shippingCharge, 100);
  assert.equal(historicalOrder.pricing.total, 1600);
  const newOrder = new Order({
    pricing: { subtotal: 1899, discount: 0, shippingCharge: 0, codCharge: 100, gstIncluded: 0, total: 1999 },
  });
  assert.equal(newOrder.pricing.codCharge, 100);
  assert.equal(newOrder.pricing.total, 1999);
});
