import mongoose from "mongoose";
import { NextResponse } from "next/server";

import { cancelOrderAndRestoreInventory } from "@/lib/inventory";
import { requireAdmin } from "@/lib/require-admin";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function POST(
  _request: Request,
  context: { params: Promise<{ id: string }> },
) {
  try {
    const auth = await requireAdmin();

    if (!auth) {
      return NextResponse.json(
        { success: false, message: "Unauthorized." },
        { status: 401 },
      );
    }

    const { id } = await context.params;

    if (!mongoose.Types.ObjectId.isValid(id)) {
      return NextResponse.json(
        { success: false, message: "Invalid order ID." },
        { status: 400 },
      );
    }

    const result =
      await cancelOrderAndRestoreInventory(id);

    return NextResponse.json(
      {
        success: true,
        ...result,
      },
      { status: 200 },
    );
  } catch (error) {
    console.error("[ADMIN_ORDER_CANCEL_ERROR]", error);

    const message =
      error instanceof Error
        ? error.message
        : "Unable to cancel order.";

    return NextResponse.json(
      {
        success: false,
        message,
      },
      {
        status: message === "Order not found." ? 404 : 409,
      },
    );
  }
}
