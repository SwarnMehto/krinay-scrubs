import type { Product } from "@/types/product";

export const COMING_SOON_PURCHASE_MESSAGE =
  "This product is coming soon and is not currently available for purchase.";

export function isProductComingSoon(
  product: Pick<Product, "badge" | "tags"> | null | undefined,
) {
  if (!product) {
    return false;
  }

  return (
    product.badge?.trim().toLowerCase() === "coming soon" ||
    product.tags?.some(
      (tag) => tag.trim().toLowerCase() === "coming soon",
    ) === true
  );
}
