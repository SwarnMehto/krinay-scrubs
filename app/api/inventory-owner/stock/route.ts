import { NextResponse } from "next/server";
import { isSameOrigin, requireInventoryOwner } from "@/lib/inventory-owner-auth";
import { InventoryConflict, saveInventoryChanges, validateStockChanges } from "@/lib/inventory-owner-stock";
import InventoryChange from "@/models/InventoryChange";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET() {
  try {
    if (!(await requireInventoryOwner())) return NextResponse.json({ message: "Unauthorized." }, { status: 401 });
    const changes = await InventoryChange.find({}).sort({ createdAt: -1, _id: -1 }).limit(100).lean();
    return NextResponse.json({ changes }, { headers: { "Cache-Control": "no-store" } });
  } catch {
    console.error("[INVENTORY_HISTORY] Unable to load history.");
    return NextResponse.json({ message: "Unable to load history." }, { status: 500 });
  }
}

export async function PATCH(request: Request) {
  if (!isSameOrigin(request)) return NextResponse.json({ message: "Invalid origin." }, { status: 403 });
  try {
    const owner = await requireInventoryOwner();
    if (!owner) return NextResponse.json({ message: "Unauthorized." }, { status: 401 });
    const body: unknown = await request.json();
    const changes = body && typeof body === "object" && "changes" in body
      ? validateStockChanges(body.changes) : null;
    if (!changes) return NextResponse.json({ message: "Invalid stock changes." }, { status: 400 });
    await saveInventoryChanges(changes, owner.email);
    return NextResponse.json({ message: "Inventory saved." });
  } catch (error) {
    if (error instanceof InventoryConflict) return NextResponse.json({ message: error.message }, { status: 409 });
    console.error("[INVENTORY_SAVE] Unable to save inventory.");
    return NextResponse.json({ message: "Unable to confirm the save. Refresh inventory before trying again." }, { status: 500 });
  }
}
