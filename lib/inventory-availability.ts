export type InventorySizeStock = {
  size: string;
  stock: number;
};

export type InventoryRecord = {
  productId: string;
  color: string;
  topStock: InventorySizeStock[];
  bottomStock: InventorySizeStock[];
};

export type InventoryPart = "top" | "bottom";

export function getInventoryStock(
  inventory: InventoryRecord[],
  productId: string,
  color: string,
  part: InventoryPart,
  size: string,
) {
  const record =
    inventory.find(
      (item) =>
        item.productId === productId &&
        item.color.trim().toLowerCase() ===
          color.trim().toLowerCase(),
    );

  const variants =
    part === "top"
      ? record?.topStock
      : record?.bottomStock;

  return (
    variants?.find(
      (variant) => variant.size === size,
    )?.stock ?? 0
  );
}

export function hasProductInventoryStock(
  inventory: InventoryRecord[],
  productId: string,
  colors: string[],
) {
  const normalizedColors = new Set(
    colors.map((color) => color.trim().toLowerCase()),
  );

  return inventory.some(
    (record) =>
      record.productId === productId &&
      normalizedColors.has(record.color.trim().toLowerCase()) &&
      [...record.topStock, ...record.bottomStock].some(
        (variant) => variant.stock > 0,
      ),
  );
}
