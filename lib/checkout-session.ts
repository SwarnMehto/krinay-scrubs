const STORAGE_KEY = "krinay_checkout_attempt";

export async function getCheckoutAttemptKey(body: string): Promise<string> {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(body));
  const fingerprint = Array.from(new Uint8Array(digest), (byte) =>
    byte.toString(16).padStart(2, "0"),
  ).join("");
  const stored = sessionStorage.getItem(STORAGE_KEY);
  if (stored) {
    const attempt: unknown = JSON.parse(stored);
    if (
      !attempt ||
      typeof attempt !== "object" ||
      !("key" in attempt) ||
      typeof attempt.key !== "string" ||
      !("fingerprint" in attempt) ||
      typeof attempt.fingerprint !== "string"
    ) {
      throw new Error("Cannot safely resume this checkout. Please contact support.");
    }
    if (attempt.fingerprint !== fingerprint) {
      throw new Error("A previous checkout may still be processing. Restore its details or contact support before placing another order.");
    }
    return attempt.key;
  }
  const key = crypto.randomUUID();
  sessionStorage.setItem(STORAGE_KEY, JSON.stringify({ key, fingerprint }));
  return key;
}

export function clearCheckoutAttempt() {
  sessionStorage.removeItem(STORAGE_KEY);
}
