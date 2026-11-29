"use client";

import { useCallback, useEffect, useState } from "react";

type Provider = "shiprocket" | "delhivery";
type Quote = {
  serviceability: "unknown" | "serviceable" | "unserviceable";
  amount: number | null;
  currency: string;
  estimatedDelivery: string;
  source: string;
  quotedAt: string | null;
  expiresAt: string | null;
  approximate: boolean;
};

type ShippingOrder = {
  id: string;
  orderNumber: string;
  customer: {
    fullName: string;
    phone: string;
    addressLine1: string;
    addressLine2?: string;
    city: string;
    state: string;
    pinCode: string;
  };
  items: Array<{ name: string; quantity: number; size: string; color: string }>;
  pricing: { total: number; shippingCharge: number; codCharge?: number };
  paymentMethod: "cod" | "prepaid";
  paymentStatus: string;
  orderStatus: string;
  selectedShippingProvider: Provider | "";
  bookingStatus: string;
  reconciliationStatus: string;
  quotes: Record<Provider, Quote | null>;
  activeShippingProvider: string;
  shiprocketOrderId: string;
  shiprocketShipmentId: string;
  awbCode: string;
  courierName: string;
  delhivery: {
    shipmentRef: string;
    awb: string;
    status: string;
    labelUrl: string;
    labelStatus: string;
    pickupRequestId: string;
    pickupStatus: string;
    operationStatus: string;
  };
};

export default function AdminOrdersShippingPage() {
  const [orders, setOrders] = useState<ShippingOrder[]>([]);
  const [configuration, setConfiguration] = useState<{ configured: boolean; missing: string[] }>();
  const [loading, setLoading] = useState(true);
  const [processingId, setProcessingId] = useState("");
  const [message, setMessage] = useState("");

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const response = await fetch("/api/admin/shipping", { cache: "no-store" });
      const data = await response.json();
      if (response.status === 401) {
        window.location.href = "/admin/login";
        return;
      }
      if (!response.ok) throw new Error(data.message || "Unable to load orders.");
      setOrders(data.orders ?? []);
      setConfiguration(data.delhivery);
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Unable to load orders.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  async function selectProvider(orderId: string, provider: Provider) {
    if (!window.confirm(`Select ${provider} for this order? This selection cannot be changed here. No shipment will be booked.`)) return;
    setProcessingId(orderId);
    setMessage("");
    try {
      const response = await fetch("/api/admin/shipping", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "select", orderId, provider }),
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.message || "Provider selection failed.");
      setMessage(data.message || "Provider selected.");
      await load();
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Provider selection failed.");
    } finally {
      setProcessingId("");
    }
  }

  async function cancelOrder(orderId: string) {
    if (!window.confirm("Cancel this order and restore its reserved stock?")) return;
    setProcessingId(orderId);
    setMessage("");
    try {
      const response = await fetch(
        `/api/admin/orders/${encodeURIComponent(orderId)}/cancel`,
        { method: "POST" },
      );
      const data = await response.json();
      if (!response.ok) throw new Error(data.message || "Order cancellation failed.");
      setMessage(data.alreadyCancelled ? "Order was already cancelled." : "Order cancelled and stock restored.");
      await load();
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Order cancellation failed.");
    } finally {
      setProcessingId("");
    }
  }

  return (
    <main className="min-h-screen bg-slate-50 p-6">
      <div className="mx-auto max-w-6xl">
        <h1 className="text-2xl font-black text-slate-950">Order Shipping</h1>
        <p className="mt-2 text-sm text-slate-600">Quotes and shipment booking are not connected yet. Selecting a provider does not create a shipment.</p>
        {configuration && !configuration.configured && (
          <div className="mt-4 rounded-xl border border-amber-300 bg-amber-50 p-4 text-sm text-amber-900">
            Delhivery is blocked until configuration is supplied: {configuration.missing.join(", ")}
          </div>
        )}
        {message && <p className="mt-4 text-sm font-bold text-[#922424]" role="alert">{message}</p>}
        {loading ? (
          <p className="mt-6 text-sm text-slate-500">Loading orders...</p>
        ) : (
          <div className="mt-6 space-y-4">
            {orders.map((order) => (
              <article key={order.id} className="rounded-2xl border border-slate-200 bg-white p-5">
                <div className="flex flex-wrap items-start justify-between gap-4">
                  <div>
                    <p className="font-black text-slate-950">{order.orderNumber}</p>
                    <p className="text-sm text-slate-600">{order.customer.fullName} · {order.customer.phone}</p>
                    <p className="mt-1 text-sm text-slate-600">
                      {order.customer.addressLine1} {order.customer.addressLine2}, {order.customer.city}, {order.customer.state} - {order.customer.pinCode}
                    </p>
                  </div>
                  <div className="flex flex-wrap gap-2">
                    {order.orderStatus !== "cancelled" &&
                      !["shipped", "out_for_delivery", "delivered", "returned"].includes(order.orderStatus) &&
                      ((order.paymentMethod === "cod" &&
                        order.paymentStatus !== "paid") ||
                        order.paymentStatus === "refunded") && (
                        <button
                          type="button"
                          disabled={processingId === order.id}
                          onClick={() => void cancelOrder(order.id)}
                          className="rounded-xl border border-red-300 px-4 py-2 text-sm font-black text-red-700 disabled:cursor-not-allowed disabled:opacity-50"
                        >
                          CANCEL ORDER
                        </button>
                      )}
                  </div>
                </div>
                <div className="mt-4 grid gap-3 text-sm text-slate-700 md:grid-cols-3">
                  <p><strong>Payment:</strong> {order.paymentMethod} / {order.paymentStatus}</p>
                  <p><strong>Order status:</strong> {order.orderStatus}</p>
                  <p><strong>Selected provider:</strong> {order.selectedShippingProvider || "Not selected"}</p>
                  <p><strong>Booking:</strong> {order.bookingStatus}</p>
                  <p><strong>Reconciliation:</strong> {order.reconciliationStatus}</p>
                  <p><strong>Shiprocket AWB:</strong> {order.awbCode || "Not assigned"}</p>
                  <p><strong>AWB:</strong> {order.delhivery.awb || "Not created"}</p>
                  <p><strong>Delhivery status:</strong> {order.delhivery.status}</p>
                  <p><strong>Pickup:</strong> {order.delhivery.pickupStatus}</p>
                  <p><strong>Label:</strong> {order.delhivery.labelStatus}</p>
                  <p><strong>Total:</strong> ₹{order.pricing.total}</p>
                  <p><strong>Shipping:</strong> ₹{order.pricing.shippingCharge}</p>
                  {(order.pricing.codCharge ?? 0) > 0 && <p><strong>COD handling:</strong> ₹{order.pricing.codCharge}</p>}
                </div>
                <div className="mt-4 grid gap-3 md:grid-cols-2">
                  {(["shiprocket", "delhivery"] as const).map((provider) => {
                    const quote = order.quotes[provider];
                    const timestamp = quote?.quotedAt ? new Date(quote.quotedAt) : null;
                    const expiresAt = quote?.expiresAt ? new Date(quote.expiresAt) : null;
                    const expired = Boolean(expiresAt && !Number.isNaN(expiresAt.getTime()) && expiresAt.getTime() <= Date.now());
                    const legacyActivity = Boolean(
                      order.activeShippingProvider || order.shiprocketOrderId ||
                      order.shiprocketShipmentId || order.awbCode ||
                      order.delhivery.shipmentRef || order.delhivery.awb ||
                      order.delhivery.pickupRequestId ||
                      order.delhivery.operationStatus !== "idle",
                    );
                    return (
                      <section key={provider} className="rounded-xl border border-slate-200 p-4 text-sm">
                        <h2 className="font-black">{provider === "shiprocket" ? "Shiprocket" : "Delhivery"}</h2>
                        <p>Quote status: {!quote ? "Unavailable" : expired ? "Expired" : quote.approximate ? "Approximate" : "Available"}</p>
                        <p>Serviceability: {quote?.serviceability === "serviceable" ? "Serviceable" : quote?.serviceability === "unserviceable" ? "Not serviceable" : "Unavailable"}</p>
                        <p>Estimated charges: {quote?.amount != null ? `${quote.currency} ${quote.amount}${quote.approximate ? " (approximate)" : ""}` : "Unavailable"}</p>
                        <p>Estimated delivery: {quote?.estimatedDelivery || "Unavailable"}</p>
                        <p>Source: {quote?.source || "Unavailable"}</p>
                        <p>Quoted: {timestamp && !Number.isNaN(timestamp.getTime()) ? timestamp.toLocaleString() : "Unavailable"}</p>
                        <button
                          type="button"
                          disabled={processingId === order.id || Boolean(order.selectedShippingProvider) || legacyActivity || order.orderStatus === "cancelled"}
                          onClick={() => void selectProvider(order.id, provider)}
                          className="mt-3 rounded-xl bg-[#922424] px-4 py-2 font-black text-white disabled:cursor-not-allowed disabled:opacity-50"
                        >
                          {order.selectedShippingProvider === provider ? "SELECTED" : "SELECT PROVIDER"}
                        </button>
                      </section>
                    );
                  })}
                </div>
              </article>
            ))}
          </div>
        )}
      </div>
    </main>
  );
}
