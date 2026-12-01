import type { Metadata } from "next";
import InventoryDashboard from "./inventory-dashboard";

export const metadata: Metadata = {
  title: "Inventory",
  description: "Live Krinay Scrubs inventory by product, colour and size.",
};

export default function InventoryPage() {
  return <InventoryDashboard />;
}
