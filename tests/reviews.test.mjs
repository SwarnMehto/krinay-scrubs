import test from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { readFileSync } from "node:fs";
import { runInThisContext } from "node:vm";

const require = createRequire(import.meta.url);
const ts = require("typescript");
const { NextRequest } = require("next/server");
const mongoose = require("mongoose");
const sharp = require("sharp");

function load(path, mocks) {
  const url = new URL(path, import.meta.url);
  const code = ts.transpileModule(readFileSync(url, "utf8"), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, esModuleInterop: true },
  }).outputText;
  const loaded = { exports: {} };
  runInThisContext(`(function(require,module,exports){${code}\n})`)(
    (name) => mocks[name] ?? createRequire(url)(name), loaded, loaded.exports,
  );
  return loaded.exports;
}

const images = {
  MAX_REVIEW_PHOTO_BYTES: 1024 * 1024,
  MAX_REVIEW_PHOTOS: 3,
  validateReviewPhotos: async () => [],
  reviewPhotoUrl: (id) => `https://example.test/${id}`,
};

function createHarness(options = {}) {
  const records = new Map();
  const buckets = new Map();
  let user = null;
  let purchases = 0;
  let notices = 0;
  const products = [
    { id: "coffee", slug: "coffee", name: "Coffee" },
    { id: "black", slug: "black", name: "Black" },
  ];
  function matching(filter) {
    return [...records.values()].filter((row) =>
      (!filter.status || row.status === filter.status) &&
      (!filter.productId || row.productId === filter.productId) &&
      (!filter.rating || row.rating === filter.rating));
  }
  const Review = {
    create: async (record) => {
      const id = String(record._id);
      if (records.has(id)) throw Object.assign(new Error("duplicate"), { code: 11000 });
      records.set(id, { ...record, createdAt: new Date("2025-01-01") });
    },
    updateOne: async (filter, update) => {
      const row = records.get(String(filter._id));
      if (!row || row.status !== filter.status) return { matchedCount: 0 };
      Object.assign(row, update.$set);
      if (options.updateThrowsAfterCommit) throw new Error("response lost");
      return { matchedCount: 1 };
    },
    deleteOne: async (filter) => {
      const deleted = records.get(String(filter._id))?.status === filter.status && records.delete(String(filter._id));
      return { deletedCount: deleted ? 1 : 0 };
    },
    findById(id) { return { select() { return this; }, lean: async () => records.get(String(id)) ?? null }; },
    find(filter) {
      let offset = 0;
      return {
        sort() { return this; }, skip(value) { offset = value; return this; }, limit() { return this; },
        lean: async () => matching(filter).slice(offset, offset + 101),
      };
    },
    aggregate: async ([{ $match }]) => {
      const rows = matching($match);
      return rows.length ? [{ count: rows.length, average: rows.reduce((sum, row) => sum + row.rating, 0) / rows.length }] : [];
    },
  };
  const route = load("../app/api/reviews/route.ts", {
    "@/data/products": { products },
    "@/lib/auth/account": { getAuthenticatedUserOrNull: async () => user },
    "@/lib/mongodb": { connectDatabase: async () => {} },
    "@/lib/review-notifications": { sendReviewNotification: async () => { notices++; if (options.notificationFails) throw new Error("offline"); } },
    "@/lib/review-images": options.images ?? images,
    "@/models/Order": { __esModule: true, default: { exists: async (filter) => {
      assert.equal(filter.orderStatus, "delivered");
      assert.ok(filter.$or.length);
      purchases++;
      return options.purchased ?? false;
    } } },
    "@/models/Review": { __esModule: true, default: Review },
    "@/models/ReviewRateLimit": { __esModule: true, default: { findOneAndUpdate: (filter) => ({
      lean: async () => { const count = (buckets.get(filter._id) ?? 0) + 1; buckets.set(filter._id, count); return { count }; },
    }) } },
  });
  const submit = (body) => route.POST(new NextRequest("http://localhost/api/reviews", {
    method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body),
  }));
  return { route, submit, records, setUser: (value) => { user = value; }, purchases: () => purchases, notices: () => notices };
}

const review = { productId: "coffee", customerName: "Test", contact: "test@example.test", rating: 5, comment: "Good fit" };

test("guests publish to the exact product, remain unverified, and cannot duplicate a contact/product", async () => {
  const h = createHarness({ notificationFails: true });
  assert.equal((await h.submit(review)).status, 201);
  const row = [...h.records.values()][0];
  assert.equal(row.status, "approved");
  assert.equal(row.verifiedPurchase, false);
  assert.equal(row.notificationStatus, "pending");
  assert.equal(h.notices(), 1);
  assert.equal((await h.submit({ ...review, contact: "TEST@example.test" })).status, 409);
  assert.equal((await h.submit({ ...review, productId: "black" })).status, 201);
  const result = await (await h.route.GET(new NextRequest("http://localhost/api/reviews?productId=coffee"))).json();
  assert.equal(result.count, 1);
  assert.equal(result.average, 5);
  assert.equal(result.reviews[0].productId, "coffee");
  assert.equal("contact" in result.reviews[0], false);
  assert.equal("title" in result.reviews[0], false);
  row.status = "deleted";
  const after = await (await h.route.GET(new NextRequest("http://localhost/api/reviews?productId=coffee"))).json();
  assert.equal(after.count, 0);
  assert.deepEqual(after.reviews, []);
});

test("verified badge requires authenticated verified identity and a matching delivered order", async () => {
  const h = createHarness({ purchased: true });
  h.setUser({ _id: new mongoose.Types.ObjectId(), email: "test@example.test", emailVerified: false });
  assert.equal((await h.submit(review)).status, 201);
  assert.equal([...h.records.values()][0].verifiedPurchase, false);
  assert.equal(h.purchases(), 0);
  h.setUser({ _id: new mongoose.Types.ObjectId(), email: "test@example.test", emailVerified: true });
  assert.equal((await h.submit({ ...review, productId: "black" })).status, 201);
  assert.equal([...h.records.values()][1].verifiedPurchase, true);
  assert.equal(h.purchases(), 1);
  assert.equal((await h.submit({ ...review, productId: "black", contact: "different@example.test" })).status, 409);
});

test("invalid inputs, honeypot, rate limit and oversized body are rejected", async () => {
  const h = createHarness();
  for (const body of [
    { ...review, productId: "missing" }, { ...review, rating: 0 }, { ...review, contact: "not-an-email" },
    { ...review, title: "Not supported" }, { ...review, website: "bot" },
  ]) assert.equal((await h.submit(body)).status, 400);
  for (let i = 0; i < 5; i++) await h.submit({ ...review, productId: i % 2 ? "coffee" : "black" });
  assert.equal((await h.submit(review)).status, 429);
  const tooLarge = await h.route.POST(new NextRequest("http://localhost/api/reviews", {
    method: "POST", headers: { "content-type": "application/json" }, body: "x".repeat(3 * 1024 * 1024 + 65537),
  }));
  assert.equal(tooLarge.status, 413);
});

test("concurrent guest submissions cannot create duplicate reviews", async () => {
  const h = createHarness();
  const results = await Promise.all([h.submit(review), h.submit(review)]);
  assert.deepEqual(results.map((result) => result.status).sort(), [201, 409]);
  assert.equal(h.records.size, 1);
});

test("oversized photo is rejected by the API before a review is stored", async () => {
  const helper = load("../lib/review-images.ts", { "server-only": {}, "@/lib/cloudinary": {} });
  const h = createHarness({ images: helper });
  const form = new FormData();
  for (const [key, value] of Object.entries(review)) form.set(key, String(value));
  form.append("photos", new File([Buffer.alloc(1024 * 1024 + 1)], "large.png", { type: "image/png" }));
  const response = await h.route.POST(new NextRequest("http://localhost/api/reviews", { method: "POST", body: form }));
  assert.equal(response.status, 400);
  assert.equal(h.records.size, 0);
});

test("incomplete photo uploads are hidden and upload failures remove only incomplete records", async () => {
  let attempts = 0;
  const removed = [];
  let h;
  h = createHarness({ images: {
    ...images,
    validateReviewPhotos: async (files) => files.map(() => ({ buffer: Buffer.from("image") })),
    uploadReviewPhoto: async () => {
      assert.equal([...h.records.values()][0].status, "uploading");
      if (++attempts === 2) throw new Error("upload failed");
      return "photo-one";
    },
    removeReviewPhoto: async (id) => removed.push(id),
  } });
  const form = new FormData();
  for (const [key, value] of Object.entries(review)) form.set(key, String(value));
  form.append("photos", new File(["a"], "a.png", { type: "image/png" }));
  form.append("photos", new File(["b"], "b.png", { type: "image/png" }));
  assert.equal((await h.route.POST(new NextRequest("http://localhost/api/reviews", { method: "POST", body: form }))).status, 500);
  assert.equal(h.records.size, 0);
  assert.deepEqual(removed, ["photo-one"]);
});

test("successful photo upload publishes only after all assets are attached", async () => {
  let h;
  h = createHarness({ images: {
    ...images,
    validateReviewPhotos: async () => [{ buffer: Buffer.from("image") }],
    uploadReviewPhoto: async () => {
      assert.equal([...h.records.values()][0].status, "uploading");
      return "photo-one";
    },
  } });
  const form = new FormData();
  for (const [key, value] of Object.entries(review)) form.set(key, String(value));
  form.append("photos", new File(["a"], "a.png", { type: "image/png" }));
  assert.equal((await h.route.POST(new NextRequest("http://localhost/api/reviews", { method: "POST", body: form }))).status, 201);
  const row = [...h.records.values()][0];
  assert.equal(row.status, "approved");
  assert.deepEqual(row.photoIds, ["photo-one"]);
});

test("a lost publication response does not delete assets of an already-published review", async () => {
  const removed = [];
  const h = createHarness({ updateThrowsAfterCommit: true, images: {
    ...images,
    validateReviewPhotos: async () => [{ buffer: Buffer.from("image") }],
    uploadReviewPhoto: async () => "photo-one",
    removeReviewPhoto: async (id) => removed.push(id),
  } });
  const form = new FormData();
  for (const [key, value] of Object.entries(review)) form.set(key, String(value));
  form.append("photos", new File(["a"], "a.png", { type: "image/png" }));
  assert.equal((await h.route.POST(new NextRequest("http://localhost/api/reviews", { method: "POST", body: form }))).status, 201);
  assert.equal([...h.records.values()][0].status, "approved");
  assert.deepEqual(removed, []);
});

test("review lookup filters approved records by product and rating", async () => {
  const h = createHarness();
  await h.submit(review);
  await h.submit({ ...review, contact: "other@example.test", rating: 3 });
  await h.submit({ ...review, productId: "black" });
  h.records.set("legacy", { ...review, _id: "legacy", status: "pending", createdAt: new Date(), photoIds: [] });
  const data = await (await h.route.GET(new NextRequest("http://localhost/api/reviews?productId=coffee&rating=5"))).json();
  assert.equal(data.reviews.length, 1);
  assert.equal(data.count, 2);
  assert.equal(data.average, 4);
  assert.equal((await h.route.GET(new NextRequest("http://localhost/api/reviews?page=0"))).status, 400);
});

test("all-product lookup excludes deleted and unapproved reviews from results and counts", async () => {
  const h = createHarness();
  await h.submit(review);
  await h.submit({ ...review, productId: "black", rating: 3 });
  h.records.set("pending", { ...review, _id: "pending", status: "pending", createdAt: new Date(), photoIds: [] });
  h.records.set("deleted", { ...review, _id: "deleted", status: "deleted", createdAt: new Date(), photoIds: [] });
  let data = await (await h.route.GET(new NextRequest("http://localhost/api/reviews"))).json();
  assert.deepEqual(data.reviews.map((item) => item.productId), ["coffee", "black"]);
  assert.equal(data.count, 2);
  assert.equal(data.average, 4);
  [...h.records.values()].find((item) => item.productId === "black").status = "deleted";
  data = await (await h.route.GET(new NextRequest("http://localhost/api/reviews"))).json();
  assert.deepEqual(data.reviews.map((item) => item.productId), ["coffee"]);
  assert.equal(data.count, 1);
  assert.equal(data.average, 5);
});

test("all-product lookup paginates beyond 100 published reviews", async () => {
  const h = createHarness();
  for (let index = 0; index < 101; index++) {
    h.records.set(String(index), { ...review, _id: String(index), status: "approved", createdAt: new Date(), photoIds: [] });
  }
  const first = await (await h.route.GET(new NextRequest("http://localhost/api/reviews"))).json();
  const second = await (await h.route.GET(new NextRequest("http://localhost/api/reviews?page=2"))).json();
  assert.equal(first.reviews.length, 100);
  assert.equal(first.hasMore, true);
  assert.equal(second.reviews.length, 1);
  assert.equal(second.hasMore, false);
  assert.equal(second.count, 101);
});

test("admin APIs require authorization and same origin and pass actions to audited mutation", async () => {
  let authorized = false;
  const actions = [];
  const mockAdmin = { session: { adminId: "admin-1" } };
  const mocks = {
    "@/lib/require-admin": { requireAdmin: async () => authorized ? mockAdmin : null },
    "@/lib/mongodb": { connectDatabase: async () => {} },
    "@/lib/review-admin": { changeReview: async (...args) => { actions.push(args); return {}; } },
    "@/lib/review-images": images,
    "@/lib/review-notifications": { sendReviewNotification: async () => ({ sent: true, message: "sent" }) },
    "@/models/Review": { __esModule: true, default: {} },
  };
  const route = load("../app/api/admin/reviews/route.ts", mocks);
  const deleteRoute = load("../app/api/reviews/[id]/route.ts", mocks);
  const id = "507f1f77bcf86cd799439011";
  const patch = (origin, action = "edit") => new Request("http://localhost/api/admin/reviews", {
    method: "PATCH", headers: { "content-type": "application/json", origin }, body: JSON.stringify({ id, action, comment: "Updated text" }),
  });
  assert.equal((await route.GET(new Request("http://localhost/api/admin/reviews"))).status, 401);
  assert.equal((await route.PATCH(patch("http://localhost"))).status, 401);
  authorized = true;
  assert.equal((await route.PATCH(patch("https://elsewhere.test"))).status, 403);
  assert.equal((await route.PATCH(patch("http://localhost"))).status, 200);
  assert.deepEqual(actions[0], [id, "edit", "admin-1", "Updated text"]);
  const request = new NextRequest(`http://localhost/api/reviews/${id}`, { method: "DELETE", headers: { origin: "http://localhost" } });
  assert.equal((await deleteRoute.DELETE(request, { params: Promise.resolve({ id }) })).status, 200);
  assert.deepEqual(actions[1], [id, "delete", "admin-1"]);
  assert.equal((await route.PATCH(patch("http://localhost", "restore"))).status, 200);
});

test("admin filters are validated and database query combines product, rating, date and status", async () => {
  let filter;
  const route = load("../app/api/admin/reviews/route.ts", {
    "@/lib/require-admin": { requireAdmin: async () => ({ session: { adminId: "admin" } }) },
    "@/lib/mongodb": { connectDatabase: async () => {} },
    "@/lib/review-admin": {}, "@/lib/review-images": images, "@/lib/review-notifications": {},
    "@/models/Review": { __esModule: true, default: {
      find(value) { filter = value; return { select() { return this; }, sort() { return this; }, skip() { return this; }, limit() { return this; }, lean: async () => [] }; },
      countDocuments: async () => 0, aggregate: async () => [],
    } },
  });
  const response = await route.GET(new Request("http://localhost/api/admin/reviews?search=a.b&productId=coffee&rating=5&status=deleted&from=2025-01-01&to=2025-01-02"));
  assert.equal(response.status, 200);
  assert.equal(filter.productId, "coffee");
  assert.equal(filter.rating, 5);
  assert.equal(filter.status, "deleted");
  assert.equal(filter.$or[0].customerName.$regex, "a\\.b");
  assert.equal(filter.createdAt.$lt.toISOString(), "2025-01-03T00:00:00.000Z");
  assert.equal((await route.GET(new Request("http://localhost/api/admin/reviews?rating=7"))).status, 400);
});

test("audited mutations atomically preserve previous text and status for restore", async () => {
  const updates = [];
  const helper = load("../lib/review-admin.ts", {
    "server-only": {},
    "@/models/Review": { __esModule: true, default: { collection: { findOneAndUpdate: async (...args) => { updates.push(args); return {}; } } } },
  });
  const id = "507f1f77bcf86cd799439011";
  await helper.changeReview(id, "edit", "admin", "$danger");
  await helper.changeReview(id, "delete", "admin");
  await helper.changeReview(id, "restore", "admin");
  assert.equal(updates[0][1][0].$set.comment.$literal, "$danger");
  assert.equal(updates[0][1][0].$set.audit.$concatArrays[1][0].previousText, "$comment");
  assert.equal(updates[1][1][0].$set.status, "deleted");
  assert.deepEqual(updates[1][1][0].$set.previousStatus, { $ifNull: ["$status", "legacy"] });
  assert.equal(updates[2][0].status, "deleted");
  assert.equal(updates[2][1][0].$set.previousStatus, "$$REMOVE");
});

test("notification failure preserves review and retry uses a stable idempotency key and snapshot", async () => {
  const id = "507f1f77bcf86cd799439011";
  const record = { ...review, productName: "Coffee", createdAt: new Date("2025-01-01"), photoIds: [], status: "approved", notificationStatus: "pending" };
  const sent = [];
  const oldUrl = process.env.NEXT_PUBLIC_SITE_URL;
  process.env.NEXT_PUBLIC_SITE_URL = "https://krinay.example";
  const helper = load("../lib/review-notifications.ts", {
    "server-only": {},
    "@/lib/review-images": images,
    "@/lib/resend": { resendConfig: { fromEmail: "test@example.test" }, resend: { emails: { send: async (payload, options) => {
      sent.push({ payload, options });
      return sent.length === 1 ? { error: { message: "offline" } } : { data: { id: "sent" }, error: null };
    } } } },
    "@/models/Review": { __esModule: true, default: {
      findOneAndUpdate: (_filter, update) => {
        Object.assign(record, update.$set);
        return { select() { return this; }, lean: async () => ({ ...record }) };
      },
      updateOne: async (_filter, update) => { Object.assign(record, update.$set); return { matchedCount: 1 }; },
    } },
  });
  try {
    assert.equal((await helper.sendReviewNotification(id)).sent, false);
    assert.equal(record.notificationStatus, "failed");
    record.comment = "Edited later";
    assert.equal((await helper.sendReviewNotification(id)).sent, true);
    assert.equal(record.notificationStatus, "sent");
    assert.equal(sent[0].payload.text, sent[1].payload.text);
    assert.match(sent[0].payload.text, new RegExp(`reviewId=${id}`));
    assert.equal(sent[0].options.idempotencyKey, sent[1].options.idempotencyKey);
  } finally {
    if (oldUrl === undefined) delete process.env.NEXT_PUBLIC_SITE_URL;
    else process.env.NEXT_PUBLIC_SITE_URL = oldUrl;
  }
});

test("review photos reject oversized, spoofed, unsupported, corrupt and excess files", async () => {
  const helpers = load("../lib/review-images.ts", { "server-only": {}, "@/lib/cloudinary": {} });
  const png = await sharp({ create: { width: 2, height: 2, channels: 3, background: "#ffffff" } }).png().toBuffer();
  const valid = new File([png], "test.png", { type: "image/png" });
  assert.equal((await helpers.validateReviewPhotos([valid])).length, 1);
  await assert.rejects(helpers.validateReviewPhotos([new File([png], "test.png", { type: "image/jpeg" })]), /does not match/);
  await assert.rejects(helpers.validateReviewPhotos([new File([png], "test.gif", { type: "image/gif" })]), /JPEG/);
  await assert.rejects(helpers.validateReviewPhotos([new File([Buffer.alloc(1024 * 1024 + 1)], "large.png", { type: "image/png" })]), /1 MB/);
  await assert.rejects(helpers.validateReviewPhotos([valid, valid, valid, valid]), /three/);
  await assert.rejects(helpers.validateReviewPhotos([new File([png.subarray(0, 8)], "broken.png", { type: "image/png" })]), /invalid|decoded/i);
});

test("review photos use authenticated Cloudinary storage and signed delivery", async () => {
  let uploadOptions;
  let deliveryOptions;
  const cloudinary = {
    uploader: { upload_stream(options, callback) { uploadOptions = options; return { end: () => callback(null, { public_id: "private-photo" }) }; } },
    url(id, options) { assert.equal(id, "private-photo"); deliveryOptions = options; return "https://example.test/signed"; },
  };
  const helpers = load("../lib/review-images.ts", { "server-only": {}, "@/lib/cloudinary": { getCloudinary: () => cloudinary } });
  assert.equal(await helpers.uploadReviewPhoto(Buffer.from("photo")), "private-photo");
  assert.equal(uploadOptions.type, "authenticated");
  assert.equal(helpers.reviewPhotoUrl("private-photo"), "https://example.test/signed");
  assert.equal(deliveryOptions.type, "authenticated");
  assert.equal(deliveryOptions.sign_url, true);
});
