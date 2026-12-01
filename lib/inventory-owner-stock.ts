import "server-only";

import mongoose from "mongoose";
import { products } from "@/data/products";
import Inventory from "@/models/Inventory";
import InventoryChange from "@/models/InventoryChange";

export type StockChange = {
  productId: string;
  color: string;
  part: "top" | "bottom";
  size: string;
  previousStock: number | null;
  stock: number;
};

export class InventoryConflict extends Error {}

export function validateStockChanges(value: unknown): StockChange[] | null {
  if (!Array.isArray(value) || value.length < 1 || value.length > 500) return null;
  const keys = new Set<string>();
  const changes: StockChange[] = [];
  for (const raw of value) {
    if (!raw || typeof raw !== "object") return null;
    const change = raw as Record<string, unknown>;
    if (typeof change.productId !== "string" || typeof change.color !== "string" ||
        typeof change.size !== "string" || (change.part !== "top" && change.part !== "bottom") ||
        typeof change.stock !== "number" || !Number.isSafeInteger(change.stock) || change.stock < 0 ||
        !(change.previousStock === null || (typeof change.previousStock === "number" &&
          Number.isSafeInteger(change.previousStock) && change.previousStock >= 0))) return null;
    const product = products.find((item) => item.id === change.productId);
    if (!product || !product.inStock || product.colors[0] !== change.color ||
        (product.productType === "lab-coat" && change.part !== "top")) return null;
    const sizes = product.productType === "lab-coat" ? product.sizes :
      change.part === "top" ? (product.topSizes?.length ? product.topSizes : product.sizes) :
        (product.bottomSizes?.length ? product.bottomSizes : product.sizes);
    if (!sizes.includes(change.size)) return null;
    const key = JSON.stringify([change.productId, change.color, change.part, change.size]);
    if (keys.has(key)) return null;
    keys.add(key);
    changes.push({
      productId: change.productId, color: change.color, part: change.part, size: change.size,
      previousStock: change.previousStock, stock: change.stock,
    });
  }
  return changes;
}

export async function saveInventoryChanges(changes: StockChange[], actor: string) {
  await Inventory.init();
  await InventoryChange.init();
  const session = await mongoose.startSession();
  try {
    await session.withTransaction(async () => {
      for (const change of changes) {
        const product = products.find((item) => item.id === change.productId);
        if (!product) throw new Error("Product no longer exists.");
        const field = change.part === "top" ? "topStock" : "bottomStock";
        const key = { productId: change.productId, color: change.color };
        let record = await Inventory.findOne(key).session(session);
        if (!record) {
          if (change.previousStock !== null) throw new InventoryConflict("Stock changed. Refresh and try again.");
          [record] = await Inventory.create([{
            ...key, productName: product.name, gender: product.gender, topStock: [], bottomStock: [],
          }], { session });
        }
        const condition = change.previousStock === null
          ? { [field]: { $not: { $elemMatch: { size: change.size } } } }
          : { [field]: { $elemMatch: { size: change.size, stock: change.previousStock } } };
        const update = change.previousStock === null
          ? { $push: { [field]: { size: change.size, stock: change.stock } } }
          : { $set: { [`${field}.$.stock`]: change.stock } };
        const result = await Inventory.updateOne({ _id: record._id, ...condition }, update, { session });
        if (result.matchedCount !== 1) throw new InventoryConflict("Stock changed. Refresh and try again.");
        await InventoryChange.create([{
          productId: change.productId, productName: product.name, color: change.color,
          part: change.part, size: change.size, previousStock: change.previousStock,
          newStock: change.stock, actor,
        }], { session });
      }
    });
  } catch (error) {
    if (error && typeof error === "object" && "code" in error && error.code === 11000) {
      throw new InventoryConflict("Stock changed. Refresh and try again.");
    }
    throw error;
  } finally {
    await session.endSession();
  }
}
