import "server-only";

import { claimShiprocketSync, finishShiprocketSync } from "@/lib/shipping-booking";
import { ShiprocketRequestError, syncOrderToShiprocket } from "@/lib/shiprocket";

export async function runShiprocketOrderSync(orderId: string, automatic = false) {
  if (process.env.SHIPROCKET_ADMIN_SYNC_ENABLED !== "true") {
    return { status: "disabled", message: "Shiprocket sync is disabled pending account verification." } as const;
  }
  if (!process.env.SHIPROCKET_API_EMAIL?.trim() || !process.env.SHIPROCKET_API_PASSWORD?.trim() ||
      !process.env.SHIPROCKET_PICKUP_LOCATION?.trim()) {
    return { status: "disabled", message: "Shiprocket configuration is incomplete." } as const;
  }
  const claim = await claimShiprocketSync(orderId, automatic);
  if (!claim) {
    return { status: "unavailable", message: "Sync unavailable: check eligibility, provider selection, existing activity and November backfill restrictions." } as const;
  }

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 15000);
  let errorCode = "";
  let result: Awaited<ReturnType<typeof syncOrderToShiprocket>> | undefined;
  try {
    result = await syncOrderToShiprocket(claim.order, controller.signal);
    if (result.awbCode) errorCode = "UNEXPECTED_AWB";
  } catch (error) {
    errorCode = controller.signal.aborted
      ? "TIMEOUT"
      : error instanceof ShiprocketRequestError
        ? `PROVIDER_HTTP_${error.status}`
        : "OUTCOME_UNKNOWN";
  } finally {
    clearTimeout(timeout);
  }
  const status = errorCode ? "unknown" : "synced";
  const completed = await finishShiprocketSync(orderId, claim.token, status, errorCode, result);
  if (completed.matchedCount !== 1) {
    throw new Error("Unable to persist Shiprocket sync outcome.");
  }
  if (errorCode) {
    return {
      status,
      errorCode,
      message: errorCode === "UNEXPECTED_AWB"
        ? "Shiprocket returned an unexpected AWB. Stop and reconcile the provider account."
        : "Shiprocket sync could not be confirmed. Reconcile with Shiprocket before any retry.",
    } as const;
  }
  return { status, message: "Shiprocket order synced; no AWB or pickup was requested by Krinay." } as const;
}

export async function safelyRunAutomaticShiprocketSync(orderId: string) {
  try {
    return await runShiprocketOrderSync(orderId, true);
  } catch {
    console.error("[SHIPROCKET_AUTOMATIC_SYNC_ERROR] Check the order's sync state before retrying.");
    return { status: "unknown", message: "Shiprocket sync could not be confirmed; reconcile before retrying." } as const;
  }
}
