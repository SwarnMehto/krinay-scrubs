import "server-only";

type WhatsAppOrderPayload = {
  orderId: string;
  customerName: string;
  phone: string;
  product: string;
  size: string;
  color: string;
  embroidery: boolean;
  amount: number | string;
  paymentStatus: string;
};

type CustomerOrderWhatsAppPayload = Omit<
  WhatsAppOrderPayload,
  "color" | "embroidery"
>;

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

const MSG91_TEMPLATE_NAMESPACE = "cb8d0aed_06fc_4666_a1da_8665eae9f946";
const MSG91_INTEGRATED_NUMBER = "919599443877";
const MSG91_URL =
  "https://api.msg91.com/api/v5/whatsapp/whatsapp-outbound-message/bulk/";
const MSG91_TIMEOUT_MS = 10000;

function normalizeIndianNumber(value: string): string | null {
  if (!/^[+\d\s()-]+$/.test(value)) return null;
  const digits = value.replace(/\D/g, "");
  const national = digits.length === 12 && digits.startsWith("91")
    ? digits.slice(2)
    : digits;
  return /^[6-9]\d{9}$/.test(national) ? `91${national}` : null;
}

function failure(
  code: string,
  error: string,
  outcome: "failed" | "unknown" = "failed",
  providerCode?: string,
): Msg91Result {
  return { sent: false, outcome, code, error, ...(providerCode ? { providerCode } : {}) };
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
    if ((typeof value === "number" || typeof value === "string") &&
        /^\d{1,6}$/.test(String(value))) return String(value);
  }
  for (const key of ["error", "errors", "data"]) {
    const code = getProviderCode(record[key], depth + 1);
    if (code) return code;
  }
  return undefined;
}

async function sendTemplate(
  recipient: string | undefined,
  recipientLabel: "admin" | "customer",
  templateName: string,
  namespace: string,
  values: Array<string | number>,
): Promise<Msg91Result> {
  const authKey = process.env.MSG91_AUTH_KEY?.trim();
  const sender = process.env.MSG91_WHATSAPP_NUMBER?.trim();
  if (!authKey) return failure("CONFIG_AUTH", "MSG91_AUTH_KEY missing");
  if (!sender) return failure("CONFIG_SENDER", "MSG91_WHATSAPP_NUMBER missing");
  const integratedNumber = normalizeIndianNumber(sender);
  if (!integratedNumber) {
    return failure("CONFIG_SENDER", "MSG91_WHATSAPP_NUMBER must be a valid Indian WhatsApp number");
  }
  if (integratedNumber !== MSG91_INTEGRATED_NUMBER) {
    return failure("CONFIG_SENDER", "MSG91_WHATSAPP_NUMBER does not match the approved integrated number");
  }
  if (!recipient) {
    return failure(
      "INVALID_RECIPIENT",
      recipientLabel === "admin" ? "KRINAY_ADMIN_WHATSAPP missing" : "Customer phone missing",
    );
  }
  const target = normalizeIndianNumber(recipient);
  if (!target) {
    return failure("INVALID_RECIPIENT", `Invalid ${recipientLabel} WhatsApp number`);
  }
  const invalidIndex = values.findIndex((value) =>
    typeof value === "number"
      ? !Number.isFinite(value)
      : typeof value !== "string" || !value.trim(),
  );
  if (invalidIndex !== -1) {
    return failure("INVALID_TEMPLATE_VARIABLE", `Template variable body_${invalidIndex + 1} is empty or invalid.`);
  }

  const components = Object.fromEntries(
    values.map((value, index) => [
      `body_${index + 1}`,
      { type: "text", value: String(value) },
    ]),
  );
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), MSG91_TIMEOUT_MS);
  try {
    const response = await fetch(MSG91_URL, {
      method: "POST",
      headers: { "Content-Type": "application/json", authkey: authKey },
      body: JSON.stringify({
        integrated_number: integratedNumber,
        content_type: "template",
        payload: {
          messaging_product: "whatsapp",
          type: "template",
          template: {
            name: templateName,
            language: { code: "en", policy: "deterministic" },
            namespace,
            to_and_components: [{ to: [target], components }],
          },
        },
      }),
      cache: "no-store",
      signal: controller.signal,
    });

    let data: unknown;
    try {
      data = await response.json();
    } catch {
      if (controller.signal.aborted) {
        return failure("TIMEOUT", "MSG91 request timed out; acceptance is unknown.", "unknown");
      }
      if (response.ok) {
        return { sent: false, outcome: "unknown", code: "INVALID_RESPONSE",
          error: "MSG91 returned an unrecognized response.", httpStatus: response.status };
      }
    }
    const providerCode = getProviderCode(data);
    const record = data && typeof data === "object" && !Array.isArray(data)
      ? data as Record<string, unknown> : null;
    const candidateId = record?.request_id;
    const requestId = typeof candidateId === "string" &&
      /^[a-zA-Z0-9_-]{1,128}$/.test(candidateId) &&
      ![authKey, sender, recipient, target, target.slice(2), ...values.map(String)]
        .some((value) => value.length >= 4 && candidateId.includes(value))
      ? candidateId : undefined;
    if (!response.ok) {
      const uncertain = response.status >= 500 || response.status === 408;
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

    if (!data || typeof data !== "object" || Array.isArray(data)) {
      return { sent: false, outcome: "unknown", code: "INVALID_RESPONSE",
        error: "MSG91 returned an unrecognized response.", httpStatus: response.status };
    }
    const result = data as Record<string, unknown>;
    if (result.status === "success" && result.hasError === false &&
        (result.errors === null || result.errors === undefined) &&
        requestId) {
      return { sent: true, requestId, httpStatus: response.status };
    }
    if (result.hasError === true || result.status === "error" || result.status === "failed" ||
        (result.errors !== null && result.errors !== undefined)) {
      return { sent: false, outcome: "failed", code: "PROVIDER_REJECTED",
        error: "MSG91 rejected the template request.", httpStatus: response.status,
        ...(providerCode ? { providerCode } : {}), ...(requestId ? { requestId } : {}) };
    }
    return { sent: false, outcome: "unknown", code: "INVALID_RESPONSE",
      error: "MSG91 acceptance could not be confirmed.", httpStatus: response.status,
      ...(requestId ? { requestId } : {}) };
  } catch {
    return controller.signal.aborted
      ? failure("TIMEOUT", "MSG91 request timed out; acceptance is unknown.", "unknown")
      : failure("NETWORK_ERROR", "MSG91 request failed; acceptance is unknown.", "unknown");
  } finally {
    clearTimeout(timeout);
  }
}

export function sendNewOrderWhatsApp(
  payload: WhatsAppOrderPayload,
): Promise<Msg91Result> {
  return sendTemplate(
    process.env.KRINAY_ADMIN_WHATSAPP?.trim(),
    "admin",
    "krinay_new_order",
    MSG91_TEMPLATE_NAMESPACE,
    [
      payload.orderId,
      payload.customerName,
      payload.phone,
      payload.product,
      payload.size,
      payload.color,
      payload.embroidery ? "Yes" : "No",
      payload.amount,
      payload.paymentStatus,
    ],
  );
}

export function sendCustomerOrderConfirmedWhatsApp(
  payload: CustomerOrderWhatsAppPayload,
): Promise<Msg91Result> {
  return sendTemplate(
    payload.phone,
    "customer",
    "krinay_order_confirmed",
    MSG91_TEMPLATE_NAMESPACE,
    [
      payload.customerName,
      payload.orderId,
      payload.product,
      payload.size,
      payload.amount,
      payload.paymentStatus,
    ],
  );
}
