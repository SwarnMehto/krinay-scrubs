"use client";

import { useCallback, useEffect, useState } from "react";
import { products } from "@/data/products";

type Review = {
  id: string;
  productId: string;
  productName: string;
  customerName: string;
  contact: string;
  userId: string;
  rating: number;
  comment: string;
  status: string;
  verifiedPurchase: boolean;
  createdAt: string;
  photos: string[];
  notificationStatus: string | null;
  audit: Array<{ adminId: string; action: string; at: string; previousText?: string; newText?: string }>;
};
type Stats = { total: number; published: number; fiveStar: number; lowStar: number; withPhotos: number };
type Result = { reviews: Review[]; matching: number; stats: Stats };

export default function AdminReviewsPage() {
  const [result, setResult] = useState<Result | null>(null);
  const [search, setSearch] = useState("");
  const [productId, setProductId] = useState("");
  const [rating, setRating] = useState("");
  const [status, setStatus] = useState("");
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  const [page, setPage] = useState(1);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [toast, setToast] = useState("");
  const [detail, setDetail] = useState<Review | null>(null);
  const [editing, setEditing] = useState(false);
  const [text, setText] = useState("");
  const [deleteTarget, setDeleteTarget] = useState<Review | null>(null);

  const load = useCallback(async (signal?: AbortSignal) => {
    const query = new URLSearchParams({ page: String(page) });
    const reviewId = new URLSearchParams(window.location.search).get("reviewId");
    if (reviewId) query.set("reviewId", reviewId);
    for (const [key, value] of Object.entries({ search, productId, rating, status, from, to })) {
      if (value) query.set(key, value);
    }
    const response = await fetch(`/api/admin/reviews?${query}`, { cache: "no-store", signal });
    const data = await response.json();
    if (!response.ok || !data.success) throw new Error(data.message || "Unable to load reviews.");
    return data as Result;
  }, [search, productId, rating, status, from, to, page]);

  useEffect(() => {
    const controller = new AbortController();
    load(controller.signal).then((data) => {
      if (!controller.signal.aborted) setResult(data);
    }).catch((failure) => {
      if (!controller.signal.aborted) setError(failure instanceof Error ? failure.message : "Unable to load reviews.");
    }).finally(() => { if (!controller.signal.aborted) setLoading(false); });
    return () => controller.abort();
  }, [load]);

  function startFilterChange() {
    setLoading(true);
    setError("");
    setPage(1);
  }

  async function act(id: string, action: string, comment?: string) {
    setBusy(true);
    setError("");
    setToast("");
    try {
      const response = await fetch("/api/admin/reviews", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id, action, comment }),
      });
      const data = await response.json();
      if (!response.ok || !data.success) throw new Error(data.message || "Unable to update review.");
      setToast(data.message || "Review updated.");
      setDetail(null);
      setDeleteTarget(null);
      setEditing(false);
      setResult(await load());
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : "Unable to update review.");
    } finally {
      setBusy(false);
    }
  }

  const field = "rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm";
  return (
    <main className="mx-auto max-w-7xl space-y-6 p-4 sm:p-6 lg:p-8">
      <header>
        <p className="text-xs font-black uppercase tracking-widest text-[#922424]">Krinay Admin</p>
        <h1 className="mt-2 text-3xl font-black text-slate-950">Review Management</h1>
        <p className="mt-2 text-sm text-slate-600">Manage customer feedback and notification delivery.</p>
      </header>
      {toast && <div role="status" className="rounded-xl border border-green-200 bg-green-50 p-3 text-sm text-green-800">{toast}</div>}
      {error && <div role="alert" className="rounded-xl border border-red-200 bg-red-50 p-3 text-sm text-red-800">{error}</div>}
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-5">
        {([
          ["Total Reviews", result?.stats.total],
          ["Published Reviews", result?.stats.published],
          ["5-Star Reviews", result?.stats.fiveStar],
          ["1–2 Star Reviews", result?.stats.lowStar],
          ["Reviews with Photos", result?.stats.withPhotos],
        ] as const).map(([label, count]) => (
          <div key={label} className="rounded-xl border border-slate-200 bg-white p-4">
            <p className="text-xs font-semibold text-slate-600">{label}</p>
            <p className="mt-2 text-2xl font-black text-[#922424]">{count ?? "—"}</p>
          </div>
        ))}
      </div>
      <section className="space-y-4 rounded-2xl border border-slate-200 bg-white p-4 sm:p-6">
        <h2 className="text-xl font-bold">All Reviews</h2>
        <p className="text-xs text-slate-500">Following an email link? <a className="font-bold text-[#922424] underline" href="/admin/reviews">Show all reviews</a></p>
        <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
          <label className="grid gap-1 text-xs font-bold">Search name or product<input className={field} value={search} maxLength={100} onChange={(e) => { startFilterChange(); setSearch(e.target.value); }} /></label>
          <label className="grid gap-1 text-xs font-bold">Product<select className={field} value={productId} onChange={(e) => { startFilterChange(); setProductId(e.target.value); }}><option value="">All products</option>{products.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}</select></label>
          <label className="grid gap-1 text-xs font-bold">Rating<select className={field} value={rating} onChange={(e) => { startFilterChange(); setRating(e.target.value); }}><option value="">All ratings</option>{[1, 2, 3, 4, 5].map((n) => <option key={n} value={n}>{n} stars</option>)}</select></label>
          <label className="grid gap-1 text-xs font-bold">Status<select className={field} value={status} onChange={(e) => { startFilterChange(); setStatus(e.target.value); }}><option value="">All statuses</option><option value="approved">Published</option><option value="deleted">Deleted</option><option value="pending">Pending (legacy)</option><option value="rejected">Rejected</option><option value="legacy">Unreviewed legacy</option></select></label>
          <label className="grid gap-1 text-xs font-bold">From date<input className={field} type="date" value={from} onChange={(e) => { startFilterChange(); setFrom(e.target.value); }} /></label>
          <label className="grid gap-1 text-xs font-bold">To date<input className={field} type="date" value={to} onChange={(e) => { startFilterChange(); setTo(e.target.value); }} /></label>
        </div>
        {loading ? <p role="status">Loading reviews...</p> : error ? null : !result?.reviews.length ? <p className="text-sm text-slate-600">No reviews match these filters.</p> : (
          <>
            <div className="overflow-x-auto">
              <table className="w-full min-w-[950px] text-left text-sm">
                <thead className="border-b text-xs uppercase text-slate-500"><tr>{["Customer / contact", "Product", "Rating", "Review", "Date", "Photos", "Status", "Purchase", "Actions"].map((item) => <th key={item} className="p-3">{item}</th>)}</tr></thead>
                <tbody>{result.reviews.map((review) => (
                  <tr key={review.id} className="border-b align-top">
                    <td className="p-3"><strong>{review.customerName}</strong><br /><span className="break-all text-xs text-slate-600">{review.contact || "Not recorded"}</span></td>
                    <td className="p-3">{review.productName}</td>
                    <td className="p-3 text-[#922424]">{review.rating} / 5 ★</td>
                    <td className="max-w-48 truncate p-3">{review.comment}</td>
                    <td className="p-3">{new Date(review.createdAt).toLocaleDateString("en-IN")}</td>
                    <td className="p-3">{review.photos.length}</td>
                    <td className="p-3"><span className="rounded-full bg-slate-100 px-2 py-1 text-xs">{review.status === "approved" ? "Published" : review.status}</span></td>
                    <td className="p-3">{review.verifiedPurchase ? "Verified" : "Unverified"}</td>
                    <td className="p-3"><button className="font-bold text-[#922424] underline" onClick={() => { setDetail(review); setText(review.comment); setEditing(false); }}>View</button></td>
                  </tr>
                ))}</tbody>
              </table>
            </div>
            <div className="flex items-center justify-between text-sm"><button disabled={page === 1} className="font-bold text-[#922424] disabled:opacity-40" onClick={() => { setLoading(true); setPage((n) => n - 1); }}>Previous</button><span>Page {page} · {result.matching} matching</span><button disabled={page * 30 >= result.matching} className="font-bold text-[#922424] disabled:opacity-40" onClick={() => { setLoading(true); setPage((n) => n + 1); }}>Next</button></div>
          </>
        )}
      </section>
      {detail && <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4" role="dialog" aria-modal="true" aria-labelledby="review-detail-title">
        <div className="max-h-[90vh] w-full max-w-2xl overflow-y-auto rounded-2xl bg-white p-6 shadow-xl">
          <div className="flex justify-between gap-4"><h2 id="review-detail-title" className="text-xl font-black">{detail.productName}</h2><button onClick={() => setDetail(null)} aria-label="Close review">✕</button></div>
          {error && <p role="alert" className="mt-3 text-sm text-red-700">{error}</p>}
          <p className="mt-3 text-sm">{detail.customerName} · {detail.contact || "Contact not recorded"} · {detail.rating}/5 · {detail.verifiedPurchase ? "Verified purchase" : "Purchase not verified"}</p>
          <p className="mt-1 text-xs text-slate-500">Product ID: {detail.productId} {detail.userId && `· Account ID: ${detail.userId}`} · {new Date(detail.createdAt).toLocaleString("en-IN")}</p>
          {editing ? <label className="mt-4 block text-sm font-bold">Review text<textarea className={`${field} mt-2 w-full`} minLength={5} maxLength={800} rows={5} value={text} onChange={(e) => setText(e.target.value)} /></label> : <p className="mt-4 whitespace-pre-wrap break-words text-sm">{detail.comment}</p>}
          <div className="mt-4 flex flex-wrap gap-2">{detail.photos.map((src) => (
            <a key={src} href={src} target="_blank" rel="noopener noreferrer">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={src} alt="Customer review photo" className="h-24 w-24 rounded-lg object-cover" />
            </a>
          ))}</div>
          <p className="mt-4 text-xs text-slate-600">Email notification: {detail.notificationStatus ?? "Not tracked (legacy)"}</p>
          <div className="mt-5 flex flex-wrap gap-3 text-sm font-bold">
            {editing ? <><button disabled={busy} onClick={() => void act(detail.id, "edit", text)} className="rounded-lg bg-[#922424] px-4 py-2 text-white disabled:opacity-50">Save text</button><button onClick={() => setEditing(false)}>Cancel edit</button></> : detail.status !== "deleted" && <button onClick={() => setEditing(true)} className="rounded-lg border px-4 py-2">Edit text</button>}
            {detail.status === "deleted" ? <button disabled={busy} onClick={() => void act(detail.id, "restore")} className="rounded-lg border px-4 py-2">Restore</button> : <button onClick={() => setDeleteTarget(detail)} className="rounded-lg border border-red-300 px-4 py-2 text-red-700">Delete</button>}
            {["pending", "rejected", "legacy"].includes(detail.status) && <button disabled={busy} onClick={() => void act(detail.id, "approve")} className="rounded-lg border px-4 py-2">Publish</button>}
            {detail.status === "pending" && <button disabled={busy} onClick={() => void act(detail.id, "reject")} className="rounded-lg border px-4 py-2">Reject</button>}
            {detail.notificationStatus && detail.notificationStatus !== "sent" && <button disabled={busy} onClick={() => void act(detail.id, "retry-email")} className="rounded-lg border px-4 py-2">Retry email</button>}
          </div>
          {detail.audit.length > 0 && <details className="mt-5 text-sm"><summary className="cursor-pointer font-bold">Admin audit history</summary><ul className="mt-2 space-y-2">{detail.audit.map((entry, index) => <li key={`${entry.at}-${index}`} className="break-words border-t pt-2">{entry.action} · {entry.adminId} · {new Date(entry.at).toLocaleString("en-IN")}{entry.previousText !== undefined && <><p>Before: {entry.previousText}</p><p>After: {entry.newText}</p></>}</li>)}</ul></details>}
        </div>
      </div>}
      {deleteTarget && <div className="fixed inset-0 z-[60] flex items-center justify-center bg-black/60 p-4" role="dialog" aria-modal="true" aria-labelledby="delete-review-title"><div className="w-full max-w-md rounded-2xl bg-white p-6"><h2 id="delete-review-title" className="text-lg font-black">Delete this review?</h2><p className="mt-2 text-sm text-slate-600">It will disappear from public pages, but can be restored. Photos will be retained.</p>{error && <p role="alert" className="mt-3 text-sm text-red-700">{error}</p>}<div className="mt-5 flex gap-3"><button disabled={busy} onClick={() => void act(deleteTarget.id, "delete")} className="rounded-lg bg-[#922424] px-4 py-2 text-sm font-bold text-white disabled:opacity-50">Delete review</button><button disabled={busy} onClick={() => setDeleteTarget(null)} className="rounded-lg border px-4 py-2 text-sm font-bold">Cancel</button></div></div></div>}
    </main>
  );
}
