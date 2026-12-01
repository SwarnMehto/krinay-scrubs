import crypto from "crypto";

import { NextResponse } from "next/server";

import { products } from "@/data/products";

import { connectDatabase } from "@/lib/mongodb";

import { getAuthenticatedUserOrNull } from "@/lib/auth/account";
import {
  checkoutRequestIdentity,
  ensureCheckoutIdempotencyIndex,
  findCheckoutOrder,
} from "@/lib/checkout-idempotency";
import { safelyNotifyConfirmedOrder } from "@/lib/order-notifications";
import { safelyRunAutomaticShiprocketSync } from "@/lib/shiprocket-order-sync";
import {
  createOrderWithInventoryReservation,
  releaseExpiredPrepaidReservations,
} from "@/lib/inventory";
import { calculateOrderCharges } from "@/lib/shipping";
import { calculateCouponDiscount } from "@/lib/coupon";
import { assertValidApronEmbroidery } from "@/lib/is-apron-product";
import { getProductSizeSurcharge } from "@/lib/size-pricing";
import {
  getClassicScrubPartPrice,
  getScrubSetBasePrice,
  isClassicScrub,
} from "@/lib/scrub-pricing";
import {
  COMING_SOON_PURCHASE_MESSAGE,
  isProductComingSoon,
} from "@/lib/product-availability";

import Order from "@/models/Order";

import type {

  CreateOrderInput,

  OrderItemInput,

} from "@/types/order";

export const runtime = "nodejs";

function createOrderNumber() {

  const date = new Date();

  const year = date

    .getFullYear()

    .toString()

    .slice(-2);

  const month = String(

    date.getMonth() + 1,

  ).padStart(2, "0");

  const day = String(

    date.getDate(),

  ).padStart(2, "0");

  const randomNumber = Math.floor(

    100000 + Math.random() * 900000,

  );

  return `KRN${year}${month}${day}${randomNumber}`;

}

async function checkoutReplayResponse(
  order: NonNullable<Awaited<ReturnType<typeof findCheckoutOrder>>>,
  requestHash: string,
) {
  if (order.checkoutRequestHash !== requestHash) {
    return NextResponse.json(
      { success: false, message: "This checkout key was already used for a different order." },
      { status: 409 },
    );
  }
  if (
    order.orderStatus === "cancelled" ||
    (order.paymentStatus === "pending" &&
      (order.inventoryReservationStatus === "released" ||
        (order.inventoryReservationExpiresAt &&
          order.inventoryReservationExpiresAt.getTime() <= Date.now())))
  ) {
    return NextResponse.json(
      { success: false, message: "This checkout can no longer be resumed. Please contact support before placing another order." },
      { status: 409 },
    );
  }
  if (
    order.shiprocketAutoSyncEligible &&
    order.paymentMethod === "cod" &&
    order.paymentStatus === "cod_pending" &&
    order.orderStatus === "confirmed" &&
    order.inventoryDeducted
  ) {
    await safelyRunAutomaticShiprocketSync(order._id.toString());
  }
  return NextResponse.json({
    success: true,
    message: "Existing checkout returned.",
    order: {
      id: order._id.toString(),
      orderNumber: order.orderNumber,
      invoiceAccessToken: order.invoiceAccessToken,
      paymentMethod: order.paymentMethod,
      paymentStatus: order.paymentStatus,
      orderStatus: order.orderStatus,
      shipmentApprovalStatus: order.shipmentApprovalStatus,
      shiprocketSynced: Boolean(order.shiprocketOrderId && order.shiprocketShipmentId),
      shiprocketOrderId: order.shiprocketOrderId,
      shiprocketShipmentId: order.shiprocketShipmentId,
      pricing: order.pricing,
      createdAt: order.createdAt,
    },
  });
}

function validateCustomer(

  customer: CreateOrderInput["customer"],

) {

  if (!customer) {

    return "Customer information is required.";

  }

  if (

    !customer.fullName ||

    customer.fullName.trim().length < 3

  ) {

    return "Valid full name is required.";

  }

  if (

    !/^[6-9]\d{9}$/.test(

      customer.phone?.trim() ?? "",

    )

  ) {

    return "Valid 10-digit mobile number is required.";

  }

  if (

    customer.email &&

    !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(

      customer.email.trim(),

    )

  ) {

    return "Valid email address is required.";

  }

  if (

    !customer.addressLine1 ||

    customer.addressLine1.trim().length < 8

  ) {

    return "Complete shipping address is required.";

  }

  if (!customer.city?.trim()) {

    return "City is required.";

  }

  if (!customer.state?.trim()) {

    return "State is required.";

  }

  if (

    !/^\d{6}$/.test(

      customer.pinCode?.trim() ?? "",

    )

  ) {

    return "Valid 6-digit PIN code is required.";

  }

  return null;

}

const ALLOWED_EMBROIDERY_MODES = new Set([

  "bundle",

  "top",

  "bottom",

]);

const ALLOWED_EMBROIDERY_FONTS = new Set([

  "block",

  "script",

]);

const ALLOWED_EMBROIDERY_COLOURS = new Set([

  "white",

  "black",

  "gold",

  "grey",

  "lime",

  "pink",

]);

/*

 * KRINAY LIVE SCRUB PRICING

 *

 * Complete Set:

 * - Athletic Royal Blue: ₹1,599

 * - Airforce Blue: ₹1,999

 * - Black: ₹1,999

 *

 * Top / Bottom retain their individual prices.

 */

const SCRUB_COLOR_PRICES: Record<

  string,

  { set: number; top: number; bottom: number }

> = {

  "Royal Blue": {

    set: 1999,

    top: 799,

    bottom: 800,

  },

  "Airforce Blue": {

    set: 1999,

    top: 949,

    bottom: 950,

  },

  Black: {

    set: 1999,

    top: 949,

    bottom: 950,

  },

  Wine: {

    set: 1999,

    top: 949,

    bottom: 950,

  },

  Olive: {

    set: 1999,

    top: 949,

    bottom: 950,

  },

};

function prepareEmbroidery(

  requestedItem: OrderItemInput,
  product: (typeof products)[number],

) {

  const input = requestedItem.embroidery;

  if (!input?.enabled) {

    return undefined;

  }

  assertValidApronEmbroidery(
    product.name,
    input.mode,
    Boolean(input.addBottomName),
  );

  const mode = ALLOWED_EMBROIDERY_MODES.has(input.mode)

    ? input.mode

    : "top";

  const font = ALLOWED_EMBROIDERY_FONTS.has(input.font)

    ? input.font

    : "block";

  const textColor = ALLOWED_EMBROIDERY_COLOURS.has(

    input.textColor,

  )

    ? input.textColor

    : "white";

  const line1 = String(input.line1 ?? "")

    .trim()

    .slice(0, 22);

  const line2 = String(input.line2 ?? "")

    .trim()

    .slice(0, 22);

  const selectedIconId = String(

    input.selectedIconId ?? "",

  )

    .trim()

    .slice(0, 80);

  const selectedIconLabel = String(

    input.selectedIconLabel ?? "",

  )

    .trim()

    .slice(0, 100);

  const selectedIconSymbol = String(

    input.selectedIconSymbol ?? "",

  )

    .trim()

    .slice(0, 20);

  const fileName = String(input.fileName ?? "")

    .trim()

    .slice(0, 180);

  const fileUrl = String(input.fileUrl ?? "")

    .trim()

    .slice(0, 1000);

  const publicId = String(input.publicId ?? "")

    .trim()

    .slice(0, 300);

  const hasLogo = Boolean(

    selectedIconId || fileUrl,

  );

  if (!line1 && !hasLogo) {

    throw new Error(

      `${requestedItem.name} embroidery requires text, an icon, or a logo.`,

    );

  }

  const basePrice =

    mode === "bundle"

      ? 448

      : mode === "top"

        ? 299

        : 149;

  const logoPrice =

    hasLogo ? 250 : 0;

  const addBottomName =

    Boolean(input.addBottomName);

  const bottomNamePrice =

    addBottomName ? 99 : 0;

  const price =

    basePrice +

    logoPrice +

    bottomNamePrice;

  return {

    enabled: true as const,

    mode,

    placement:

      mode === "bottom"

        ? ("bottom" as const)

        : ("top" as const),

    line1,

    line2,

    font,

    textColor,

    addBottomName,

    selectedIconId,

    selectedIconLabel,

    selectedIconSymbol,

    fileName,

    fileUrl,

    publicId,

    basePrice,

    logoPrice,

    bottomNamePrice,

    price,

    type: hasLogo

      ? ("logo" as const)

      : ("name" as const),

    instructions: String(

      input.instructions ?? "",

    )

      .trim()

      .slice(0, 500),

  };

}

function prepareOrderItems(

  items: OrderItemInput[],

) {

  if (

    !Array.isArray(items) ||

    items.length === 0

  ) {

    throw new Error(

      "Cart is empty.",

    );

  }

  return items.map(

    (requestedItem) => {

      const product =

        products.find(

          (

            currentProduct,

          ) =>

            currentProduct.id ===

            requestedItem.productId,

        );

      if (!product) {

        throw new Error(

          `${requestedItem.name ||

          "A product"

          } is no longer available.`,

        );

      }

      if (

        !product.inStock ||

        (product.productType !== "lab-coat" && product.stock <= 0)

      ) {

        throw new Error(

          `${product.name} is out of stock.`,

        );

      }

      const requestedColor =

        String(

          requestedItem.color ??

          "",

        ).trim();

      if (

        !product.colors.includes(

          requestedColor,

        )

      ) {

        throw new Error(

          `Invalid colour selected for ${product.name}.`,

        );

      }

      const quantity =

        Number(

          requestedItem.quantity,

        );

      if (

        !Number.isInteger(

          quantity,

        ) ||

        quantity < 1 ||

        (quantity >

        product.stock &&

        product.productType !== "lab-coat" &&
        (product.productType !== "scrub" || product.purchaseOptions))

      ) {

        throw new Error(

          `Invalid quantity selected for ${product.name}.`,

        );

      }

      const embroidery =

        prepareEmbroidery(

          requestedItem,
          product,

        );

      /*

       * Products with purchaseOptions=true support:

       *

       * - Complete set

       * - Top only

       * - Bottom only

       *

       * All other products continue through

       * the old single-size flow.

       */

      if (

        product.purchaseOptions

      ) {

        const purchaseType =

          requestedItem.purchaseType ===

            "top" ||

            requestedItem.purchaseType ===

            "bottom" ||

            requestedItem.purchaseType ===

            "set"

            ? requestedItem.purchaseType

            : "set";

        const topSizes =

          product.topSizes

            ?.length

            ? product.topSizes

            : product.sizes;

        const bottomSizes =

          product.bottomSizes

            ?.length

            ? product.bottomSizes

            : product.sizes;

        const topSize =

          String(

            requestedItem.topSize ??

            "",

          ).trim();

        const bottomSize =

          String(

            requestedItem.bottomSize ??

            "",

          ).trim();

        if (

          (purchaseType ===

            "set" ||

            purchaseType ===

            "top") &&

          !topSizes.includes(

            topSize,

          )

        ) {

          throw new Error(

            `Invalid top size selected for ${product.name}.`,

          );

        }

        if (

          (purchaseType ===

            "set" ||

            purchaseType ===

            "bottom") &&

          !bottomSizes.includes(

            bottomSize,

          )

        ) {

          throw new Error(

            `Invalid bottom size selected for ${product.name}.`,

          );

        }

        /*

         * =====================================

         * ORIGINAL CATALOG PRICE

         * =====================================

         */

        const colorPrice =
          product.productType === "scrub" &&
          product.purchaseOptions &&
          !isClassicScrub(product)
            ? SCRUB_COLOR_PRICES[requestedColor]
            : undefined;

        const catalogBasePrice =

          isClassicScrub(product)

            ? getClassicScrubPartPrice(product, purchaseType)

            : colorPrice

            ? purchaseType === "top"

              ? colorPrice.top

              : purchaseType === "bottom"

                ? colorPrice.bottom

                  : product.style === "athletic" &&
                      requestedColor.toLowerCase() === "royal blue"
                    ? getScrubSetBasePrice(product, requestedColor)
                    : colorPrice.set

            : purchaseType === "top"

              ? product.topPrice ??

              product.price

              : purchaseType === "bottom"

                ? product.bottomPrice ??

                product.price

                : product.setPrice ??

                product.price;

        const sizeSurcharge =
          purchaseType === "set"
            ? getProductSizeSurcharge(
                product.productType,
                product.style,
                topSize,
                bottomSize,
              )
            : purchaseType === "top"
              ? getProductSizeSurcharge(
                  product.productType,
                  product.style,
                  topSize,
                )
              : getProductSizeSurcharge(
                  product.productType,
                  product.style,
                  bottomSize,
                );

        /*

         * Product selling price before

         * embroidery.

         */

        const basePrice =

          catalogBasePrice +

          sizeSurcharge;

        const mrp =

          purchaseType ===

            "top"

            ? product.topOriginalPrice ??
            product.originalPrice ??
            catalogBasePrice
            : purchaseType ===
              "bottom"
              ? product.bottomOriginalPrice ??
              product.originalPrice ??
              catalogBasePrice
              : product.setOriginalPrice ??
              product.originalPrice ??
              catalogBasePrice;

        const discountPercent =

          (mrp > basePrice

            ? Math.round(

              ((mrp -

                basePrice) /

                mrp) *

              100,

            )

            : 0);

        const discountAmount =

          Math.max(

            mrp -

            basePrice,

            0,

          );

        /*

         * Size surcharge already exists

         * inside basePrice.

         *

         * Embroidery is added after it.

         */

        const finalUnitPrice =

          basePrice +

          (embroidery?.price ??

            0);

        const size =

          purchaseType ===

            "set"

            ? `Top ${topSize} / Bottom ${bottomSize}`

            : purchaseType ===

              "top"

              ? topSize

              : bottomSize;

        const name =

          purchaseType ===

            "top"

            ? `${product.name} - Top`

            : purchaseType ===

              "bottom"

              ? `${product.name} - Bottom`

              : product.name;

        /*

         * Use only an image that belongs

         * to selected colour gallery.

         */

        const allowedImages =

          product.colorImages?.[

          requestedColor

          ] ??

          product.images ??

          [

            product.image,

          ];

        const requestedImage =

          String(

            requestedItem.image ??

            "",

          ).trim();

        const safeImage =

          requestedImage &&

            allowedImages.includes(

              requestedImage,

            )

            ? requestedImage

            : allowedImages[

            0

            ] ??

            product.image;

        return {

          productId:

            product.id,

          name,

          slug:

            product.slug,

          image:

            safeImage,

          /*

           * Selling price before embroidery.

           * Size surcharge included.

           */

          basePrice,

          /*

           * Saved separately so admin /

           * invoice / integrations can know

           * why price changed.

           */

          sizeSurcharge,

          /*

           * Final item price including

           * embroidery.

           */

          price:

            finalUnitPrice,

          mrp,

          discountPercent,

          discountAmount,

          purchaseType,

          topSize:

            purchaseType ===

              "bottom"

              ? ""

              : topSize,

          bottomSize:

            purchaseType ===

              "top"

              ? ""

              : bottomSize,

          size,

          color:

            requestedColor,

          quantity,

          cartKey:

            requestedItem

              .cartKey

              ?.trim() ??

            "",

          embroidery,

        };

      }

      /*

       * =====================================

       * BACKWARD-COMPATIBLE OLD PRODUCT FLOW

       * =====================================

       */

      const requestedSize =

        String(

          requestedItem.size ??

          "",

        ).trim();

      if (

        !product.sizes.includes(

          requestedSize,

        )

      ) {

        throw new Error(

          `Invalid size selected for ${product.name}.`,

        );

      }

      const sizeSurcharge = getProductSizeSurcharge(
        product.productType,
        product.style,
        requestedSize,
      );
      const basePrice =
        product.price + sizeSurcharge;

      const mrp =
        product.originalPrice ??
        product.price;

      const discountPercent =

        mrp >

          basePrice

          ? Math.round(

            ((mrp -

              basePrice) /

              mrp) *

            100,

          )

          : 0;

      const discountAmount =

        Math.max(

          mrp -

          basePrice,

          0,

        );

      const finalUnitPrice =

        basePrice +

        (embroidery?.price ??

          0);

      return {

        productId:

          product.id,

        name:

          product.name,

        slug:

          product.slug,

        image:

          product.image,

        basePrice,

        /*
         * The size surcharge was calculated from the selected scrub size above.
         */
        sizeSurcharge,

        price:

          finalUnitPrice,

        mrp,

        discountPercent,

        discountAmount,

        purchaseType:

          product.productType === "scrub" ? "set" : "",

        inventoryTrackedPart:

          product.productType === "lab-coat" ? "top" : "",

        topSize:

          product.productType === "scrub" ? requestedSize : "",

        bottomSize:

          product.productType === "scrub" ? requestedSize : "",

        size:

          requestedSize,

        color:

          requestedColor,

        quantity,

        cartKey:

          requestedItem

            .cartKey

            ?.trim() ??

          "",

        embroidery,

      };

    },

  );

}

function calculatePricing(

  items: ReturnType<

    typeof prepareOrderItems

  >,

  requestedCouponCode: string | undefined,

  paymentMethod: CreateOrderInput["paymentMethod"],

) {

  /*

   * item.price already contains:

   * - current server-side product price

   * - size surcharge

   * - embroidery

   */

  const subtotal = items.reduce(

    (total, item) =>

      total +

      item.price *

      item.quantity,

    0,

  );

  const { couponCode, discount } = calculateCouponDiscount(
    requestedCouponCode,
    subtotal,
  );

  const { discountedSubtotal, shippingCharge, codCharge, total } = calculateOrderCharges(
    subtotal,
    discount,
    paymentMethod,
  );

  /*

   * Product prices are GST-inclusive.

   * Coupon discount reduces the taxable

   * GST-inclusive amount as well.

   */

  const gstIncluded =

    Math.round(

      (discountedSubtotal *

        5) /

      105,

    );

  return {

    subtotal,

    discount,

    shippingCharge,

    codCharge,

    gstIncluded,

    total,

    couponCode,

  };

}

function isShiprocketOrderSynced(

  order: {

    get: (

      path: string,

    ) => unknown;

  },

) {

  return Boolean(

    order.get(

      "shiprocketOrderId",

    ) &&

    order.get(

      "shiprocketShipmentId",

    ),

  );

}

export async function POST(

  request: Request,

) {

  try {

    const body =

      (await request.json()) as CreateOrderInput;

    const key = request.headers.get("x-checkout-idempotency-key")?.trim() ?? "";
    let identity: ReturnType<typeof checkoutRequestIdentity>;
    try {
      identity = checkoutRequestIdentity(key, body);
    } catch {
      return NextResponse.json(
        { success: false, message: "A valid checkout idempotency key is required." },
        { status: 400 },
      );
    }

    await connectDatabase();
    await ensureCheckoutIdempotencyIndex();
    const existingOrder = await findCheckoutOrder(identity.key);
    if (existingOrder) {
      return await checkoutReplayResponse(existingOrder, identity.requestHash);
    }

    const customerError =

      validateCustomer(

        body.customer,

      );

    if (customerError) {

      return NextResponse.json(

        {

          success:

            false,

          message:

            customerError,

        },

        {

          status:

            400,

        },

      );

    }

    if (
      body.paymentMethod !==
      "prepaid" &&

      body.paymentMethod !==

      "cod"

    ) {

      return NextResponse.json(

        {

          success:

            false,

          message:

            "Invalid payment method.",

        },

        {

          status:

            400,

        },

      );
    }

    if (
      body.paymentMethod === "cod" &&
      Array.isArray(body.items) &&
      body.items.some((item) => Boolean(item?.embroidery))
    ) {
      return NextResponse.json(
        {
          success: false,
          message:
            "Cash on Delivery is unavailable for orders with custom embroidery. Please select prepaid payment.",
        },
        { status: 400 },
      );
    }

    const comingSoonProduct = Array.isArray(body.items)
      ? body.items
          .map((item) =>
            products.find(
              (product) => product.id === item?.productId,
            ),
          )
          .find(isProductComingSoon)
      : undefined;

    if (comingSoonProduct) {
      return NextResponse.json(
        {
          success: false,
          message: COMING_SOON_PURCHASE_MESSAGE,
        },
        { status: 409 },
      );
    }

    /*

     * IMPORTANT:

     *

     * prepareOrderItems() server par:

     *

     * - product price validates

     * - sizes validates

     * - size surcharge adds

     * - embroidery recalculates

     *

     * Client price trust nahi hota.

     */

    const preparedItems =

      prepareOrderItems(

        body.items,

      );

    const pricing =

      calculatePricing(

        preparedItems,

        body.couponCode,

        body.paymentMethod,

      );

    await connectDatabase();

    await releaseExpiredPrepaidReservations();

    /*

     * Login optional hai.

     *

     * Session mile to order account se

     * link hoga.

     *

     * Otherwise guest checkout work karega.

     */

    const authUser =

      await getAuthenticatedUserOrNull();

    let orderNumber =

      createOrderNumber();

    while (

      await Order.exists(

        {

          orderNumber,

        },

      )

    ) {

      orderNumber =

        createOrderNumber();

    }

    const isCodOrder =

      body.paymentMethod === "cod";

    const invoiceAccessToken =

      crypto

        .randomBytes(

          32,

        )

        .toString(

          "hex",

        );

    /*

     * COD order immediately confirmed ho sakta hai.

     *

     * Prepaid order payment verification tak

     * pending rahega.

     */

    let order: Awaited<ReturnType<typeof createOrderWithInventoryReservation>>;

    try {
      order = await createOrderWithInventoryReservation(

        {

          orderNumber,

          shiprocketAutoSyncEligible: true,

          checkoutIdempotencyKey: identity.key,

          checkoutRequestHash: identity.requestHash,

          invoiceAccessToken,

          userId:

            authUser?._id ??

            null,

          customer:

          {

            fullName:

              body.customer.fullName.trim(),

            phone:

              body.customer.phone.trim(),

            email:

              body.customer.email

                ?.trim()

                .toLowerCase() ??

              "",

            addressLine1:

              body.customer.addressLine1.trim(),

            addressLine2:

              body.customer.addressLine2

                ?.trim() ??

              "",

            landmark:

              body.customer.landmark

                ?.trim() ??

              "",

            city:

              body.customer.city.trim(),

            state:

              body.customer.state.trim(),

            pinCode:

              body.customer.pinCode.trim(),

            country:

              "India",

          },

          /*

           * preparedItems already contain
           * secure server-calculated size pricing.

           */

          items:

            preparedItems,

          pricing:

          {

            subtotal:

              pricing.subtotal,

            discount:

              pricing.discount,

            shippingCharge:

              pricing.shippingCharge,

            codCharge:

              pricing.codCharge,

            gstIncluded:

              pricing.gstIncluded,

            total:

              pricing.total,

          },

          couponCode:

            pricing.couponCode,

          paymentMethod:

            body.paymentMethod,

          paymentStatus:

            isCodOrder

              ? "cod_pending"

              : "pending",

          orderStatus:

            isCodOrder

              ? "confirmed"

              : "pending",

          /*

           * Shiprocket order create ho sakta hai,

           * lekin courier, AWB aur pickup manual

           * rahenge.

           */

          shipmentApprovalStatus:

            "pending",

          shiprocketOrderId:

            "",

          shiprocketShipmentId:

            "",

          courierName:

            "",

          awbCode:

            "",

          trackingUrl:

            "",

        },

      );
    } catch (error) {
      if (
        error &&
        typeof error === "object" &&
        "code" in error &&
        error.code === 11000
      ) {
        const winner = await findCheckoutOrder(identity.key);
        if (winner) return await checkoutReplayResponse(winner, identity.requestHash);
      }
      throw error;
    }

    let shiprocketSynced =

      false;

    let shiprocketError =

      "";

    if (isCodOrder) {
      const sync = await safelyRunAutomaticShiprocketSync(order._id.toString());
      shiprocketSynced = sync.status === "synced";
      shiprocketError = shiprocketSynced ? "" : sync.message;
    }

    /*

     * COD order confirmed hote hi

     * admin WhatsApp + optional customer SMS.

     *

     * Prepaid order ke liye notification

     * payment verify hone ke baad

     * /api/payments/verify se jayegi.

     *

     * Notification failure order ko fail

     * nahi karega.

     */

    const notification =

      isCodOrder

        ? await safelyNotifyConfirmedOrder(

          order,

        )

        : null;

    return NextResponse.json(

      {

        success:

          true,

        message:

          isCodOrder

            ? "COD order created. Shipment is awaiting manual Ready to Pickup."

            : "Order created. Payment pending.",

        order:

        {

          id:

            order._id.toString(),

          orderNumber:

            order.orderNumber,

          invoiceAccessToken:

            order.invoiceAccessToken,

          paymentMethod:

            order.paymentMethod,

          paymentStatus:

            order.paymentStatus,

          orderStatus:

            order.orderStatus,

          shipmentApprovalStatus:

            order.shipmentApprovalStatus,

          shiprocketSynced,

          shiprocketError,

          shiprocketOrderId:

            order.get(

              "shiprocketOrderId",

            ) ??

            "",

          shiprocketShipmentId:

            order.get(

              "shiprocketShipmentId",

            ) ??

            "",

          pricing:

            order.pricing,

          notification,

          createdAt:

            order.createdAt,

        },

      },

      {

        status:

          201,

      },

    );

  } catch (error) {

    console.error(

      "Create order error:",

      error,

    );

    const message =

      error instanceof

        Error

        ? error.message

        : "Unable to create order.";

    return NextResponse.json(

      {

        success:

          false,

        message,

      },

      {

        status:

          500,

      },

    );

  }

}

export async function GET() {

  return NextResponse.json(

    {

      success:

        false,

      message:

        "Public order listing is not allowed. Admin authentication will be added later.",

    },

    {

      status:

        403,

    },

  );

}
