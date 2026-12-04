
import "server-only";

type WhatsAppPayload = {
  orderId: string;
  customerName: string;
  phone: string;
  product: string;
  amount: number | string;
  paymentMethod: string;
};

type AdminPayload = WhatsAppPayload & {
  address: string;
};

type CustomerPayload = WhatsAppPayload & {
  color: string;
  size: string;
  quantity: number;
};

export type Msg91Result =
  | { sent: true; requestId: string; httpStatus: number }
  | {
      sent: false;
      outcome: "failed" | "unknown";
      code: string;
      error: string;
      providerCode?: string;
      requestId?: string;
      httpStatus?: number;
    };

const MSG91_URL =
  "https://api.msg91.com/api/v5/whatsapp/whatsapp-outbound-message/bulk/";
const MSG91_INTEGRATED_NUMBER = "919599443877";
const ADMIN_NAMESPACE = "cb8d0aed_06fc_4666_a1da_8665eae9f946";

function normalizeIndianNumber(value: string): string | null {
  if (!/^[+\d\s()-]+$/.test(value)) return null;

  const digits = value.replace(/\D/g, "");
  const national =
    digits.length === 12 && digits.startsWith("91")
      ? digits.slice(2)
      : digits;

  return /^[6-9]\d{9}$/.test(national) ? `91${national}` : null;
}

function getProviderCode(data: unknown, depth = 0): string | undefined {
  if (!data || typeof data !== "object" || depth > 3) return undefined;

  if (Array.isArray(data)) {
    for (const item of data.slice(0, 10)) {
      const code = getProviderCode(item, depth + 1);
      if (code) return code;
    }
    return undefined;
  }

  const record = data as Record<string, unknown>;

  for (const key of ["code", "error_code", "errorCode"]) {
    const value = record[key];
    if (
      (typeof value === "number" || typeof value === "string") &&
      /^\d{1,6}$/.test(String(value))
    ) {
      return String(value);
    }
  }

  for (const key of ["error", "errors", "data"]) {
    const code = getProviderCode(record[key], depth + 1);
    if (code) return code;
  }

  return undefined;
}

async function sendTemplate(
  recipient: string | undefined,
  templateName: string,
  values: Array<string | number>,
  namespace?: string,
): Promise<Msg91Result> {
  const authKey = process.env.MSG91_AUTHKEY?.trim();
  const sender = process.env.MSG91_WHATSAPP_NUMBER?.trim();

  if (!authKey) {
    return {
      sent: false,
      outcome: "failed",
      code: "CONFIG_AUTH",
      error: "MSG91_AUTHKEY missing.",
    };
  }

  const integratedNumber = sender
    ? normalizeIndianNumber(sender)
    : null;

  if (!integratedNumber || integratedNumber !== MSG91_INTEGRATED_NUMBER) {
    return {
      sent: false,
      outcome: "failed",
      code: "CONFIG_SENDER",
      error: "MSG91_WHATSAPP_NUMBER is missing or does not match the approved sender.",
    };
  }

  const target = recipient ? normalizeIndianNumber(recipient) : null;

  if (!target) {
    return {
      sent: false,
      outcome: "failed",
      code: "INVALID_RECIPIENT",
      error: "Recipient WhatsApp number is missing or invalid.",
    };
  }

  const invalidIndex = values.findIndex((value) =>
    typeof value === "number"
      ? !Number.isFinite(value)
      : typeof value !== "string" || !value.trim(),
  );

  if (invalidIndex !== -1) {
    return {
      sent: false,
      outcome: "failed",
      code: "INVALID_TEMPLATE_VARIABLE",
      error: `Template variable body_${invalidIndex + 1} is empty or invalid.`,
    };
  }

  const components = Object.fromEntries(
    values.map((value, index) => [
      `body_${index + 1}`,
      { type: "text", value: String(value) },
    ]),
  );

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 10000);

  try {
    const template: Record<string, unknown> = {
      name: templateName,
      language: { code: "en", policy: "deterministic" },
      to_and_components: [{ to: [target], components }],
    };

    if (namespace) template.namespace = namespace;

    const response = await fetch(MSG91_URL, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        authkey: authKey,
        accept: "application/json",
      },
      body: JSON.stringify({
        integrated_number: integratedNumber,
        content_type: "template",
        payload: {
          messaging_product: "whatsapp",
          type: "template",
          template,
        },
      }),
      cache: "no-store",
      signal: controller.signal,
    });

    const raw = await response.text();

    let data: unknown;
    try {
      data = JSON.parse(raw);
    } catch {
      data = null;
    }

    const record =
      data && typeof data === "object" && !Array.isArray(data)
        ? (data as Record<string, unknown>)
        : null;

    const providerCode = getProviderCode(data);
    const candidateId = record?.request_id;

    const requestId =
      typeof candidateId === "string" &&
      /^[a-zA-Z0-9_-]{1,128}$/.test(candidateId) &&
      ![
        authKey,
        sender,
        recipient ?? "",
        target,
        target.slice(2),
        ...values.map(String),
      ].some(
        (value) =>
          typeof value === "string" &&
          value.length >= 4 &&
          candidateId.includes(value),
      )
        ? candidateId
        : undefined;

    if (!response.ok) {
      const uncertain =
        response.status >= 500 || response.status === 408;

      return {
        sent: false,
        outcome: uncertain ? "unknown" : "failed",
        code: `HTTP_${response.status}`,
        error: `MSG91 returned HTTP ${response.status}.`,
        httpStatus: response.status,
        ...(providerCode ? { providerCode } : {}),
        ...(requestId ? { requestId } : {}),
      };
    }

    if (
      record?.status === "success" &&
      record.hasError === false &&
      (record.errors === null || record.errors === undefined) &&
      requestId
    ) {
      return {
        sent: true,
        requestId,
        httpStatus: response.status,
      };
    }

    if (
      record?.hasError === true ||
      record?.status === "error" ||
      record?.status === "failed" ||
      (record?.errors !== null && record?.errors !== undefined)
    ) {
      return {
        sent: false,
        outcome: "failed",
        code: "PROVIDER_REJECTED",
        error: "MSG91 rejected the template request.",
        httpStatus: response.status,
        ...(providerCode ? { providerCode } : {}),
        ...(requestId ? { requestId } : {}),
      };
    }

    return {
      sent: false,
      outcome: "unknown",
      code: "INVALID_RESPONSE",
      error: "MSG91 acceptance could not be confirmed.",
      httpStatus: response.status,
      ...(requestId ? { requestId } : {}),
    };
  } catch {
    return {
      sent: false,
      outcome: "unknown",
      code: controller.signal.aborted ? "TIMEOUT" : "NETWORK_ERROR",
      error: "MSG91 request outcome is unknown; review MSG91 logs.",
    };
  } finally {
    clearTimeout(timeout);
  }
}

export function sendNewOrderWhatsApp(
  payload: AdminPayload,
): Promise<Msg91Result> {
  return sendTemplate(
    process.env.MSG91_ADMIN_WHATSAPP?.trim(),
    "krinay_new_order_admin",
    [
      payload.orderId,
      payload.customerName,
      payload.phone,
      payload.product,
      payload.amount,
      payload.paymentMethod,
      payload.address,
    ],
    ADMIN_NAMESPACE,
  );
}

export function sendCustomerOrderConfirmedWhatsApp(
  payload: CustomerPayload,
): Promise<Msg91Result> {
  return sendTemplate(
    payload.phone,
    "krinay_order_confirmation_customer",
    [
      payload.customerName,
      payload.orderId,
      payload.product,
      payload.color,
      payload.size,
      payload.quantity,
      payload.amount,
      payload.paymentMethod,
    ],
  );
}
