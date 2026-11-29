import type { ProductStyle, ProductType } from "@/types/product";

export type ScrubStyleFilter =
  | ""
  | "v-neck-athletic"
  | "v-neck-classic"
  | "mandarin-classic";

type ScrubStyleProduct = Pick<
  { productType: ProductType; style: ProductStyle; slug: string },
  "productType" | "style" | "slug"
>;

export function matchesScrubStyleFilter(
  product: ScrubStyleProduct,
  filter: ScrubStyleFilter,
) {
  if (!filter) {
    return true;
  }

  if (product.productType !== "scrub") {
    return false;
  }

  switch (filter) {
    case "v-neck-athletic":
      return product.style === "athletic";
    case "v-neck-classic":
      return product.style === "v-neck";
    case "mandarin-classic":
      return (
        product.style === "classic" &&
        product.slug.toLowerCase().includes("mandarin")
      );
  }
}
