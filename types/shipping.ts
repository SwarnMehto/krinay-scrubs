export type ShippingProvider = "shiprocket" | "delhivery";

export type ShippingQuote = {
  serviceability: "unknown" | "serviceable" | "unserviceable";
  amount: number | null;
  currency: string;
  estimatedDelivery: string;
  source: string;
  quotedAt: Date | null;
  expiresAt: Date | null;
  approximate: boolean;
};

export type ShippingCheck<T> =
  | { available: true; value: T; source: string; observedAt: Date }
  | { available: false; reason: string };

export interface ShippingProviderReader {
  checkServiceability(orderId: string): Promise<ShippingCheck<boolean>>;
  estimateRate(orderId: string): Promise<ShippingCheck<{ amount: number; currency: string; approximate: boolean }>>;
  estimateDelivery(orderId: string): Promise<ShippingCheck<string>>;
  getBookingStatus(orderId: string): Promise<ShippingCheck<string>>;
  getTracking(orderId: string): Promise<ShippingCheck<{ status: string; trackingUrl: string }>>;
}
