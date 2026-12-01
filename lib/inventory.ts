import "server-only";

import mongoose from "mongoose";

import Inventory from "@/models/Inventory";
import Order from "@/models/Order";

const PREPAID_RESERVATION_TTL_MS =
  30 * 60 * 1000;

type InventoryPart =
  | "top"
  | "bottom";

type RequiredStock = {
  productId: string;
  color: string;
  part: InventoryPart;
  size: string;
  quantity: number;
};

function buildRequiredStock(
  order: InstanceType<typeof Order>,
): RequiredStock[] {
  const required =
    new Map<
      string,
      RequiredStock
    >();

  function add(
    input: RequiredStock,
  ) {
    if (
      !input.productId ||
      !input.color ||
      !input.size ||
      input.quantity <= 0
    ) {
      return;
    }

    const key = [
      input.productId,
      input.color,
      input.part,
      input.size,
    ].join("::");

    const existing =
      required.get(key);

    if (existing) {
      existing.quantity +=
        input.quantity;

      return;
    }

    required.set(
      key,
      {
        ...input,
      },
    );
  }

  for (const item of order.items) {
    const quantity =
      Number(item.quantity);

    if (
      !Number.isInteger(
        quantity,
      ) ||
      quantity <= 0
    ) {
      continue;
    }

    if (item.inventoryTrackedPart === "top") {
      add({
        productId: item.productId,
        color: item.color,
        part: "top",
        size: item.size,
        quantity,
      });
    }

    if (
      item.purchaseType ===
        "set" ||
      item.purchaseType ===
        "top"
    ) {
      add({
        productId:
          item.productId,

        color:
          item.color,

        part: "top",

        size:
          item.topSize,

        quantity,
      });
    }

    if (
      item.purchaseType ===
        "set" ||
      item.purchaseType ===
        "bottom"
    ) {
      add({
        productId:
          item.productId,

        color:
          item.color,

        part: "bottom",

        size:
          item.bottomSize,

        quantity,
      });
    }
  }

  return Array.from(
    required.values(),
  );
}

function getStockField(
  part: InventoryPart,
) {
  return part === "top"
    ? "topStock"
    : "bottomStock";
}

async function changeVariantStock(
  requirement: RequiredStock,
  quantity: number,
  session: mongoose.ClientSession,
) {
  const field =
    getStockField(requirement.part);

  const result =
    await Inventory.updateOne(
      {
        productId: requirement.productId,
        color: requirement.color,
        [field]: {
          $elemMatch: {
            size: requirement.size,
            ...(quantity < 0
              ? { stock: { $gte: -quantity } }
              : {}),
          },
        },
      },
      {
        $inc: {
          [`${field}.$.stock`]: quantity,
        },
      },
      { session },
    );

  if (!result.matchedCount) {
    if (quantity < 0) {
      throw new Error(
        `${requirement.color} ${requirement.part} size ${requirement.size} does not have enough stock.`,
      );
    }

    throw new Error(
      `Inventory variant ${requirement.color} ${requirement.part} size ${requirement.size} no longer exists.`,
    );
  }
}

function isInventoryReserved(
  order: InstanceType<typeof Order>,
) {
  return (
    order.inventoryReservationStatus === "reserved" ||
    (order.inventoryDeducted &&
      !order.inventoryRestored)
  );
}

async function restoreRequirements(
  requirements: RequiredStock[],
  session: mongoose.ClientSession,
) {
  for (const requirement of requirements) {
    await changeVariantStock(
      requirement,
      requirement.quantity,
      session,
    );
  }
}

async function reserveRequirements(
  requirements: RequiredStock[],
  session: mongoose.ClientSession,
) {
  for (const requirement of requirements) {
    await changeVariantStock(
      requirement,
      -requirement.quantity,
      session,
    );
  }
}

async function reserveOrderWithinSession(
  order: InstanceType<typeof Order>,
  session: mongoose.ClientSession,
  options: {
    confirmPayment?: boolean;
    paymentId?: string;
    reservationExpiry?: Date | null;
  } = {},
) {
  const freshOrder =
    await Order.findById(order._id).session(session);

  if (!freshOrder) {
    throw new Error("Order no longer exists.");
  }

  if (freshOrder.orderStatus === "cancelled") {
    throw new Error("Cancelled orders cannot reserve inventory.");
  }

  if (
    freshOrder.inventoryReservationStatus === "released" &&
    !options.confirmPayment &&
    freshOrder.paymentStatus !== "paid"
  ) {
    throw new Error("The inventory reservation has expired.");
  }

  const alreadyReserved =
    isInventoryReserved(freshOrder);

  if (!alreadyReserved) {
    const requirements =
      buildRequiredStock(freshOrder);

    if (requirements.length > 0) {
      await reserveRequirements(requirements, session);
      freshOrder.inventoryReservationStatus = "reserved";
    } else {
      freshOrder.inventoryReservationStatus = "not_required";
    }

    freshOrder.inventoryDeducted = true;
    freshOrder.inventoryDeductedAt = new Date();
    freshOrder.inventoryRestored = false;
    freshOrder.inventoryRestoredAt = null;
  }

  if (options.confirmPayment) {
    freshOrder.paymentStatus = "paid";
    freshOrder.orderStatus = "confirmed";
    freshOrder.shipmentApprovalStatus = "pending";
    freshOrder.inventoryReservationExpiresAt = null;
    if (options.paymentId) {
      freshOrder.razorpayPaymentId = options.paymentId;
    }
  } else if (
    options.reservationExpiry !== undefined &&
    (!alreadyReserved ||
      !freshOrder.inventoryReservationExpiresAt)
  ) {
    freshOrder.inventoryReservationExpiresAt =
      options.reservationExpiry;
  }

  await freshOrder.save({ session });

  return {
    order: freshOrder,
    alreadyReserved,
  };
}

export async function createOrderWithInventoryReservation(
  orderData: Record<string, unknown>,
) {
  const session =
    await mongoose.startSession();
  const resultHolder: {
    order?: InstanceType<typeof Order>;
  } = {};

  try {
    await session.withTransaction(async () => {
      const order =
        new Order(orderData);

      await order.save({ session });

      const reservationExpiry =
        order.paymentMethod === "prepaid"
          ? new Date(
              Date.now() +
                PREPAID_RESERVATION_TTL_MS,
            )
          : null;

      const result =
        await reserveOrderWithinSession(
          order,
          session,
          { reservationExpiry },
        );

      resultHolder.order = result.order;
    });
  } finally {
    await session.endSession();
  }

  const createdOrder =
    resultHolder.order;

  if (!createdOrder) {
    throw new Error("Order transaction completed without creating an order.");
  }

  return createdOrder;
}

export async function deductInventoryForOrder(
  order: InstanceType<typeof Order>,
) {
  const session =
    await mongoose.startSession();
  let result:
    | {
        order: InstanceType<typeof Order>;
        alreadyReserved: boolean;
      }
    | undefined;

  try {
    await session.withTransaction(async () => {
      result =
        await reserveOrderWithinSession(
          order,
          session,
        );
    });
  } finally {
    await session.endSession();
  }

  if (!result) {
    throw new Error("Inventory reservation transaction did not complete.");
  }

  return {
    deducted: !result.alreadyReserved,
    alreadyDeducted: result.alreadyReserved,
  };
}

export async function reservePrepaidOrderForPayment(
  order: InstanceType<typeof Order>,
) {
  const session =
    await mongoose.startSession();
  let result:
    | {
        order: InstanceType<typeof Order>;
        alreadyReserved: boolean;
      }
    | undefined;

  try {
    await session.withTransaction(async () => {
      result =
        await reserveOrderWithinSession(
          order,
          session,
          {
            reservationExpiry: new Date(
              Date.now() +
                PREPAID_RESERVATION_TTL_MS,
            ),
          },
        );
    });
  } finally {
    await session.endSession();
  }

  if (!result) {
    throw new Error("Prepaid inventory reservation transaction did not complete.");
  }

  return result.order;
}

export async function confirmPaidOrderAndReserveInventory(
  order: InstanceType<typeof Order>,
  paymentId: string,
) {
  const session =
    await mongoose.startSession();
  let result:
    | {
        order: InstanceType<typeof Order>;
        alreadyReserved: boolean;
      }
    | undefined;

  try {
    await session.withTransaction(async () => {
      result =
        await reserveOrderWithinSession(
          order,
          session,
          {
            confirmPayment: true,
            paymentId,
          },
        );
    });
  } finally {
    await session.endSession();
  }

  if (!result) {
    throw new Error("Payment inventory transaction did not complete.");
  }

  return result.order;
}

async function releaseReservation(
  orderId: InstanceType<typeof Order>["_id"],
  session: mongoose.ClientSession,
  options: { expiredOnly?: boolean } = {},
) {
  const order =
    await Order.findById(orderId).session(session);

  if (!order || !isInventoryReserved(order)) {
    return false;
  }

  if (
    options.expiredOnly &&
    (order.paymentStatus !== "pending" ||
      !order.inventoryReservationExpiresAt ||
      order.inventoryReservationExpiresAt > new Date())
  ) {
    return false;
  }

  await restoreRequirements(
    buildRequiredStock(order),
    session,
  );

  order.inventoryDeducted = false;
  order.inventoryRestored = true;
  order.inventoryRestoredAt = new Date();
  order.inventoryReservationStatus = "released";
  order.inventoryReservationExpiresAt = null;
  await order.save({ session });

  return true;
}

export async function releaseExpiredPrepaidReservations() {
  const now = new Date();
  const expiredOrders =
    await Order.find({
      paymentMethod: "prepaid",
      paymentStatus: "pending",
      inventoryReservationStatus: "reserved",
      inventoryReservationExpiresAt: { $lte: now },
    })
      .select("_id")
      .lean();

  let released = 0;

  for (const expiredOrder of expiredOrders) {
    const session =
      await mongoose.startSession();

    try {
      await session.withTransaction(async () => {
        if (
          await releaseReservation(
            expiredOrder._id,
            session,
            { expiredOnly: true },
          )
        ) {
          released += 1;
        }
      });
    } finally {
      await session.endSession();
    }
  }

  return released;
}

export async function cancelOrderAndRestoreInventory(
  orderId: string,
) {
  const session =
    await mongoose.startSession();
  let cancelled = false;
  let alreadyCancelled = false;

  try {
    await session.withTransaction(async () => {
      const order =
        await Order.findById(orderId).session(session);

      if (!order) {
        throw new Error("Order not found.");
      }

      if (order.orderStatus === "cancelled") {
        alreadyCancelled = true;
        return;
      }

      if (
        ["shipped", "out_for_delivery", "delivered", "returned"].includes(
          order.orderStatus,
        )
      ) {
        throw new Error("This order can no longer be cancelled.");
      }

      if (
        order.delhiveryShipmentRef ||
        order.delhiveryAwb ||
        order.awbCode ||
        order.shiprocketShipmentId ||
        (order.shiprocketSync?.status &&
          ["processing", "synced", "unknown"].includes(order.shiprocketSync.status)) ||
        (order.shippingBooking?.status &&
          order.shippingBooking.status !== "not_started") ||
        (order.shippingAwbOperation?.status &&
          order.shippingAwbOperation.status !== "not_started") ||
        (order.shippingPickupOperation?.status &&
          order.shippingPickupOperation.status !== "not_started") ||
        (order.delhiveryOperationLockUntil &&
          order.delhiveryOperationLockUntil > new Date())
      ) {
        throw new Error(
          "Orders with an active or created shipment cannot be cancelled here.",
        );
      }

      if (
        order.paymentStatus === "paid" ||
        (order.paymentMethod !== "cod" &&
          order.paymentStatus !== "refunded")
      ) {
        throw new Error(
          "Only unpaid COD orders or prepaid orders already refunded can be cancelled.",
        );
      }

      if (
        isInventoryReserved(order) &&
        order.inventoryReservationStatus !== "not_required"
      ) {
        await restoreRequirements(
          buildRequiredStock(order),
          session,
        );
      }

      order.orderStatus = "cancelled";
      order.inventoryDeducted = false;
      order.inventoryRestored = true;
      order.inventoryRestoredAt = new Date();
      order.inventoryReservationStatus =
        order.inventoryReservationStatus === "not_required"
          ? "not_required"
          : "released";
      order.inventoryReservationExpiresAt = null;
      await order.save({ session });
      cancelled = true;
    });
  } finally {
    await session.endSession();
  }

  return { cancelled, alreadyCancelled };
}