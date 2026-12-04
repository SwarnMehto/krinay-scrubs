
import "server-only";

import {
  sendNewOrderWhatsApp,
  sendCustomerOrderConfirmedWhatsApp,
  type Msg91Result,
} from "@/lib/whatsapp/msg91";

// Backward-compatible result type
export type Msg91V2Result = Msg91Result;

// New canonical functions
export {
  sendNewOrderWhatsApp,
  sendCustomerOrderConfirmedWhatsApp,
};

/**
 * Legacy function disabled.
 * Old templates are no longer used.
 * Use sendCustomerOrderConfirmedWhatsApp() or
 * sendNewOrderWhatsApp() instead.
 */
export async function sendMsg91V2(
  _recipient: string | undefined,
  template: string,
  _values: Array<string | number>,
): Promise<Msg91V2Result> {
  return {
    sent: false,
    outcome: "failed",
    code: "LEGACY_FUNCTION_DISABLED",
    error: `Legacy MSG91 template "${template}" is disabled. Use the new typed notification functions.`,
  };
}

/**
 * Legacy customer function disabled.
 * Update callers to use sendCustomerOrderConfirmedWhatsApp().
 */
export async function sendCustomerV2(
  _payload: unknown,
): Promise<Msg91V2Result> {
  return {
    sent: false,
    outcome: "failed",
    code: "LEGACY_FUNCTION_DISABLED",
    error:
      "sendCustomerV2 is deprecated. Use sendCustomerOrderConfirmedWhatsApp() from msg91.ts.",
  };
}

/**
 * Legacy admin function disabled.
 * Update callers to use sendNewOrderWhatsApp().
 */
export async function sendAdminV2(
  _payload: unknown,
): Promise<Msg91V2Result> {
  return {
    sent: false,
    outcome: "failed",
    code: "LEGACY_FUNCTION_DISABLED",
    error:
      "sendAdminV2 is deprecated. Use sendNewOrderWhatsApp() from msg91.ts.",
  };
}
