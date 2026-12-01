"use client";

import {
  createContext,
  useContext,
  useEffect,
  useState,
  type ReactNode,
} from "react";

import type { InventoryRecord } from "@/lib/inventory-availability";

type InventoryState = {
  status: "loading" | "ready" | "error";
  inventory: InventoryRecord[];
};

function isInventorySizeStock(
  value: unknown,
): value is InventoryRecord["topStock"][number] {
  if (!value || typeof value !== "object") {
    return false;
  }

  const variant = value as Record<string, unknown>;

  return (
    typeof variant.size === "string" &&
    typeof variant.stock === "number" &&
    Number.isInteger(variant.stock) &&
    variant.stock >= 0
  );
}

function isInventoryRecord(
  value: unknown,
): value is InventoryRecord {
  if (!value || typeof value !== "object") {
    return false;
  }

  const record = value as Record<string, unknown>;

  return (
    typeof record.productId === "string" &&
    typeof record.color === "string" &&
    Array.isArray(record.topStock) &&
    record.topStock.every(isInventorySizeStock) &&
    Array.isArray(record.bottomStock) &&
    record.bottomStock.every(isInventorySizeStock)
  );
}

const INVENTORY_FETCH_RETRIES = 2;

const InventoryContext =
  createContext<InventoryState>({
    status: "loading",
    inventory: [],
  });

export default function InventoryProvider({
  children,
}: {
  children: ReactNode;
}) {
  const [state, setState] =
    useState<InventoryState>({
      status: "loading",
      inventory: [],
    });

  useEffect(() => {
    let active = true;
    let timer: ReturnType<typeof setTimeout> | undefined;

    const load = (attempt: number) => {
      fetch("/api/inventory", {
        cache: "no-store",
      })
        .then(async (response) => {
          if (!response.ok) {
            throw new Error(
              `Inventory request failed (${response.status}).`,
            );
          }

          const payload: unknown = await response.json();

          if (
            !payload ||
            typeof payload !== "object" ||
            !("success" in payload) ||
            payload.success !== true ||
            !("inventory" in payload) ||
            !Array.isArray(payload.inventory) ||
            !payload.inventory.every(isInventoryRecord)
          ) {
            throw new Error("Inventory response was invalid.");
          }

          return payload.inventory;
        })
        .then((inventory) => {
          if (active) {
            setState({
              status: "ready",
              inventory,
            });
          }
        })
        .catch((error: unknown) => {
          console.error("[INVENTORY_CLIENT_FETCH_ERROR]", error);
          if (!active) {
            return;
          }

          // A transient database/network failure must not leave every size out of stock.
          if (attempt < INVENTORY_FETCH_RETRIES) {
            timer = setTimeout(
              () => load(attempt + 1),
              1500 * (attempt + 1),
            );
            return;
          }

          setState({
            status: "error",
            inventory: [],
          });
        });
    };

    load(0);

    return () => {
      active = false;
      if (timer) {
        clearTimeout(timer);
      }
    };
  }, []);

  return (
    <InventoryContext.Provider value={state}>
      {children}
    </InventoryContext.Provider>
  );
}

export function useInventory() {
  return useContext(InventoryContext);
}
