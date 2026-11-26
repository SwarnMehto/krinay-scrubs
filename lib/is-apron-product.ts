export function isApronProduct(productName: string) {
  const name = productName
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, " ")
    .trim();

  return (
    name.includes("apron") ||
    name.includes("lab coat") ||
    name.includes("labcoat") ||
    name.includes("doctor coat") ||
    name.includes("doctor s coat")
  );
}

export function assertValidApronEmbroidery(
  productName: string,
  mode: string,
  addBottomName: boolean,
) {
  if (
    isApronProduct(productName) &&
    (mode !== "top" || addBottomName)
  ) {
    throw new Error("Aprons support top embroidery only.");
  }
}
