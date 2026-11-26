"use client";

import { useCallback, useEffect, useState } from "react";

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
  delhivery: {
    awb: string;
    status: string;
    labelUrl: string;
    labelStatus: string;
    pickupRequestId: string;
    pickupStatus: string;
    operationStatus: string;
    lastError: string;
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

  async function readyToPickup(orderId: string) {
    if (!window.confirm("Create the Delhivery shipment and AWB for this order?")) return;
    setProcessingId(orderId);
    setMessage("");
    try {
      const response = await fetch("/api/admin/shipping", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ orderId }),
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.message || "Shipment creation failed.");
      setMessage(data.message || "Shipment request completed.");
      await load();
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Shipment creation failed.");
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
                    <button
                      type="button"
                      disabled={order.orderStatus === "cancelled" || Boolean(order.delhivery.awb) || processingId === order.id}
                      onClick={() => void readyToPickup(order.id)}
                      className="rounded-xl bg-[#922424] px-4 py-2 text-sm font-black text-white disabled:cursor-not-allowed disabled:opacity-50"
                    >
                      {processingId === order.id ? "Processing..." : order.orderStatus === "cancelled" ? "CANCELLED" : "READY TO PICKUP"}
                    </button>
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
                  <p><strong>AWB:</strong> {order.delhivery.awb || "Not created"}</p>
                  <p><strong>Delhivery status:</strong> {order.delhivery.status}</p>
                  <p><strong>Pickup:</strong> {order.delhivery.pickupStatus}</p>
                  <p><strong>Label:</strong> {order.delhivery.labelStatus}</p>
                  <p><strong>Total:</strong> ₹{order.pricing.total}</p>
                  <p><strong>Shipping:</strong> ₹{order.pricing.shippingCharge}</p>
                  {(order.pricing.codCharge ?? 0) > 0 && <p><strong>COD handling:</strong> ₹{order.pricing.codCharge}</p>}
                </div>
                {order.delhivery.lastError && (
                  <p className="mt-3 text-xs font-bold text-amber-700">{order.delhivery.lastError}</p>
                )}
              </article>
            ))}
          </div>
        )}
      </div>
    </main>
  );
}
