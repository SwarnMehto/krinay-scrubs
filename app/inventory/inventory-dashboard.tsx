"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { getScrubCollection, products } from "@/data/products";
import { useInventory } from "@/context/InventoryContext";
import type { StockChange } from "@/lib/inventory-owner-stock";

type Draft = Omit<StockChange, "stock"> & { value: string };
type History = {
  _id: string; productName: string; color: string; part: string; size: string;
  previousStock: number | null; newStock: number; actor: string; createdAt: string;
};

const activeProducts = products.filter((product) => product.inStock && product.colors[0]);
const categories = ["Women's Scrubs", "Men's Scrubs", "Classic V-Neck", "Athletic", "Lab Coats"];
const keyOf = (productId: string, color: string, part: string, size: string) =>
  JSON.stringify([productId, color, part, size]);
const inputClass = "rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm focus:border-[#922424] focus:outline-none";
const buttonClass = "rounded-xl bg-[#922424] px-5 py-3 text-sm font-bold text-white transition hover:bg-[#761b1b] disabled:opacity-50";

export default function InventoryDashboard() {
  const { inventory, status } = useInventory();
  const [search, setSearch] = useState("");
  const [category, setCategory] = useState("");
  const [color, setColor] = useState("");
  const [authenticated, setAuthenticated] = useState(false);
  const [email, setEmail] = useState("");
  const [otp, setOtp] = useState("");
  const [otpSent, setOtpSent] = useState(false);
  const [cooldown, setCooldown] = useState(0);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [drafts, setDrafts] = useState<Record<string, Draft>>({});
  const [history, setHistory] = useState<History[]>([]);
  const [historyError, setHistoryError] = useState("");
  const colors = useMemo(() => [...new Set(activeProducts.map((product) => product.colors[0]))].sort(), []);
  const filtered = activeProducts.filter((product) => {
    const matchesCategory = !category ||
      (category === "Women's Scrubs" && product.productType === "scrub" && product.gender === "Women") ||
      (category === "Men's Scrubs" && product.productType === "scrub" && product.gender === "Men") ||
      (category === "Classic V-Neck" && getScrubCollection(product) === "classic") ||
      (category === "Athletic" && getScrubCollection(product) === "athletic") ||
      (category === "Lab Coats" && product.productType === "lab-coat");
    return matchesCategory && (!color || product.colors[0] === color) &&
      `${product.name} ${product.colors[0]}`.toLowerCase().includes(search.trim().toLowerCase());
  });

  const loadHistory = useCallback(async () => {
    try {
      const response = await fetch("/api/inventory-owner/stock", { cache: "no-store" });
      if (!response.ok) throw new Error("Unable to load change history.");
      const data = await response.json();
      setHistory(data.changes);
      setHistoryError("");
    } catch {
      setHistoryError("Unable to load change history.");
    }
  }, []);

  useEffect(() => {
    let active = true;
    fetch("/api/inventory-owner/auth", { cache: "no-store" })
      .then(async (response) => {
        if (!response.ok) throw new Error("Owner login is unavailable.");
        return response.json();
      })
      .then((data) => { if (active && data.authenticated) { setAuthenticated(true); void loadHistory(); } })
      .catch(() => { if (active) setMessage("Owner login is unavailable. Public inventory remains accessible."); });
    return () => { active = false; };
  }, [loadHistory]);

  useEffect(() => {
    if (cooldown <= 0) return;
    const timer = setTimeout(() => setCooldown((value) => value - 1), 1000);
    return () => clearTimeout(timer);
  }, [cooldown]);

  async function auth(action: "request" | "verify" | "logout") {
    setBusy(true);
    setMessage("");
    try {
      const response = await fetch("/api/inventory-owner/auth", {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action, email, otp }),
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.message);
      setMessage(data.message);
      if (action === "request") { setOtpSent(true); setCooldown(60); setOtp(""); }
      if (action === "verify") { setAuthenticated(true); setOtp(""); void loadHistory(); }
      if (action === "logout") { setAuthenticated(false); setOtpSent(false); setDrafts({}); setHistory([]); }
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Unable to complete login.");
    } finally { setBusy(false); }
  }

  async function save() {
    const entries = Object.values(drafts);
    const changes: StockChange[] = [];
    for (const draft of entries) {
      if (!/^\d+$/.test(draft.value) || !Number.isSafeInteger(Number(draft.value))) {
        setMessage("Enter a non-negative whole number for each changed size.");
        return;
      }
      const stock = Number(draft.value);
      if (stock !== draft.previousStock) {
        changes.push({
          productId: draft.productId, color: draft.color, part: draft.part,
          size: draft.size, previousStock: draft.previousStock, stock,
        });
      }
    }
    if (!changes.length) { setMessage("There are no changes to save."); return; }
    if (!window.confirm(`Save ${changes.length} stock change${changes.length === 1 ? "" : "s"}?`)) return;
    setBusy(true);
    setMessage("");
    try {
      const response = await fetch("/api/inventory-owner/stock", {
        method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ changes }),
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.message);
      setDrafts({});
      setMessage(data.message);
      window.dispatchEvent(new Event("inventory-updated"));
      void loadHistory();
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Unable to save inventory.");
    } finally { setBusy(false); }
  }

  return (
    <main className="min-h-screen bg-[#fffafa]">
      <div className="mx-auto max-w-7xl px-4 py-12 sm:px-6 lg:px-8">
        <header className="border-b border-[#eadada] pb-8">
          <p className="text-xs font-black uppercase tracking-[0.2em] text-[#922424]">Krinay Scrubs</p>
          <h1 className="mt-3 text-4xl font-black text-slate-950">Inventory Dashboard</h1>
          <p className="mt-3 max-w-2xl text-sm leading-6 text-slate-600">Browse live stock by product, colour and size. Low stock means 1–5 pieces; unconfigured sizes have no recorded stock.</p>
        </header>
        <section className="mt-6 rounded-2xl border border-[#eadada] bg-white p-5 shadow-sm" aria-label="Owner access">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div><h2 className="text-lg font-bold text-slate-900">Owner access</h2><p className="text-sm text-slate-600">{authenticated ? "Stock editing is enabled for this session." : "Sign in with a one-time email code to manage stock."}</p></div>
            {authenticated && <button className={buttonClass} disabled={busy} onClick={() => void auth("logout")}>Sign out</button>}
          </div>
          {!authenticated && <div className="mt-4 flex flex-wrap items-end gap-3">
            <label className="flex flex-col gap-1 text-sm font-semibold">Owner email<input className={inputClass} type="email" autoComplete="email" value={email} onChange={(event) => setEmail(event.target.value)} /></label>
            <button type="button" className={buttonClass} disabled={busy || cooldown > 0 || !email} onClick={() => void auth("request")}>{cooldown ? `Resend in ${cooldown}s` : otpSent ? "Resend code" : "Send code"}</button>
            {otpSent && <><label className="flex flex-col gap-1 text-sm font-semibold">One-time code<input className={inputClass} inputMode="numeric" autoComplete="one-time-code" maxLength={6} value={otp} onChange={(event) => setOtp(event.target.value)} /></label><button type="button" className={buttonClass} disabled={busy || !/^\d{6}$/.test(otp)} onClick={() => void auth("verify")}>Verify code</button></>}
          </div>}
          {message && <p role="status" className="mt-4 text-sm font-semibold text-[#922424]">{message}</p>}
        </section>
        <div className="mt-8 grid gap-3 sm:grid-cols-3">
          <label className="flex flex-col gap-1 text-sm font-semibold">Search<input className={inputClass} placeholder="Product or colour" value={search} onChange={(event) => setSearch(event.target.value)} /></label>
          <label className="flex flex-col gap-1 text-sm font-semibold">Category<select className={inputClass} value={category} onChange={(event) => setCategory(event.target.value)}><option value="">All categories</option>{categories.map((item) => <option key={item}>{item}</option>)}</select></label>
          <label className="flex flex-col gap-1 text-sm font-semibold">Colour<select className={inputClass} value={color} onChange={(event) => setColor(event.target.value)}><option value="">All colours</option>{colors.map((item) => <option key={item}>{item}</option>)}</select></label>
        </div>
        {authenticated && <div className="mt-6 flex items-center justify-between gap-4"><p className="text-sm text-slate-600">{Object.keys(drafts).length} edited sizes</p><button className={buttonClass} disabled={busy || !Object.keys(drafts).length} onClick={() => void save()}>Save Changes</button></div>}
        {status === "loading" ? <p className="mt-8" role="status">Loading live inventory...</p> : status === "error" ? <p className="mt-8 text-red-700" role="alert">Live inventory is unavailable. Please try again later.</p> : filtered.length === 0 ? <p className="mt-8 text-slate-600">No products match these filters.</p> :
          <div className="mt-6 grid gap-5 lg:grid-cols-2">{filtered.map((product) => {
            const productColor = product.colors[0];
            const record = inventory.find((item) => item.productId === product.id && item.color === productColor);
            const parts: ("top" | "bottom")[] = product.productType === "lab-coat" ? ["top"] : ["top", "bottom"];
            return <article key={product.id} className="rounded-2xl border border-[#eadada] bg-white p-5 shadow-sm">
              <h2 className="font-bold text-slate-950">{product.name}</h2>
              <p className="mt-1 text-sm text-slate-600">{productColor} · {product.productType === "lab-coat" ? "Lab Coats" : `${product.gender}'s Scrubs · ${getScrubCollection(product) === "classic" ? "Classic V-Neck" : "Athletic"}`}</p>
              {parts.map((part) => {
                const sizes = product.productType === "lab-coat" ? product.sizes : part === "top" ? (product.topSizes?.length ? product.topSizes : product.sizes) : (product.bottomSizes?.length ? product.bottomSizes : product.sizes);
                return <div key={part} className="mt-5"><h3 className="text-sm font-bold text-slate-800">{product.productType === "lab-coat" ? "Lab coat" : part === "top" ? "Top" : "Bottom"}</h3>
                  <div className="mt-2 grid grid-cols-2 gap-2 sm:grid-cols-3">{sizes.map((size) => {
                    const stock = (part === "top" ? record?.topStock : record?.bottomStock)?.find((item) => item.size === size)?.stock ?? null;
                    const key = keyOf(product.id, productColor, part, size);
                    const label = stock === null ? "Not configured" : stock === 0 ? "Out of Stock" : stock <= 5 ? "Low Stock" : "In Stock";
                    return <div key={size} className="rounded-xl border border-slate-200 p-3">
                      <p className="font-bold text-slate-900">{size}</p>
                      <p className="mt-1 text-xs text-slate-600">{stock === null ? "—" : `${stock} available`}</p>
                      <p className={`mt-1 text-xs font-bold ${stock === null ? "text-slate-500" : stock === 0 ? "text-red-700" : stock <= 5 ? "text-amber-700" : "text-green-700"}`}>{label}</p>
                      {authenticated && <label className="mt-2 block text-xs font-semibold">New quantity<input aria-label={`${product.name} ${part} ${size} quantity`} className={`${inputClass} mt-1 w-full`} type="number" min="0" step="1" value={drafts[key]?.value ?? (stock === null ? "" : String(stock))} onChange={(event) => {
                        const value = event.target.value;
                        setDrafts((current) => ({ ...current, [key]: { productId: product.id, color: productColor, part, size, previousStock: current[key] ? current[key].previousStock : stock, value } }));
                      }} /></label>}
                    </div>;
                  })}</div>
                </div>;
              })}
            </article>;
          })}</div>}
        {authenticated && <section className="mt-10"><h2 className="text-2xl font-black text-slate-950">Recent stock changes</h2>
          {historyError ? <p role="alert" className="mt-3 text-red-700">{historyError}</p> : !history.length ? <p className="mt-3 text-sm text-slate-600">No recorded changes.</p> : <div className="mt-4 overflow-x-auto rounded-2xl border border-[#eadada] bg-white"><table className="w-full min-w-[700px] text-left text-sm"><thead className="bg-[#fff5f5]"><tr>{["Date", "Product", "Variant", "Change", "Owner"].map((item) => <th key={item} className="p-3">{item}</th>)}</tr></thead><tbody>{history.map((item) => <tr key={item._id} className="border-t border-slate-100"><td className="p-3">{new Date(item.createdAt).toLocaleString("en-IN")}</td><td className="p-3">{item.productName}</td><td className="p-3">{item.color} · {item.part} · {item.size}</td><td className="p-3">{item.previousStock ?? "Unconfigured"} → {item.newStock}</td><td className="p-3">{item.actor}</td></tr>)}</tbody></table></div>}
        </section>}
      </div>
    </main>
  );
}
