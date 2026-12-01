import "server-only";

import Order from "@/models/Order";

const SHIPROCKET_BASE_URL =
  "https://apiv2.shiprocket.in/v1/external";

type JsonObject =
  Record<string, unknown>;

export class ShiprocketRequestError extends Error {
  constructor(message: string, public readonly status: number) {
    super(message);
  }
}

export class ShiprocketAuthenticationError extends Error {
  constructor(message: string, public readonly status: number) {
    super(message);
  }
}

type ShiprocketTokenCache = {
  token: string;
  refreshAfter: number;
};

let tokenCache:
  | ShiprocketTokenCache
  | null = null;

/*
 * =====================================
 * ENV HELPERS
 * =====================================
 */

function getRequiredEnv(
  name: string,
): string {
  const value =
    process.env[name]?.trim();

  if (!value) {
    throw new Error(
      `${name} missing hai. .env.local / Vercel Environment Variables check karo.`,
    );
  }

  return value;
}

function getFirstEnv(
  names: string[],
): string {
  for (const name of names) {
    const value =
      process.env[name]?.trim();

    if (value) {
      return value;
    }
  }

  return "";
}

function getPositiveNumberEnv(
  names: string[],
  fallback: number,
): number {
  for (const name of names) {
    const value =
      Number(
        process.env[name],
      );

    if (
      Number.isFinite(value) &&
      value > 0
    ) {
      return value;
    }
  }

  return fallback;
}

/*
 * =====================================
 * RESPONSE HELPERS
 * =====================================
 */

function asObject(
  value: unknown,
): JsonObject {
  if (
    value &&
    typeof value === "object" &&
    !Array.isArray(value)
  ) {
    return value as JsonObject;
  }

  return {};
}

function asString(
  value: unknown,
): string {
  if (
    typeof value === "string" ||
    typeof value === "number"
  ) {
    return String(value);
  }

  return "";
}

async function readResponse(
  response: Response,
): Promise<unknown> {
  const text =
    await response.text();

  if (!text) {
    return {};
  }

  try {
    return JSON.parse(text);
  } catch {
    return {
      message: text,
    };
  }
}

function getApiErrorMessage(
  payload: unknown,
  fallback: string,
): string {
  const object =
    asObject(payload);

  const message =
    object.message ??
    object.error ??
    object.errors;

  if (
    typeof message === "string" &&
    message.trim()
  ) {
    return message.trim();
  }

  if (
    message &&
    typeof message === "object"
  ) {
    try {
      return JSON.stringify(
        message,
      );
    } catch {
      return fallback;
    }
  }

  return fallback;
}

/*
 * =====================================
 * SHIPROCKET AUTH
 * =====================================
 */

export async function getShiprocketToken(
  forceRefresh = false,
  signal?: AbortSignal,
): Promise<string> {
  if (
    !forceRefresh &&
    tokenCache &&
    tokenCache.refreshAfter >
      Date.now()
  ) {
    return tokenCache.token;
  }

  const email =
    getRequiredEnv(
      "SHIPROCKET_API_EMAIL",
    );

  const password =
    getRequiredEnv(
      "SHIPROCKET_API_PASSWORD",
    );

  const response =
    await fetch(
      `${SHIPROCKET_BASE_URL}/auth/login`,
      {
        method: "POST",

        headers: {
          "Content-Type":
            "application/json",

          Accept:
            "application/json",
        },

        body:
          JSON.stringify({
            email,
            password,
          }),

        cache: "no-store",
        signal,
      },
    );

  const payload =
    await readResponse(
      response,
    );

  if (!response.ok) {
    throw new ShiprocketAuthenticationError(
      getApiErrorMessage(
        payload,
        `Shiprocket authentication failed (${response.status}).`,
      ),
      response.status,
    );
  }

  const token =
    asString(
      asObject(payload).token,
    );

  if (!token) {
    throw new Error(
      "Shiprocket auth successful hua lekin token response me nahi mila.",
    );
  }

  tokenCache = {
    token,

    refreshAfter:
      Date.now() +
      6 * 60 * 60 * 1000,
  };

  return token;
}

/*
 * =====================================
 * GENERIC SHIPROCKET REQUEST
 * =====================================
 */

async function shiprocketRequest(
  path: string,
  init: RequestInit = {},
  retryAuth = true,
): Promise<unknown> {
  const token =
    await getShiprocketToken(false, init.signal ?? undefined);

  const response =
    await fetch(
      `${SHIPROCKET_BASE_URL}${path}`,
      {
        ...init,

        headers: {
          Accept:
            "application/json",

          "Content-Type":
            "application/json",

          Authorization:
            `Bearer ${token}`,

          ...(init.headers ?? {}),
        },

        cache: "no-store",
      },
    );

  if (
    response.status === 401 &&
    retryAuth
  ) {
    tokenCache = null;

    await getShiprocketToken(
      true,
      init.signal ?? undefined,
    );

    return shiprocketRequest(
      path,
      init,
      false,
    );
  }

  const payload =
    await readResponse(
      response,
    );

  if (!response.ok) {
    throw new ShiprocketRequestError(
      getApiErrorMessage(
        payload,
        `Shiprocket API failed (${response.status}).`,
      ),
      response.status,
    );
  }

  return payload;
}

export async function verifyShiprocketOrderByChannelId(orderNumber: string) {
  if (!process.env.SHIPROCKET_API_EMAIL?.trim()) {
    return { status: "verification_failed", errorCode: "MISSING_SHIPROCKET_API_EMAIL" } as const;
  }
  if (!process.env.SHIPROCKET_API_PASSWORD?.trim()) {
    return { status: "verification_failed", errorCode: "MISSING_SHIPROCKET_API_PASSWORD" } as const;
  }
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 15000);
  try {
    if (!orderNumber || orderNumber.trim() !== orderNumber) {
      throw new Error("Invalid order reference.");
    }

    let expectedTotal: number | undefined;
    let expectedPages: number | undefined;
    let expectedPageSize: number | undefined;
    let seenCount = 0;
    let found = false;
    for (let page = 1; page <= 100; page++) {
      const params = new URLSearchParams({
        filter_by: "channel_order_id",
        filter: orderNumber,
        page: String(page),
        per_page: "100",
      });
      const payload = asObject(await shiprocketRequest(`/orders?${params}`, {
        method: "GET",
        signal: controller.signal,
      }));
      const pagination = asObject(asObject(payload.meta).pagination);
      const { total, count, per_page: pageSize, current_page: currentPage, total_pages: totalPages } = pagination;
      const records = payload.data;
      if (!Array.isArray(records) ||
          typeof total !== "number" || !Number.isSafeInteger(total) || total < 0 ||
          typeof count !== "number" || !Number.isSafeInteger(count) || count !== records.length ||
          typeof pageSize !== "number" || !Number.isSafeInteger(pageSize) || pageSize < 1 ||
          typeof currentPage !== "number" || !Number.isSafeInteger(currentPage) || currentPage !== page ||
          typeof totalPages !== "number" || !Number.isSafeInteger(totalPages) || totalPages < 0 ||
          payload.success === false ||
          (typeof payload.status === "string" && ["error", "failed", "failure"].includes(payload.status.toLowerCase())) ||
          (typeof payload.status_code === "number" && payload.status_code >= 400) || payload.error ||
          (payload.errors != null && payload.errors !== "" &&
            !(Array.isArray(payload.errors) && payload.errors.length === 0))) {
        throw new Error("Invalid pagination response.");
      }
      const totalNumber = total;
      const pageSizeNumber = pageSize;
      const pagesNumber = totalPages;
      const validPages = totalNumber === 0
        ? pagesNumber === 0 || pagesNumber === 1
        : pagesNumber === Math.ceil(totalNumber / pageSizeNumber);
      if (!validPages || page > Math.max(pagesNumber, 1) ||
          records.length > pageSizeNumber ||
          (page < pagesNumber && records.length !== pageSizeNumber) ||
          (expectedTotal !== undefined && (totalNumber !== expectedTotal ||
            pagesNumber !== expectedPages || pageSizeNumber !== expectedPageSize))) {
        throw new Error("Incomplete pagination response.");
      }
      expectedTotal = totalNumber;
      expectedPages = pagesNumber;
      expectedPageSize = pageSizeNumber;
      for (const record of records) {
        const channelOrderId = asObject(record).channel_order_id;
        if (typeof channelOrderId !== "string" || !channelOrderId) {
          throw new Error("Invalid order reference in response.");
        }
        if (channelOrderId === orderNumber) found = true;
      }
      seenCount += records.length;
      const next = asObject(pagination.links).next;
      if (page < pagesNumber) {
        if (next != null) {
          if (typeof next !== "string") throw new Error("Invalid next page.");
          const nextUrl = new URL(next);
          if (nextUrl.origin !== new URL(SHIPROCKET_BASE_URL).origin ||
              nextUrl.pathname !== "/v1/external/orders" ||
              nextUrl.searchParams.get("page") !== String(page + 1)) {
            throw new Error("Invalid next page.");
          }
        }
      } else {
        if (next || seenCount !== totalNumber) throw new Error("Incomplete search.");
        return { status: found ? "found" : "not_found" } as const;
      }
    }
    throw new Error("Pagination limit exceeded.");
  } catch (error) {
    const errorCode = controller.signal.aborted
      ? "TIMEOUT"
      : error instanceof ShiprocketAuthenticationError
        ? `AUTH_HTTP_${error.status}`
      : error instanceof ShiprocketRequestError
        ? `PROVIDER_HTTP_${error.status}`
        : "VERIFICATION_FAILED";
    return { status: "verification_failed", errorCode } as const;
  } finally {
    clearTimeout(timeout);
  }
}

/*
 * =====================================
 * ORDER DATE
 * =====================================
 */

function formatOrderDate(
  dateValue:
    | Date
    | string
    | number,
): string {
  const date =
    new Date(dateValue);

  const year =
    date.getFullYear();

  const month =
    String(
      date.getMonth() + 1,
    ).padStart(
      2,
      "0",
    );

  const day =
    String(
      date.getDate(),
    ).padStart(
      2,
      "0",
    );

  const hour =
    String(
      date.getHours(),
    ).padStart(
      2,
      "0",
    );

  const minute =
    String(
      date.getMinutes(),
    ).padStart(
      2,
      "0",
    );

  return `${year}-${month}-${day} ${hour}:${minute}`;
}

/*
 * =====================================
 * CUSTOMER ADDRESS
 * =====================================
 */

function buildFullAddress(
  order:
    InstanceType<typeof Order>,
): string {
  const address = [
    order.customer.addressLine1,
    order.customer.addressLine2,
    order.customer.landmark,
  ]
    .filter(Boolean)
    .join(", ")
    .trim();

  return address.slice(
    0,
    250,
  );
}

/*
 * =====================================
 * SHIPROCKET ITEMS
 * =====================================
 */

function buildShiprocketItems(
  order:
    InstanceType<typeof Order>,
) {
  return order.items.map(
    (item) => {
      const sku = [
        item.productId,
        item.size,
        item.color,
      ]
        .join("-")
        .replace(
          /[^a-zA-Z0-9_-]/g,
          "-",
        )
        .slice(
          0,
          80,
        );

      return {
        name:
          item.name.slice(
            0,
            120,
          ),

        sku,

        units:
          Number(
            item.quantity,
          ),

        selling_price:
          Number(
            item.price,
          ),

        discount: 0,

        tax: 0,
      };
    },
  );
}

/*
 * =====================================
 * PACKAGE DETAILS
 * =====================================
 */

function getPackageDetails(
  order:
    InstanceType<typeof Order>,
) {
  const itemWeight =
    getPositiveNumberEnv(
      [
        "SHIPROCKET_ITEM_WEIGHT_KG",
        "SHIPROCKET_DEFAULT_WEIGHT_KG",
      ],
      0.5,
    );

  const length =
    getPositiveNumberEnv(
      [
        "SHIPROCKET_PACKAGE_LENGTH_CM",
        "SHIPROCKET_DEFAULT_LENGTH_CM",
      ],
      30,
    );

  const breadth =
    getPositiveNumberEnv(
      [
        "SHIPROCKET_PACKAGE_BREADTH_CM",
        "SHIPROCKET_DEFAULT_BREADTH_CM",
      ],
      25,
    );

  const height =
    getPositiveNumberEnv(
      [
        "SHIPROCKET_PACKAGE_HEIGHT_CM",
        "SHIPROCKET_DEFAULT_HEIGHT_CM",
      ],
      8,
    );

  const totalUnits =
    order.items.reduce(
      (
        total,
        item,
      ) =>
        total +
        Number(
          item.quantity,
        ),
      0,
    );

  const calculatedWeight =
    Math.max(
      0.5,
      itemWeight *
        Math.max(
          totalUnits,
          1,
        ),
    );

  const weight =
    Math.round(
      calculatedWeight *
        100,
    ) / 100;

  return {
    length,
    breadth,
    height,
    weight,
  };
}

/*
 * =====================================
 * CREATE ORDER IN SHIPROCKET
 * =====================================
 */

export async function syncOrderToShiprocket(
  order:
    InstanceType<typeof Order>,
  signal?: AbortSignal,
) {
  /*
   * Already Shiprocket me create ho chuka
   * ho to duplicate order mat create karo.
   */
  if (
    order.shiprocketOrderId &&
    order.shiprocketShipmentId
  ) {
    return {
      orderId:
        order.shiprocketOrderId,

      shipmentId:
        order.shiprocketShipmentId,

      awbCode:
        order.awbCode ||
        "",

      courierName:
        order.courierName ||
        "",
    };
  }

  const pickupLocation =
    getRequiredEnv(
      "SHIPROCKET_PICKUP_LOCATION",
    );

  const fallbackEmail =
    getFirstEnv([
      "SHIPROCKET_FALLBACK_EMAIL",
      "SHIPROCKET_FALLBACK_CUSTOMER_EMAIL",
    ]) ||
    "contact@krinay.in";

  const {
    length,
    breadth,
    height,
    weight,
  } =
    getPackageDetails(
      order,
    );

  const customerEmail =
    order.customer.email?.trim() ||
    fallbackEmail;

  /*
   * =====================================
   * CREATE ORDER PAYLOAD
   * =====================================
   */
  const createPayload = {
    order_id:
      order.orderNumber,

    order_date:
      formatOrderDate(
        order.createdAt ??
          new Date(),
      ),

    pickup_location:
      pickupLocation,

    billing_customer_name:
      order.customer.fullName,

    billing_last_name:
      "",

    billing_address:
      buildFullAddress(
        order,
      ),

    billing_address_2:
      "",

    billing_city:
      order.customer.city,

    billing_pincode:
      Number(
        order.customer.pinCode,
      ),

    billing_state:
      order.customer.state,

    billing_country:
      order.customer.country ||
      "India",

    billing_email:
      customerEmail,

    billing_phone:
      order.customer.phone,

    shipping_is_billing:
      true,

    order_items:
      buildShiprocketItems(
        order,
      ),

    payment_method:
      order.paymentMethod ===
      "cod"
        ? "COD"
        : "Prepaid",

    shipping_charges:
      Number(
        order.pricing
          .shippingCharge,
      ),

    giftwrap_charges:
      0,

    transaction_charges:
      Number(order.pricing.codCharge ?? 0),

    total_discount:
      Number(
        order.pricing
          .discount,
      ),

    sub_total:
      Math.max(
        Number(
          order.pricing
            .subtotal,
        ) -
          Number(
            order.pricing
              .discount,
          ),
        0,
      ),

    length,
    breadth,
    height,
    weight,
  };

  /*
   * =====================================
   * CREATE ORDER API CALL
   * =====================================
   */
  const payload =
    await shiprocketRequest(
      "/orders/create/adhoc",
      {
        method: "POST",

        body:
          JSON.stringify(
            createPayload,
          ),
        signal,
      },
      false,
    );

  const result =
    asObject(
      payload,
    );

  /*
   * Shiprocket normally IDs top-level
   * return karta hai.
   *
   * Defensive handling:
   * nested `data` / `response`
   * responses ko bhi support karenge.
   */
  const data =
    asObject(
      result.data,
    );

  const responseData =
    asObject(
      result.response,
    );

  const orderData =
    asObject(
      result.order,
    );

  if (
    result.success === false ||
    (typeof result.status === "string" && ["error", "failed", "failure"].includes(result.status.toLowerCase())) ||
    (typeof result.status_code === "number" && result.status_code >= 400) ||
    (result.errors != null && result.errors !== "" &&
      !(Array.isArray(result.errors) && result.errors.length === 0))
  ) {
    throw new Error("Shiprocket rejected the order request.");
  }

  /*
   * Try multiple possible response shapes.
   */
  const shiprocketOrderId =
    asString(
      result.order_id,
    ) ||
    asString(
      data.order_id,
    ) ||
    asString(
      responseData.order_id,
    ) ||
    asString(
      orderData.order_id,
    ) ||
    asString(
      orderData.id,
    );

  const shiprocketShipmentId =
    asString(
      result.shipment_id,
    ) ||
    asString(
      data.shipment_id,
    ) ||
    asString(
      responseData.shipment_id,
    ) ||
    asString(
      orderData.shipment_id,
    );

  if (
    !shiprocketOrderId ||
    !shiprocketShipmentId
  ) {
    throw new Error(
      "Shiprocket order response did not contain both IDs.",
    );
  }

  /*
   * AWB / courier may be absent because
   * courier assignment manual hai.
   */
  const awbCode =
    asString(
      result.awb_code,
    ) ||
    asString(
      data.awb_code,
    ) ||
    asString(
      responseData.awb_code,
    );

  const courierName =
    asString(
      result.courier_name ??
        result.courier_company_name,
    ) ||
    asString(
      data.courier_name ??
        data.courier_company_name,
    ) ||
    asString(
      responseData.courier_name ??
        responseData.courier_company_name,
    );

  /*
   * =====================================
   * IMPORTANT
   * =====================================
   *
   * Hum yahan:
   *
   * /courier/assign/awb
   *
   * call NAHI kar rahe.
   *
   * Aur:
   *
   * /courier/generate/pickup
   *
   * bhi call NAHI kar rahe.
   *
   * Account-level automation must be verified separately.
   */
  return {
    orderId:
      shiprocketOrderId,

    shipmentId:
      shiprocketShipmentId,

    awbCode:
      awbCode,

    courierName:
      courierName,
  };
}

/*
 * =====================================
 * TRACKING BY SHIPMENT ID
 * =====================================
 */

export async function getShiprocketTrackingByShipmentId(
  shipmentId:
    | string
    | number,
) {
  const cleanId =
    String(
      shipmentId,
    ).trim();

  if (!cleanId) {
    throw new Error(
      "Shiprocket shipment id missing hai.",
    );
  }

  return shiprocketRequest(
    `/courier/track/shipment/${encodeURIComponent(
      cleanId,
    )}`,
    {
      method: "GET",
    },
  );
}

/*
 * =====================================
 * TRACKING BY AWB
 * =====================================
 */

export async function getShiprocketTrackingByAwb(
  awbCode: string,
) {
  const cleanAwb =
    awbCode.trim();

  if (!cleanAwb) {
    throw new Error(
      "AWB code missing hai.",
    );
  }

  return shiprocketRequest(
    `/courier/track/awb/${encodeURIComponent(
      cleanAwb,
    )}`,
    {
      method: "GET",
    },
  );
}

/*
 * =====================================
 * SHIPMENT DETAILS
 * =====================================
 */

export async function getShiprocketShipmentDetails(
  shipmentId:
    | string
    | number,
) {
  const cleanId =
    String(
      shipmentId,
    ).trim();

  if (!cleanId) {
    throw new Error(
      "Shiprocket shipment id missing hai.",
    );
  }

  return shiprocketRequest(
    `/shipments/${encodeURIComponent(
      cleanId,
    )}`,
    {
      method: "GET",
    },
  );
}