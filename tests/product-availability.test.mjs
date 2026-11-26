import test from "node:test";
import assert from "node:assert/strict";

import { getProductBySlug, products } from "../data/products.ts";
import {
  COMING_SOON_PURCHASE_MESSAGE,
  isProductComingSoon,
} from "../lib/product-availability.ts";

test("the selected coming-soon collections are unavailable in the trusted catalogue", () => {
  const selectedProducts = [
    ["101", "Classic V-Neck Scrub Collection", "v-neck-scrub-collection"],
    ["102", "Krinay Apex Scrub", "krinay-apex-scrub"],
    ["103", "Mandarin Collar Scrub Collection", "mandarin-collar-scrub-collection"],
    ["104", "Jogger Scrub Collection", "jogger-scrub-collection"],
    ["105", "Classic Scrub Collection", "classic-scrub-collection"],
  ];

  for (const [id, name, slug] of selectedProducts) {
    const product = products.find((item) => item.id === id);
    assert.ok(product, `product ${id} is present`);
    assert.equal(product.name, name);
    assert.equal(product.slug, slug);
    assert.equal(isProductComingSoon(product), true, product.slug);
    assert.equal(product.inStock, false, product.slug);
  }
});

test("active Athletic products remain purchasable", () => {
  const athletic = products.find(
    (product) => product.style === "athletic" && product.inStock,
  );

  assert.ok(athletic);
  assert.equal(athletic.inStock, true, athletic.slug);
  assert.ok(athletic.stock > 0, athletic.slug);
  assert.equal(isProductComingSoon(athletic), false, athletic.slug);
});

test("screenshot Classic V-Neck variants have Coming Soon catalog records", () => {
  const selectedVariants = [
    [
      "classic-v-neck-mens-fuchsia-berry",
      "mens-classic-v-neck-scrub-set-fuchsia-berry",
      "Men",
      "Fuchsia Berry",
      "S",
      "/images/products/scrubs/men/wine/01-full-front.jpg",
    ],
    [
      "classic-v-neck-mens-steel-grey",
      "mens-classic-v-neck-scrub-set-steel-grey",
      "Men",
      "Steel Grey",
      "S",
      "/images/products/scrubs/men/black/01-full-front.jpg",
    ],
    [
      "classic-v-neck-mens-lavender",
      "mens-classic-v-neck-scrub-set-lavender",
      "Men",
      "Lavender",
      "S",
      "/images/products/scrubs/men/airforce-blue/01-full-front.jpg",
    ],
    [
      "classic-v-neck-mens-navy-blue",
      "mens-classic-v-neck-scrub-set-navy-blue",
      "Men",
      "Navy Blue",
      "S",
      "/images/products/scrubs/men/royal-blue/01-full-front.jpg",
    ],
    [
      "classic-v-neck-mens-purple",
      "mens-classic-v-neck-scrub-set-purple",
      "Men",
      "Purple",
      "S",
      "/images/products/scrubs/men/olive/01-full-front.jpg",
    ],
    [
      "classic-v-neck-womens-fuchsia-berry",
      "womens-classic-v-neck-scrub-set-fuchsia-berry",
      "Women",
      "Fuchsia Berry",
      "XS",
      "/images/products/scrubs/women/wine/01-full-front.jpg",
    ],
    [
      "classic-v-neck-womens-steel-grey",
      "womens-classic-v-neck-scrub-set-steel-grey",
      "Women",
      "Steel Grey",
      "XS",
      "/images/products/scrubs/women/black/01-full-front.jpg",
    ],
    [
      "classic-v-neck-womens-lavender",
      "womens-classic-v-neck-scrub-set-lavender",
      "Women",
      "Lavender",
      "XS",
      "/images/products/scrubs/classic/women/purple/front.png",
    ],
  ];

  const seenImages = new Set();
  for (const [id, slug, gender, colour, firstSize, image] of selectedVariants) {
    const product = products.find((item) => item.id === id);
    assert.ok(product, `product ${id} is present`);
    assert.equal(product.slug, slug);
    assert.equal(product.gender, gender);
    assert.deepEqual(product.colors, [colour]);
    assert.equal(product.badge, "Coming Soon");
    assert.equal(product.inStock, false);
    assert.equal(isProductComingSoon(product), true);
    assert.equal(product.price, 999);
    assert.equal(product.originalPrice, 1599);
    assert.equal(product.sizes[0], firstSize);
    assert.equal(getProductBySlug(slug)?.id, id);
    assert.equal(product.image, image);
    assert.equal(product.images[0], image);
    assert.ok(
      image.includes(gender === "Men" ? "/scrubs/men/" : "/scrubs/women/") ||
        (gender === "Women" && image.includes("/classic/women/")),
      `${slug}: image does not match product gender`,
    );
    assert.ok(
      image.endsWith("/01-full-front.jpg") || image.endsWith("/front.png"),
      `${slug}: primary image is not a full-front model photo`,
    );
    assert.ok(!seenImages.has(image), `${slug}: image is reused`);
    seenImages.add(image);
  }
});

test("the unavailable message is explicit and consistent", () => {
  assert.equal(
    COMING_SOON_PURCHASE_MESSAGE,
    "This product is coming soon and is not currently available for purchase.",
  );
});
