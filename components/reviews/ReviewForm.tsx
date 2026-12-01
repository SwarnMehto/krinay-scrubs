"use client";

import { useState, type FormEvent } from "react";
import { products } from "@/data/products";
import StarSelector from "./StarSelector";

export default function ReviewForm({ initialProductId = "", locked = false, onSubmitted }: {
  initialProductId?: string;
  locked?: boolean;
  onSubmitted?: () => void;
}) {
  const [productId, setProductId] = useState(initialProductId);
  const [rating, setRating] = useState(0);
  const [comment, setComment] = useState("");
  const [customerName, setCustomerName] = useState("");
  const [contact, setContact] = useState("");
  const [photos, setPhotos] = useState<File[]>([]);
  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");
  const [submitting, setSubmitting] = useState(false);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    setError("");
    setSuccess("");
    if (!productId || !rating || customerName.trim().length < 2 || !contact.trim() || comment.trim().length < 5) {
      setError("Choose a product and rating, enter your name and contact, and write at least five characters.");
      return;
    }
    const body = new FormData();
    body.set("productId", productId);
    body.set("rating", String(rating));
    body.set("comment", comment.trim());
    body.set("customerName", customerName.trim());
    body.set("contact", contact.trim());
    body.set("website", String(new FormData(form).get("website") ?? ""));
    photos.forEach((photo) => body.append("photos", photo));
    setSubmitting(true);
    try {
      const response = await fetch("/api/reviews", { method: "POST", body });
      const data = await response.json();
      if (!response.ok || !data.success) throw new Error(data.message || "Unable to submit your review.");
      setSuccess("Thank you. Your review has been published.");
      setRating(0);
      setComment("");
      setCustomerName("");
      setContact("");
      setPhotos([]);
      form.reset();
      onSubmitted?.();
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : "Unable to submit your review.");
    } finally {
      setSubmitting(false);
    }
  }

  const inputStyle = "mt-2 w-full rounded-xl border border-slate-300 bg-white px-4 py-3 text-sm text-slate-900 focus:border-[#922424] focus:outline-none focus:ring-2 focus:ring-red-100";
  return (
    <form onSubmit={submit} className="space-y-5 rounded-3xl border border-[#eadada] bg-white p-5 shadow-sm sm:p-8">
      <div>
        <h3 className="text-xl font-black text-slate-950">Write a Review</h3>
        <p className="mt-2 text-sm text-slate-600">No account required. Your contact is private and is not verified for ownership.</p>
      </div>
      <label className="block text-sm font-bold text-slate-900">
        Product
        <select required disabled={locked} value={productId} onChange={(event) => setProductId(event.target.value)} className={inputStyle}>
          <option value="">Select a product</option>
          {products.map((product) => <option key={product.id} value={product.id}>{product.name}</option>)}
        </select>
      </label>
      <fieldset>
        <legend className="text-sm font-bold text-slate-900">Your rating</legend>
        <StarSelector value={rating} onChange={setRating} required />
      </fieldset>
      <label className="block text-sm font-bold text-slate-900">
        Your review
        <textarea required minLength={5} maxLength={800} rows={5} value={comment} onChange={(event) => setComment(event.target.value)} className={inputStyle} />
      </label>
      <label className="block text-sm font-bold text-slate-900">
        Display name
        <input required minLength={2} maxLength={60} value={customerName} onChange={(event) => setCustomerName(event.target.value)} autoComplete="name" className={inputStyle} />
      </label>
      <label className="block text-sm font-bold text-slate-900">
        Email or phone (private)
        <input required maxLength={254} value={contact} onChange={(event) => setContact(event.target.value)} autoComplete="email" className={inputStyle} />
      </label>
      <div className="hidden" aria-hidden="true">
        <label>Website<input name="website" tabIndex={-1} autoComplete="off" /></label>
      </div>
      <label className="block text-sm font-bold text-slate-900">
        Product photos (optional)
        <span className="mt-1 block font-normal text-slate-600">Up to 3 JPEG, PNG or WebP images, maximum 1 MB each.</span>
        <input type="file" accept="image/jpeg,image/png,image/webp" multiple className="mt-2 block w-full text-sm" onChange={(event) => {
          const selected = Array.from(event.target.files ?? []);
          if (selected.length > 3 || selected.some((file) => !["image/jpeg", "image/png", "image/webp"].includes(file.type) || file.size === 0 || file.size > 1024 * 1024)) {
            setError("Choose up to 3 JPEG, PNG or WebP photos, at most 1 MB each.");
            event.target.value = "";
            setPhotos([]);
            return;
          }
          setError("");
          setPhotos(selected);
        }} />
      </label>
      {error && <p role="alert" className="text-sm text-red-700">{error}</p>}
      {success && <p role="status" className="text-sm text-green-700">{success}</p>}
      <button disabled={submitting} className="rounded-full bg-[#922424] px-7 py-3 text-sm font-bold text-white hover:bg-[#761b1b] disabled:opacity-60">
        {submitting ? "Submitting..." : "Publish review"}
      </button>
    </form>
  );
}
