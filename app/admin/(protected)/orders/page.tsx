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
  inventoryDeducted: boolean;
  selectedShippingProvider: Provider | "";
  bookingStatus: string;
  reconciliationStatus: string;
  quotes: Record<Provider, Quote | null>;
  activeShippingProvider: string;
  shiprocketOrderId: string;
  shiprocketShipmentId: string;
  shiprocketAutoSyncEligible: boolean;
  createdAt: string;
  shiprocketSync: {
    status: "not_started" | "processing" | "synced" | "failed" | "unknown";
    errorCode: string;
  };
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
  const [shiprocketSyncEnabled, setShiprocketSyncEnabled] = useState(false);
  const [novemberCandidates, setNovemberCandidates] = useState<Array<{
    id: string;
    orderNumber: string;
    customerName: string;
    createdAt: string;
  }> | null>(null);
  const [loading, setLoading] = useState(true);
  const [processingId, setProcessingId] = useState("");
  const [message, setMessage] = useState("");
  const [verification, setVerification] = useState<Record<string, {
    status: "found" | "not_found" | "verification_failed";
    errorCode?: string;
  }>>({});
  const [verifyingNovember, setVerifyingNovember] = useState(false);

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
      setShiprocketSyncEnabled(data.shiprocketSyncEnabled === true);
      setNovemberCandidates(data.novemberShiprocketCandidates);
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
    if (!window.confirm(`Select ${provider} for this order? This selection cannot be changed here.${provider === "shiprocket" ? " If enabled and eligible, Shiprocket order creation runs automatically." : " No shipment will be booked."}`)) return;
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

  async function syncShiprocket(orderId: string) {
    if (!window.confirm("Create this order in Shiprocket? Confirm account automation is disabled before continuing.")) return;
    setProcessingId(orderId);
    setMessage("");
    try {
      const response = await fetch("/api/admin/shipping", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "sync-shiprocket", orderId }),
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.message || "Shiprocket sync failed.");
      setMessage(data.message);
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Shiprocket sync failed.");
    } finally {
      await load();
      setProcessingId("");
    }
  }

  async function verifyNovember() {
    if (!novemberCandidates) return;
    setVerifyingNovember(true);
    setMessage("");
    setVerification({});
    try {
      for (const candidate of novemberCandidates) {
        try {
          const response = await fetch("/api/admin/shipping", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ action: "verify-november", orderId: candidate.id }),
          });
          const data = await response.json();
          const status = response.ok && (data.status === "found" || data.status === "not_found")
            ? data.status : "verification_failed";
          const errorCode = status === "verification_failed" && typeof data.errorCode === "string" &&
            /^(MISSING_SHIPROCKET_API_EMAIL|MISSING_SHIPROCKET_API_PASSWORD|TIMEOUT|VERIFICATION_FAILED|AUTH_HTTP_\d{3}|PROVIDER_HTTP_\d{3})$/.test(data.errorCode)
            ? data.errorCode : undefined;
          setVerification((previous) => ({ ...previous, [candidate.id]: { status, errorCode } }));
        } catch {
          setVerification((previous) => ({ ...previous, [candidate.id]: { status: "verification_failed" } }));
        }
      }
    } finally {
      setVerifyingNovember(false);
    }
  }

  return (
    <main className="min-h-screen bg-slate-50 p-6">
      <div className="mx-auto max-w-6xl">
        <h1 className="text-2xl font-black text-slate-950">Order Shipping</h1>
        <p className="mt-2 text-sm text-slate-600">Quotes and AWB/pickup booking are not connected. When enabled, eligible new orders are assigned to Shiprocket automatically.</p>
        {novemberCandidates !== null && (
          <div className="mt-4 rounded-xl border border-amber-300 bg-amber-50 p-4 text-sm text-amber-900">
            <p>November 2026: {novemberCandidates.length} locally eligible candidates without recorded Shiprocket activity.
              Verify these against Shiprocket before considering backfill. Results are temporary and can become stale; order creation remains blocked.</p>
            <button
              type="button"
              onClick={() => void verifyNovember()}
              disabled={verifyingNovember || novemberCandidates.length === 0}
              className="mt-3 rounded-xl bg-[#922424] px-4 py-2 font-black text-white disabled:cursor-not-allowed disabled:opacity-50"
            >
              {verifyingNovember ? "VERIFYING..." : "VERIFY NOVEMBER ORDERS"}
            </button>
            <ul className="mt-3 space-y-2">
              {novemberCandidates.map((candidate) => (
                <li key={candidate.id}>
                  {candidate.orderNumber} — {candidate.customerName} — {new Date(candidate.createdAt).toLocaleString("en-IN", { timeZone: "Asia/Kolkata" })} IST — {
                    verification[candidate.id]?.status === "found" ? "FOUND" :
                      verification[candidate.id]?.status === "not_found" ? "NOT FOUND" :
                        verification[candidate.id]?.status === "verification_failed"
                          ? `VERIFICATION FAILED${verification[candidate.id].errorCode ? ` (${verification[candidate.id].errorCode})` : ""}`
                          : "Not verified"
                  }
                </li>
              ))}
            </ul>
          </div>
        )}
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
                  <p><strong>Shiprocket sync:</strong> {order.shiprocketSync.status}
                    {order.shiprocketSync.errorCode ? ` (${order.shiprocketSync.errorCode})` : ""}
                  </p>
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
                    const createdAt = new Date(order.createdAt).getTime();
                    const novemberBackfillBlocked = !order.shiprocketAutoSyncEligible &&
                      createdAt >= Date.parse("2026-10-31T18:30:00Z") &&
                      createdAt < Date.parse("2026-11-30T18:30:00Z");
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
                        {provider === "shiprocket" && order.selectedShippingProvider === "shiprocket" && (
                          <div className="mt-3">
                            {!shiprocketSyncEnabled && <p>Shiprocket sync is disabled pending account verification.</p>}
                            {novemberBackfillBlocked && <p>November backfill is blocked pending authoritative reconciliation.</p>}
                            {order.shiprocketSync.status === "unknown" && (
                              <p>Reconcile with Shiprocket before any retry.</p>
                            )}
                            {order.shiprocketSync.status === "failed" && (
                              <p>Authentication failed before order creation. Check credentials before retrying.</p>
                            )}
                            {order.shiprocketSync.status === "processing" && (
                              <p>Sync in progress. If it remains here, reconcile with Shiprocket before retrying.</p>
                            )}
                            <button
                              type="button"
                              disabled={!shiprocketSyncEnabled || novemberBackfillBlocked || processingId === order.id ||
                                !["not_started", "failed"].includes(order.shiprocketSync.status) || legacyActivity ||
                                order.bookingStatus !== "not_started" || !order.inventoryDeducted ||
                                !["confirmed", "processing"].includes(order.orderStatus) ||
                                !((order.paymentMethod === "cod" && order.paymentStatus === "cod_pending") ||
                                  (order.paymentMethod === "prepaid" && order.paymentStatus === "paid"))}
                              onClick={() => void syncShiprocket(order.id)}
                              className="mt-2 rounded-xl bg-[#922424] px-4 py-2 font-black text-white disabled:cursor-not-allowed disabled:opacity-50"
                            >
                              SYNC TO SHIPROCKET
                            </button>
                          </div>
                        )}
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
