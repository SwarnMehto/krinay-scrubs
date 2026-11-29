import type { Product } from "@/types/product";

type ScrubPriceProduct = Pick<
  Product,
  "productType" | "style" | "price" | "setPrice" | "slug"
>;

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
