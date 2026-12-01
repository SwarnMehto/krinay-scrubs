import type { Product } from "@/types/product";

type ScrubPriceProduct = Pick<
  Product,
  "productType" | "style" | "price" | "setPrice" | "slug"
>;

export function isClassicScrub(
  product: Pick<Product, "productType" | "style">,
) {
  return (
    product.productType === "scrub" &&
    (product.style === "v-neck" || product.style === "classic")
  );
}

/*
 * Classic scrubs carry one flat price per purchase type on the product
 * itself, independent of colour (unlike the Athletic colour table).
 */
export function getClassicScrubPartPrice(
  product: Pick<Product, "price" | "setPrice" | "topPrice" | "bottomPrice">,
  purchaseType: "set" | "top" | "bottom" | string | undefined,
) {
  if (purchaseType === "top") return product.topPrice ?? product.price;
  if (purchaseType === "bottom") return product.bottomPrice ?? product.price;
  return product.setPrice ?? product.price;
}

export function getScrubSetBasePrice(
  product: ScrubPriceProduct,
  color?: string,
) {
  const isRoyalBlue = color
    ? color.trim().toLowerCase() === "royal blue"
    : product.slug.toLowerCase().includes("royal-blue");

  if (
    product.productType === "scrub" &&
    product.style === "athletic" &&
    isRoyalBlue
  ) {
    return 1599;
  }

  return product.setPrice ?? product.price;
}
