import test from "node:test";
import assert from "node:assert/strict";

import { getAvailableClassicVNeckProductImage, getProductBySlug, getScrubCollection, products } from "../data/products.ts";
import {
  COMING_SOON_PURCHASE_MESSAGE,
  isProductComingSoon,
} from "../lib/product-availability.ts";
import { matchesScrubStyleFilter } from "../lib/scrub-style-filter.ts";

test("shop scrub styles group Athletic and Classic V-Neck and Classic Mandarin products", () => {
  const vNeckAthletic = products.filter((product) =>
    matchesScrubStyleFilter(product, "v-neck-athletic"),
  );
  const vNeckClassic = products.filter((product) =>
    matchesScrubStyleFilter(product, "v-neck-classic"),
  );
  const mandarinClassic = products.filter((product) =>
    matchesScrubStyleFilter(product, "mandarin-classic"),
  );

  assert.ok(vNeckAthletic.length > 0);
  assert.ok(
    vNeckAthletic.every(
      (product) =>
        product.productType === "scrub" && product.style === "athletic",
    ),
  );
  assert.ok(vNeckClassic.length > 0);
  assert.ok(
    vNeckClassic.every(
      (product) =>
        product.productType === "scrub" && product.style === "v-neck",
    ),
  );
  assert.deepEqual(
    mandarinClassic.map((product) => product.slug),
    ["mandarin-collar-scrub-collection"],
  );
});

test("shop scrub collections classify existing variants without changing availability", () => {
  const classic = products.filter((product) => getScrubCollection(product) === "classic");
  const athletic = products.filter((product) => getScrubCollection(product) === "athletic");
  const nonScrubs = products.filter((product) => getScrubCollection(product) === null);

  assert.equal(classic.length, 12);
  assert.equal(athletic.length, 15);
  assert.equal(nonScrubs.length, 2);
  assert.ok(classic.every((product) => product.id.startsWith("classic-v-neck-")));
  assert.ok(athletic.every((product) => product.productType === "scrub"));
  assert.ok(nonScrubs.every((product) => product.productType === "lab-coat"));
  assert.deepEqual(
    classic.filter((product) => product.colors.includes("Black")).map((product) => product.id),
    ["classic-v-neck-womens-black"],
  );
  assert.ok(classic.some((product) => product.gender === "Men" && !product.inStock));
  assert.ok(classic.some((product) => product.gender === "Women" && product.inStock));
});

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

test("Coffee uses its own gallery while variants lacking photos remain unavailable", () => {
  const coffee = getProductBySlug("womens-classic-v-neck-scrub-set-coffee");
  assert.ok(coffee?.inStock);
  assert.equal(coffee.images.length, 7);
  assert.ok(coffee.images.every((image) => image.includes("/classic/women/cofee/")));
  assert.equal(getAvailableClassicVNeckProductImage("Women", "Coffee")?.product.id, coffee.id);
  assert.equal(getAvailableClassicVNeckProductImage("Women", "Lavender"), null);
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

  for (const [id, slug, gender, colour, firstSize] of selectedVariants) {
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
    assert.equal(product.image, "/images/products/scrubs/classic/image-unavailable.svg");
    assert.equal(product.images[0], product.image);
  }
});

test("the unavailable message is explicit and consistent", () => {
  assert.equal(
    COMING_SOON_PURCHASE_MESSAGE,
    "This product is coming soon and is not currently available for purchase.",
  );
});
