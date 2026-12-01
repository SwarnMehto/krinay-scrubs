import type { Product } from "@/types/product";

function arrivalTimestamp(product: Product) {
  const timestamp = Date.parse(product.createdAt ?? "");
  return Number.isFinite(timestamp) ? timestamp : 0;
}

export function getHomeProductCollections(products: Product[]) {
  const availableProducts = products.filter(
    (product) => product.inStock && product.stock > 0,
  );
  const byArrivalDate = (first: Product, second: Product) =>
    arrivalTimestamp(second) - arrivalTimestamp(first);
  const newArrivals = availableProducts
    .filter((product) => product.isNewArrival)
    .sort(byArrivalDate);

  return { newArrivals };
}
