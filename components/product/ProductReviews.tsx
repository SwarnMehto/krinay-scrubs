"use client";

import Link from "next/link";
import { Star } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import ReviewForm from "@/components/reviews/ReviewForm";

export type ProductReviewItem = {
  id?: string;
  customerName?: string;
  name?: string;
  rating: number;
  comment: string;
  date?: string;
  createdAt?: string;
  photos?: string[];
  verifiedPurchase?: boolean;
};

type Props = {
  productId: string;
  productSlug: string;
  productName: string;
  initialReviews?: ProductReviewItem[];
  onStatsChange?: (rating: number, count: number) => void;
};

type Result = {
  productId: string;
  reviews: ProductReviewItem[];
  average: number;
  count: number;
};

export default function ProductReviews({ productId, productName, onStatsChange }: Props) {
  const [result, setResult] = useState<Result | null>(null);
  const [error, setError] = useState("");
  const [formOpen, setFormOpen] = useState(false);
  const [refresh, setRefresh] = useState(0);
  const statsCallback = useRef(onStatsChange);
  useEffect(() => { statsCallback.current = onStatsChange; }, [onStatsChange]);

  useEffect(() => {
    const controller = new AbortController();
    fetch(`/api/reviews?productId=${encodeURIComponent(productId)}`, { cache: "no-store", signal: controller.signal })
      .then(async (response) => {
        if (!response.ok) throw new Error("Reviews unavailable");
        return response.json();
      })
      .then((data) => {
        if (controller.signal.aborted) return;
        if (!data.success) throw new Error("Reviews unavailable");
        const average = Number(data.average.toFixed(1));
        setResult({ productId, reviews: data.reviews, average, count: data.count });
        setError("");
        statsCallback.current?.(average, data.count);
      })
      .catch(() => {
        if (!controller.signal.aborted) {
          setResult(null);
          setError("Reviews are temporarily unavailable.");
        }
      });
    return () => controller.abort();
  }, [productId, refresh]);

  const current = result?.productId === productId ? result : null;
  return (
    <section className="border-y border-slate-200 bg-slate-50 px-4 py-16 sm:px-6 lg:px-8">
      <div className="mx-auto max-w-7xl">
        <div className="flex flex-col gap-5 sm:flex-row sm:items-end sm:justify-between">
          <div>
            <p className="text-xs font-bold uppercase tracking-[0.2em] text-[#922424]">Customer Feedback</p>
            <h2 className="mt-3 text-3xl font-black text-slate-950">Product Reviews</h2>
            {current && <p className="mt-3 text-sm text-slate-600">{current.count ? `${current.average} / 5 · ${current.count} published reviews` : "No reviews yet"}</p>}
          </div>
          <div className="flex flex-wrap items-center gap-5">
            <button type="button" onClick={() => setFormOpen((open) => !open)} className="rounded-full border border-[#922424] px-6 py-3 text-sm font-bold text-[#922424] hover:bg-[#fff4f4]">
              {formOpen ? "Close Review Form" : "Write a Review"}
            </button>
            <Link className="text-sm font-bold text-[#922424]" href={`/reviews?productId=${encodeURIComponent(productId)}`}>View all reviews</Link>
          </div>
        </div>
        {formOpen && <div className="mt-7"><ReviewForm key={productId} initialProductId={productId} locked onSubmitted={() => setRefresh((value) => value + 1)} /></div>}
        {error ? <p role="alert" className="mt-8 text-red-700">{error}</p> : !current ? <p role="status" className="mt-8 text-slate-600">Loading reviews...</p> : current.reviews.length === 0 ? (
          <div className="mt-8 rounded-2xl border border-dashed border-slate-300 bg-white px-6 py-14 text-center">
            <Star className="mx-auto text-slate-300" size={42} />
            <h3 className="mt-4 text-lg font-black text-slate-900">No reviews yet</h3>
            <p className="mt-2 text-sm text-slate-500">Share your experience with {productName}.</p>
          </div>
        ) : (
          <div className="mt-8 grid gap-5 md:grid-cols-2">
            {current.reviews.map((review) => (
              <article key={review.id} className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
                <div className="flex items-start justify-between gap-4">
                  <div>
                    <h3 className="font-black text-slate-900">{review.customerName}</h3>
                    {review.createdAt && <time className="text-xs text-slate-500">{new Date(review.createdAt).toLocaleDateString("en-IN")}</time>}
                  </div>
                  <span className="text-sm font-semibold text-[#922424]">{review.rating} / 5 ★</span>
                </div>
                <p className="mt-3 whitespace-pre-wrap break-words text-sm leading-7 text-slate-600">{review.comment}</p>
                {review.photos && <div className="mt-3 flex flex-wrap gap-2">{review.photos.map((src) => (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img key={src} src={src} alt="Customer review" className="h-24 w-24 rounded object-cover" />
                ))}</div>}
              </article>
            ))}
          </div>
        )}
      </div>
    </section>
  );
}
