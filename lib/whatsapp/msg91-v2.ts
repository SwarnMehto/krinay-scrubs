import "server-only";

type OrderPayload = {
  orderId: string;
  customerName: string;
  phone: string;
  product: string;
  size: string;
  amount: number | string;
  paymentStatus: string;
};

type AdminPayload = OrderPayload & { color: string; embroidery: string };
type Template = "krinay_order_confirmed" | "krinay_new_order";

export type Msg91V2Result =
  | { sent: true; requestId: string; httpStatus: number }
  | {
      sent: false;
      outcome: "failed" | "unknown";
      code: string;
      error: string;
      providerCode?: string;
      requestId?: string;
      httpStatus?: number;
      responseBody?: string;
    };

const URL = "https://control.msg91.com/api/v5/whatsapp/whatsapp-outbound-message/bulk/";

function normalizeIndianNumber(value: string): string | null {
  if (!/^[+\d\s()-]+$/.test(value)) return null;
  const digits = value.replace(/\D/g, "");
  const national = digits.length === 12 && digits.startsWith("91") ? digits.slice(2) : digits;
  return /^[6-9]\d{9}$/.test(national) ? `91${national}` : null;
}

function fail(code: string, error: string): Msg91V2Result {
  return { sent: false, outcome: "failed", code, error };
}

function safeRequestId(value: unknown): string | undefined {
  return typeof value === "string" && /^[a-zA-Z0-9_-]{1,128}$/.test(value)
    ? value : undefined;
}

function providerCode(data: unknown, depth = 0): string | undefined {
  if (!data || typeof data !== "object" || depth > 3) return undefined;
  if (Array.isArray(data)) {
    for (const item of data) {
      const code = providerCode(item, depth + 1);
      if (code) return code;
    }
    return undefined;
  }
  const record = data as Record<string, unknown>;
  for (const key of ["code", "error_code", "errorCode"]) {
    if ((typeof record[key] === "number" || typeof record[key] === "string") &&
        /^\d{1,6}$/.test(String(record[key]))) return String(record[key]);
  }
  for (const key of ["error", "errors", "data"]) {
    const code = providerCode(record[key], depth + 1);
    if (code) return code;
  }
  return undefined;
}

function sanitizeBody(data: unknown, sensitive: string[]): string {
  const secrets = sensitive.filter(Boolean).sort((a, b) => b.length - a.length);
  const redactText = (value: string) => {
    let text = value;
    for (const secret of secrets) text = text.split(secret).join("[redacted]");
    return text
      .replace(/[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/gi, "[redacted]")
      .replace(/(?:\+?\d[\s().-]*){8,}/g, "[redacted]");
  };
  const redact = (value: unknown, depth: number): unknown => {
    if (depth > 20) return "[redacted]";
    if (typeof value === "string") return redactText(value);
    if (typeof value === "number" && String(value).replace(/\D/g, "").length >= 8) return "[redacted]";
    if (Array.isArray(value)) return value.map((item) => redact(item, depth + 1));
    if (value && typeof value === "object") {
      return Object.fromEntries(Object.entries(value).map(([key, item]) => [
        redactText(key),
        /auth|token|phone|mobile|recipient|address|customer|payment|integrated_number|^to$/i.test(key)
          ? "[redacted]" : redact(item, depth + 1),
      ]));
    }
    return value;
  };
  const text = JSON.stringify(redact(data, 0));
  return text.length > 8192 ? `${text.slice(0, 8192)}...[truncated]` : text;
}

export async function sendMsg91V2(
  recipient: string | undefined,
  template: string,
  values: Array<string | number>,
): Promise<Msg91V2Result> {
  const authKey = process.env.MSG91_AUTHKEY?.trim();
  const sender = process.env.MSG91_WHATSAPP_NUMBER?.trim();
  const language = process.env.MSG91_WHATSAPP_LANGUAGE?.trim();
  if (!authKey) return fail("CONFIG_AUTH", "MSG91_AUTHKEY missing");
  if (!sender || !normalizeIndianNumber(sender)) {
    return fail("CONFIG_SENDER", "MSG91_WHATSAPP_NUMBER must be a valid Indian WhatsApp number");
  }
  if (!language || !/^[a-z]{2,3}(?:_[A-Z]{2})?$/.test(language)) {
    return fail("CONFIG_LANGUAGE", "MSG91_WHATSAPP_LANGUAGE missing or invalid");
  }
  if (template !== "krinay_order_confirmed" && template !== "krinay_new_order") {
    return fail("INVALID_TEMPLATE", "Unrecognized WhatsApp template.");
  }
  if (!recipient || !normalizeIndianNumber(recipient)) {
    return fail("INVALID_RECIPIENT", "Recipient WhatsApp number missing or invalid");
  }
  const target = normalizeIndianNumber(recipient);
  const expected = template === "krinay_order_confirmed" ? 6 : 9;
  if (values.length !== expected || values.some((value) =>
    typeof value === "number" ? !Number.isFinite(value) : !value.trim())) {
    return fail("INVALID_TEMPLATE_VARIABLE", "Template variables are missing or invalid.");
  }
  const components = Object.fromEntries(values.map((value, index) => [
    `body_${index + 1}`, { type: "text", value: String(value) },
  ]));
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 10000);
  try {
    const response = await fetch(URL, {
      method: "POST",
      headers: { authkey: authKey, accept: "application/json", "content-type": "application/json" },
      body: JSON.stringify({
        integrated_number: normalizeIndianNumber(sender),
        content_type: "template",
        payload: {
          type: "template",
          messaging_product: "whatsapp",
          template: {
            name: template as Template,
            language: { code: language, policy: "deterministic" },
            to_and_components: [{ to: [target], components }],
          },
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
    const record = data && typeof data === "object" && !Array.isArray(data)
      ? data as Record<string, unknown> : null;
    const rawRequestId = safeRequestId(record?.request_id);
    const requestId = rawRequestId && ![authKey, sender, recipient, target, target?.slice(2)]
      .some((value) => value && rawRequestId.includes(value)) ? rawRequestId : undefined;
    const code = providerCode(data);
    const details = {
      httpStatus: response.status,
      ...(requestId ? { requestId } : {}),
      ...(code ? { providerCode: code } : {}),
      ...(raw ? { responseBody: data === null
        ? "[Non-JSON response omitted]"
        : sanitizeBody(data, [authKey, sender, recipient, target ?? "", ...values.map(String).filter((value) => value.length >= 4)]) } : {}),
    };
    if (!response.ok) {
      return {
        sent: false,
        outcome: response.status >= 500 || response.status === 408 ? "unknown" : "failed",
        code: `HTTP_${response.status}`,
        error: `MSG91 returned HTTP ${response.status}.`,
        ...details,
      };
    }
    if (record?.status === "success" && record.hasError === false &&
        (record.errors === null || record.errors === undefined) && requestId) {
      return { sent: true, requestId, httpStatus: response.status };
    }
    if (record && (record.hasError === true || record.status === "error" || record.status === "failed" ||
        (record.errors !== null && record.errors !== undefined))) {
      return { sent: false, outcome: "failed", code: "PROVIDER_REJECTED",
        error: "MSG91 rejected the template request.", ...details };
    }
    return { sent: false, outcome: "unknown", code: "INVALID_RESPONSE",
      error: "MSG91 acceptance could not be confirmed.", ...details };
  } catch {
    return { sent: false, outcome: "unknown", code: controller.signal.aborted ? "TIMEOUT" : "NETWORK_ERROR",
      error: "MSG91 request outcome is unknown; review MSG91 logs." };
  } finally {
    clearTimeout(timeout);
  }
}

export function sendCustomerV2(payload: OrderPayload): Promise<Msg91V2Result> {
  return sendMsg91V2(payload.phone, "krinay_order_confirmed", [
    payload.customerName, payload.orderId, payload.product, payload.size, payload.amount, payload.paymentStatus,
  ]);
}

export function sendAdminV2(payload: AdminPayload): Promise<Msg91V2Result> {
  return sendMsg91V2(process.env.MSG91_ADMIN_WHATSAPP?.trim(), "krinay_new_order", [
    payload.orderId, payload.customerName, payload.phone, payload.product, payload.size,
    payload.color, payload.embroidery, payload.amount, payload.paymentStatus,
  ]);
}
