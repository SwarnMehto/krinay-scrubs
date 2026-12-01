import { NextResponse } from "next/server";
import mongoose from "mongoose";

import { connectDatabase } from "@/lib/mongodb";
import { requireAdmin } from "@/lib/require-admin";
import Inventory from "@/models/Inventory";
import InventoryChange from "@/models/InventoryChange";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/*
 * =========================================================
 * CLEAN STOCK VALUE
 * =========================================================
 */
function cleanStock(value: unknown) {
  const number = Number(value);

  if (
    !Number.isSafeInteger(number) ||
    number < 0
  ) {
    return null;
  }

  return number;
}

/*
 * =========================================================
 * GET ADMIN INVENTORY
 * =========================================================
 */
export async function GET() {
  try {
    /*
     * -----------------------------------------------------
     * ADMIN AUTHENTICATION
     * -----------------------------------------------------
     */
    const auth = await requireAdmin();

    if (!auth) {
      return NextResponse.json(
        {
          success: false,
          message: "Unauthorized.",
        },
        {
          status: 401,
        },
      );
    }

    /*
     * -----------------------------------------------------
     * DATABASE
     * -----------------------------------------------------
     */
    await connectDatabase();

    const inventory =
      await Inventory.find({})
        .sort({
          gender: 1,
          color: 1,
        })
        .lean();

    return NextResponse.json(
      {
        success: true,
        inventory,
      },
      {
        status: 200,
      },
    );
  } catch (error) {
    console.error(
      "[ADMIN_INVENTORY_GET_ERROR]",
      error,
    );

    return NextResponse.json(
      {
        success: false,
        message:
          "Unable to load inventory.",
      },
      {
        status: 500,
      },
    );
  }
}

/*
 * =========================================================
 * UPDATE ADMIN INVENTORY
 * =========================================================
 */
export async function PATCH(
  request: Request,
) {
  try {
    if (request.headers.get("origin") !== new URL(request.url).origin) {
      return NextResponse.json({ success: false, message: "Invalid origin." }, { status: 403 });
    }
    /*
     * -----------------------------------------------------
     * ADMIN AUTHENTICATION
     * -----------------------------------------------------
     */
    const auth = await requireAdmin();

    if (!auth) {
      return NextResponse.json(
        {
          success: false,
          message: "Unauthorized.",
        },
        {
          status: 401,
        },
      );
    }

    /*
     * -----------------------------------------------------
     * REQUEST BODY
     * -----------------------------------------------------
     */
    const body = await request.json();

    const productId = String(
      body.productId ?? "",
    ).trim();

    const color = String(
      body.color ?? "",
    ).trim();

    const part =
      body.part === "top" ||
      body.part === "bottom"
        ? body.part
        : "";

    const size = String(
      body.size ?? "",
    ).trim();

    const stock = cleanStock(
      body.stock,
    );
    const previousStock = typeof body.previousStock === "number"
      ? cleanStock(body.previousStock)
      : null;

    /*
     * -----------------------------------------------------
     * VALIDATION
     * -----------------------------------------------------
     */
    if (
      !productId ||
      !color ||
      !part ||
      !size ||
      stock === null ||
      previousStock === null
    ) {
      return NextResponse.json(
        {
          success: false,
          message:
            "Invalid inventory update.",
        },
        {
          status: 400,
        },
      );
    }

    /*
     * -----------------------------------------------------
     * DATABASE
     * -----------------------------------------------------
     */
    await connectDatabase();

    const field =
      part === "top"
        ? "topStock"
        : "bottomStock";

    await InventoryChange.init();
    const session = await mongoose.startSession();
    let updated = false;
    try {
      await session.withTransaction(async () => {
        updated = false;
        const inventory = await Inventory.findOneAndUpdate(
          { productId, color, [field]: { $elemMatch: { size, stock: previousStock } } },
          { $set: { [`${field}.$.stock`]: stock } },
          { session, new: true },
        );
        if (!inventory) return;
        await InventoryChange.create([{
          productId, productName: inventory.productName, color, part, size,
          previousStock, newStock: stock, actor: auth.session.email,
        }], { session });
        updated = true;
      });
    } finally {
      await session.endSession();
    }
    if (!updated) {
      return NextResponse.json({ success: false, message: "Stock changed. Reload and try again." }, { status: 409 });
    }

    console.log(
      "[ADMIN_INVENTORY_UPDATED]",
      {
        admin:
          auth.session.email,

        productId,
        color,
        part,
        size,
        stock,
      },
    );

    /*
     * -----------------------------------------------------
     * SUCCESS
     * -----------------------------------------------------
     */
    return NextResponse.json(
      {
        success: true,

        message:
          "Inventory updated successfully.",

      },
      {
        status: 200,
      },
    );
  } catch (error) {
    console.error(
      "[ADMIN_INVENTORY_PATCH_ERROR]",
      error,
    );

    return NextResponse.json(
      {
        success: false,

        message:
          "Unable to update inventory.",
      },
      {
        status: 500,
      },
    );
  }
}