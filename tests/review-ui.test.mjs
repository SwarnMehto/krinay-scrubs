import test from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { readFileSync } from "node:fs";
import { runInThisContext } from "node:vm";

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
  return loaded.exports.default;
}

test("star selector exposes five keyboard-accessible radio choices and the selected rating", () => {
  const StarSelector = load("../components/reviews/StarSelector.tsx", {
    "lucide-react": { Star: () => React.createElement("svg") },
  });
  const markup = renderToStaticMarkup(React.createElement(StarSelector, { value: 3, onChange: () => {}, required: true }));
  assert.equal((markup.match(/type="radio"/g) ?? []).length, 5);
  assert.match(markup, /aria-label="3 stars"[^>]*checked/);
  assert.match(markup, /3 out of 5 stars/);
  assert.match(markup, /required/);
});

test("guest review form submits the selected product without a title", async () => {
  const values = ["coffee", 4, "Good quality", "Test", "test@example.test", [], "", "", false];
  const setters = [];
  const ReviewForm = load("../components/reviews/ReviewForm.tsx", {
    react: { ...React, useState: () => {
      const value = values.shift();
      const state = { value };
      setters.push(state);
      return [value, (next) => { state.value = next; }];
    } },
    "@/data/products": { products: [{ id: "coffee", name: "Coffee" }, { id: "black", name: "Black" }] },
    "./StarSelector": { __esModule: true, default: () => null },
  });

  const form = ReviewForm({ initialProductId: "coffee" });
  const originalFetch = globalThis.fetch;
  const originalFormData = globalThis.FormData;
  let reset = false;
  try {
    globalThis.FormData = class {
      constructor() { this.values = new Map(); }
      set(key, value) { this.values.set(key, value); }
      append(key, value) { this.values.set(key, value); }
      get(key) { return this.values.get(key) ?? null; }
    };
    globalThis.fetch = async (url, options) => {
      assert.equal(url, "/api/reviews");
      assert.equal(options.method, "POST");
      assert.equal(options.body.get("productId"), "coffee");
      assert.equal(options.body.get("rating"), "4");
      assert.equal(options.body.get("comment"), "Good quality");
      assert.equal(options.body.get("contact"), "test@example.test");
      assert.equal(options.body.get("title"), null);
      return { ok: true, json: async () => ({ success: true }) };
    };
    await form.props.onSubmit({ preventDefault() {}, currentTarget: { reset() { reset = true; } } });
    assert.equal(reset, true);
    assert.match(setters[7].value, /published/);
  } finally {
    globalThis.fetch = originalFetch;
    globalThis.FormData = originalFormData;
  }
});

test("product review section fetches and preselects the exact product", async () => {
  const effects = [];
  let result;
  const ReviewForm = () => null;
  const ProductReviews = load("../components/product/ProductReviews.tsx", {
    react: { ...React,
      useState: (initial) => [initial === false ? true : initial, (value) => {
        if (value && typeof value === "object" && "productId" in value) result = value;
      }],
      useRef: (value) => ({ current: value }),
      useEffect: (callback) => effects.push(callback),
    },
    "next/link": { __esModule: true, default: () => null },
    "lucide-react": { Star: () => null },
    "@/components/reviews/ReviewForm": { __esModule: true, default: ReviewForm },
  });

  const tree = ProductReviews({ productId: "coffee", productName: "Coffee" });
  const findForm = (node) => {
    if (!node || typeof node !== "object") return null;
    if (node.type === ReviewForm) return node;
    return React.Children.toArray(node.props?.children).map(findForm).find(Boolean) ?? null;
  };
  const form = findForm(tree);
  assert.equal(form.props.initialProductId, "coffee");
  assert.equal(form.props.locked, true);

  const originalFetch = globalThis.fetch;
  try {
    globalThis.fetch = async (url) => {
      assert.equal(url, "/api/reviews?productId=coffee");
      return { ok: true, json: async () => ({ success: true, reviews: [], count: 0, average: 0 }) };
    };
    effects.forEach((effect) => effect());
    await new Promise((resolve) => setImmediate(resolve));
    assert.equal(result.productId, "coffee");
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test("product reviews retain their details without showing purchase verification badges", () => {
  const reviews = [
    { id: "1", customerName: "Test A", rating: 5, comment: "Good fit", createdAt: "2025-01-01", verifiedPurchase: true, photos: ["/customer.jpg"] },
    { id: "2", customerName: "Test B", rating: 4, comment: "Comfortable", createdAt: "2025-01-02", verifiedPurchase: false },
  ];
  const ProductReviews = load("../components/product/ProductReviews.tsx", {
    react: { ...React,
      useState: (initial) => [initial === null ? { productId: "coffee", reviews, average: 4.5, count: 2 } : initial, () => {}],
      useRef: (value) => ({ current: value }),
      useEffect: () => {},
    },
    "next/link": { __esModule: true, default: ({ children }) => React.createElement("a", null, children) },
    "lucide-react": { Star: () => null },
    "@/components/reviews/ReviewForm": { __esModule: true, default: () => null },
  });
  const markup = renderToStaticMarkup(React.createElement(ProductReviews, { productId: "coffee", productName: "Coffee" }));
  const cards = markup.split("<article").slice(1);
  assert.equal(cards.length, 2);
  assert.match(cards[0], /Test A/);
  assert.match(cards[0], /5 \/ 5/);
  assert.match(cards[0], /Good fit/);
  assert.match(cards[0], /<time/);
  assert.match(cards[0], /src="\/customer.jpg"/);
  assert.match(cards[1], /Test B/);
  assert.match(cards[1], /Comfortable/);
  assert.doesNotMatch(markup, /Verified purchase|Purchase not verified/i);
});

function loadReviewsPage({ result = null, formOpen = false, effects = [], setResult = () => {}, setError = () => {} } = {}) {
  const states = [result, "", formOpen, 0];
  let stateIndex = 0;
  const ReviewForm = () => null;
  const ReviewsClient = load("../app/reviews/reviews-client.tsx", {
    react: { ...React,
      useState: () => {
        const index = stateIndex++;
        return [states[index], index === 0 ? setResult : index === 1 ? setError : () => {}];
      },
      useEffect: (effect) => effects.push(effect),
    },
    "next/image": { __esModule: true, default: ({ src, alt }) => React.createElement("img", { src, alt }) },
    "next/link": { __esModule: true, default: ({ href, children }) => React.createElement("a", { href }, children) },
    "next/navigation": { useSearchParams: () => new URLSearchParams("productId=coffee") },
    "lucide-react": { Star: () => React.createElement("svg"), ImageOff: () => React.createElement("svg") },
    "@/components/reviews/ReviewForm": { __esModule: true, default: ReviewForm },
    "@/data/products": { products: [
      { id: "coffee", name: "Coffee", slug: "coffee", image: "/coffee.jpg" },
      { id: "black", name: "Black", slug: "black", image: "/black.jpg" },
    ] },
    "./reviews.module.css": { __esModule: true, default: { enter: "enter" } },
  });
  return { ReviewsClient, ReviewForm };
}

test("reviews page displays all product cards with exact thumbnails and no browsing filters", () => {
  const { ReviewsClient } = loadReviewsPage({ result: { reviews: [
    { id: "1", productId: "coffee", productName: "Coffee", customerName: "Test A", rating: 5, comment: "Good fit", createdAt: "2025-01-01", verifiedPurchase: true, photos: ["/customer.jpg"] },
    { id: "2", productId: "black", productName: "Black", customerName: "Test B", rating: 4, comment: "Comfortable", createdAt: "2025-01-02", verifiedPurchase: false },
    { id: "3", productId: "retired", productName: "Retired product", customerName: "Test C", rating: 3, comment: "Fine", createdAt: "2025-01-03", verifiedPurchase: false },
  ], count: 3, loadingMore: false } });
  const markup = renderToStaticMarkup(React.createElement(ReviewsClient));
  assert.match(markup, /Write a Review/);
  assert.doesNotMatch(markup, /Choose a product|Filter by rating|Show all ratings/);
  const cards = markup.split("<article").slice(1);
  assert.equal(cards.length, 3);
  assert.match(cards[0], /src="\/coffee.jpg"/);
  assert.match(cards[0], /href="\/product\/coffee"/);
  assert.match(cards[0], /src="\/customer.jpg"/);
  assert.match(cards[1], /src="\/black.jpg"/);
  assert.match(cards[1], /href="\/product\/black"/);
  assert.doesNotMatch(markup, /Verified purchase|Purchase not verified/i);
  assert.match(cards[2], /Product image unavailable/);
  assert.match(cards[2], /Retired product/);
  assert.doesNotMatch(cards[2], /\/coffee.jpg|\/black.jpg/);
});

test("reviews page automatically loads all pages without product filters", async () => {
  const effects = [];
  let result;
  const { ReviewsClient } = loadReviewsPage({ effects, setResult: (value) => { result = value; } });
  ReviewsClient();
  const calls = [];
  const originalFetch = globalThis.fetch;
  try {
    globalThis.fetch = async (url) => {
      calls.push(url);
      return { ok: true, json: async () => calls.length === 1
        ? { success: true, reviews: [{ id: "1", productId: "coffee" }], count: 2, hasMore: true }
        : { success: true, reviews: [{ id: "1", productId: "coffee" }, { id: "2", productId: "black" }], count: 2, hasMore: false } };
    };
    const cleanup = effects[0]();
    await new Promise((resolve) => setImmediate(resolve));
    assert.deepEqual(calls, ["/api/reviews", "/api/reviews?page=2"]);
    assert.deepEqual(result.reviews.map((item) => item.productId), ["coffee", "black"]);
    assert.equal(result.loadingMore, false);
    cleanup();
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test("reviews page reports an error if a later review page fails", async () => {
  const effects = [];
  let error;
  const { ReviewsClient } = loadReviewsPage({ effects, setError: (value) => { error = value; } });
  ReviewsClient();
  let calls = 0;
  const originalFetch = globalThis.fetch;
  try {
    globalThis.fetch = async () => ++calls === 1
      ? { ok: true, json: async () => ({ success: true, reviews: [{ id: "1" }], count: 2, hasMore: true }) }
      : { ok: false };
    const cleanup = effects[0]();
    await new Promise((resolve) => setImmediate(resolve));
    assert.equal(calls, 2);
    assert.match(error, /temporarily unavailable/);
    cleanup();
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test("review form retains product preselection without filtering the public list", () => {
  const { ReviewsClient, ReviewForm } = loadReviewsPage({ formOpen: true });
  const findForm = (node) => {
    if (!node || typeof node !== "object") return null;
    if (node.type === ReviewForm) return node;
    return React.Children.toArray(node.props?.children).map(findForm).find(Boolean) ?? null;
  };
  assert.equal(findForm(ReviewsClient()).props.initialProductId, "coffee");
});

test("empty review state appears only when the published count is zero", () => {
  const empty = loadReviewsPage({ result: { reviews: [], count: 0, loadingMore: false } });
  assert.match(renderToStaticMarkup(React.createElement(empty.ReviewsClient)), /No reviews yet/);
  const changed = loadReviewsPage({ result: { reviews: [], count: 1, loadingMore: false } });
  const markup = renderToStaticMarkup(React.createElement(changed.ReviewsClient));
  assert.doesNotMatch(markup, /No reviews yet/);
  assert.match(markup, /Reviews changed while loading/);
});
