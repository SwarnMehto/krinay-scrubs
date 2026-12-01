import test from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { readFileSync } from "node:fs";
import { runInThisContext } from "node:vm";

const require = createRequire(import.meta.url);
const ts = require("typescript");
const React = require("react");
const { renderToStaticMarkup } = require("react-dom/server");

function loadHomepage(hooks) {
  const url = new URL("../components/home/HomePageClient.tsx", import.meta.url);
  const source = `${readFileSync(url, "utf8")}\nexports.testComponents = { ShopByColourSection, TestimonialsSection };`;
  const code = ts.transpileModule(source, {
    compilerOptions: { module: ts.ModuleKind.CommonJS, jsx: ts.JsxEmit.ReactJSX, esModuleInterop: true },
  }).outputText;
  const loaded = { exports: {} };
  const mocks = {
    react: { ...React, ...hooks },
    "next/link": { __esModule: true, default: ({ href, children, ...props }) => React.createElement("a", { href, ...props }, children) },
    "next/image": { __esModule: true, default: ({ src, alt }) => React.createElement("img", { src, alt }) },
    "lucide-react": new Proxy({}, { get: () => () => React.createElement("svg") }),
    "@/components/product/ProductCard": { __esModule: true, default: () => null },
    "@/components/home/HomeHero": { __esModule: true, default: () => null },
    "@/components/home/HomeImage": { __esModule: true, default: () => null },
    "@/data/products": {
      products: [],
      getAvailableClassicVNeckProductImage: (gender, colour) =>
        gender === "Women" && ["Coffee", "Black"].includes(colour)
          ? { image: "/test.jpg", product: { slug: `classic-${colour.toLowerCase()}` } }
          : null,
    },
    "@/data/homepage": {},
    "@/lib/home-product-collections": {},
  };
  runInThisContext(`(function(require,module,exports){${code}\n})`)(
    (name) => mocks[name] ?? createRequire(url)(name), loaded, loaded.exports,
  );
  return loaded.exports.testComponents;
}

test("colour section has unique swatches linking to colour-filtered shop listings", () => {
  const { ShopByColourSection } = loadHomepage({});
  const markup = renderToStaticMarkup(React.createElement(ShopByColourSection));
  for (const colour of ["Airforce", "Royal Blue", "Black", "Wine", "Coffee", "Olive", "Navy Blue", "Purple", "Fuchsia Berry", "Steel Grey", "Lavender"]) {
    assert.equal((markup.match(new RegExp(`>${colour}</h3>`, "g")) ?? []).length, 1, colour);
    const filter = colour === "Airforce" ? "Airforce Blue" : colour;
    assert.ok(markup.includes(`href="/shop?colour=${encodeURIComponent(filter)}"`), colour);
  }
  assert.match(markup, /background-color:#76513B/i);
  assert.match(markup, /rounded-full/);
  assert.doesNotMatch(markup, /Classic V-Neck/);
  assert.doesNotMatch(markup, /<img/);
});

test("shop colour matching includes both Classic and Athletic black variants and Coffee", async () => {
  const { products } = await import("../data/products.ts");
  const url = new URL("../components/product/ShopClient.tsx", import.meta.url);
  const source = `${readFileSync(url, "utf8")}\nexports.testHelpers = { getProductCardColour, canonicalColour };`;
  const code = ts.transpileModule(source, {
    compilerOptions: { module: ts.ModuleKind.CommonJS, jsx: ts.JsxEmit.ReactJSX, esModuleInterop: true },
  }).outputText;
  const loaded = { exports: {} };
  const mocks = {
    "@/components/product/ProductCard": { __esModule: true, default: () => null },
    "@/lib/scrub-style-filter": {},
  };
  runInThisContext(`(function(require,module,exports){${code}\n})`)(
    (name) => mocks[name] ?? createRequire(url)(name), loaded, loaded.exports,
  );
  const { getProductCardColour, canonicalColour } = loaded.exports.testHelpers;
  const black = products.filter((product) => getProductCardColour(product) === canonicalColour("Black"));
  assert.ok(black.some((product) => product.id.startsWith("classic-v-neck-")));
  assert.ok(black.some((product) => product.style === "athletic"));
  const coffee = products.filter((product) => getProductCardColour(product) === canonicalColour("Coffee"));
  assert.ok(coffee.some((product) => product.id === "classic-v-neck-womens-coffee"));
});

test("homepage preserves all brand highlights and links the review button to the reviews page", () => {
  const { TestimonialsSection } = loadHomepage({});
  const markup = renderToStaticMarkup(React.createElement(TestimonialsSection));
  assert.match(markup, /Loved by professionals/);
  assert.match(markup, /href="\/reviews"/);
  assert.equal((markup.match(/<article/g) ?? []).length, 6);
  assert.equal((markup.match(/>Brand highlight</g) ?? []).length, 6);
  for (const [title, description] of [
    ["Thoughtful design", "Workwear designed with the demands of healthcare in mind."],
    ["Everyday comfort", "Comfort-focused scrubs for busy days and long shifts."],
    ["Considered fit", "Styles designed to offer a comfortable, professional fit."],
    ["Practical functionality", "Useful details for the tools and essentials of your day."],
    ["Fabric choices", "Materials selected for everyday medical workwear."],
    ["Healthcare focused", "Made with the needs of healthcare professionals in mind."],
  ]) {
    assert.ok(markup.includes(title));
    assert.ok(markup.includes(description));
  }
  assert.match(markup, /<a href="\/reviews"[^>]*>Write a Review<\/a>/);
  assert.match(markup, /mt-8 grid gap-4 sm:grid-cols-2 lg:grid-cols-3/);
  assert.doesNotMatch(markup, /Verified purchase|customerName|Test review/);
});
