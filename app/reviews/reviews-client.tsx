"use client";

import Image from "next/image";
import Link from "next/link";
import { ImageOff, Star } from "lucide-react";
import { useSearchParams } from "next/navigation";
import { useEffect, useState } from "react";
import ReviewForm from "@/components/reviews/ReviewForm";
import { products } from "@/data/products";
import styles from "./reviews.module.css";

type Review = {
  id: string;
  productId: string;
  productName: string;
  customerName: string;
  rating: number;
  comment: string;
  verifiedPurchase: boolean;
  createdAt: string;
  photos?: string[];
};

type Result = { reviews: Review[]; count: number; loadingMore: boolean };
type ReviewPageResponse = { success: boolean; reviews: Review[]; count: number; hasMore: boolean };

const productsById = new Map(products.map((product) => [product.id, product]));

export default function ReviewsClient() {
  const searchParams = useSearchParams();
  const requestedProductId = searchParams.get("productId") ?? "";
  const initialProductId = productsById.has(requestedProductId) ? requestedProductId : "";
  const [result, setResult] = useState<Result | null>(null);
  const [error, setError] = useState("");
  const [formOpen, setFormOpen] = useState(false);
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    const controller = new AbortController();
    async function loadReviews() {
      try {
        const reviews: Review[] = [];
        const seen = new Set<string>();
        let page = 1;
        let hasMore = true;
        while (hasMore) {
          const response = await fetch(page === 1 ? "/api/reviews" : `/api/reviews?page=${page}`, {
            cache: "no-store", signal: controller.signal,
          });
          if (!response.ok) throw new Error("Reviews unavailable");
          const data: ReviewPageResponse = await response.json();
          if (!data.success) throw new Error("Reviews unavailable");
          if (controller.signal.aborted) return;
          for (const review of data.reviews) {
            if (!seen.has(review.id)) {
              seen.add(review.id);
              reviews.push(review);
            }
          }
          hasMore = data.hasMore;
          setResult({ reviews: [...reviews], count: data.count, loadingMore: hasMore });
          setError("");
          page++;
        }
      } catch {
        if (!controller.signal.aborted) setError("Reviews are temporarily unavailable. Please try again.");
      }
    }
    void loadReviews();
    return () => controller.abort();
  }, [attempt]);

  function refreshReviews() {
    setResult(null);
    setError("");
    setAttempt((value) => value + 1);
  }
  return (
    <main className="bg-white">
      <div className={`${styles.enter} mx-auto max-w-7xl px-4 py-12 sm:px-6 sm:py-16 lg:px-8`}>
        <div className="flex flex-col gap-6 border-b border-[#eadada] pb-8 sm:flex-row sm:items-end sm:justify-between">
          <div>
            <p className="text-xs font-black uppercase tracking-[0.2em] text-[#922424]">The Krinay community</p>
            <h1 className="mt-3 text-4xl font-black tracking-tight text-slate-950 sm:text-5xl">Customer Reviews</h1>
            <p className="mt-3 text-base text-slate-600">Real experiences from healthcare professionals.</p>
            <p className="mt-4 max-w-2xl text-sm leading-6 text-slate-600">Share your experience with your Krinay scrubs and help others find the workwear that suits them.</p>
          </div>
          <button type="button" onClick={() => setFormOpen((open) => !open)} className="w-full shrink-0 rounded-full bg-[#922424] px-9 py-4 text-sm font-black text-white shadow-sm transition duration-200 hover:bg-[#761b1b] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#922424] motion-safe:hover:-translate-y-0.5 sm:w-auto">
            {formOpen ? "Close Review Form" : "Write a Review"}
          </button>
        </div>
        {formOpen && <div className="mt-8"><ReviewForm key={initialProductId} initialProductId={initialProductId} onSubmitted={refreshReviews} /></div>}
        <div className="mt-8">
          {error ? <div role="alert" className="rounded-2xl border border-red-200 p-6 text-red-700">{error} <button type="button" className="font-bold underline" onClick={refreshReviews}>Try again</button></div> : !result ? <p role="status" className="text-slate-600">Loading reviews...</p> : result.reviews.length === 0 && !result.loadingMore && result.count === 0 ? (
            <div className="rounded-3xl border border-dashed border-[#eadada] bg-[#fffafa] px-6 py-16 text-center">
              <Star size={36} className="mx-auto text-[#caa8a8]" />
              <h2 className="mt-4 text-xl font-black text-slate-950">No reviews yet</h2>
              <p className="mt-2 text-sm text-slate-600">Be the first to share your experience.</p>
            </div>
          ) : result.reviews.length === 0 && !result.loadingMore ? (
            <p role="status" className="text-slate-600">Reviews changed while loading. <button type="button" onClick={refreshReviews} className="font-bold text-[#922424] underline">Refresh reviews</button></p>
          ) : (
            <>
              <div className="grid gap-4 md:grid-cols-2">
                {result.reviews.map((review) => {
                  const product = productsById.get(review.productId);
                  return (
                    <article key={review.id} className="rounded-3xl border border-[#eadada] bg-white p-5 shadow-sm transition-shadow duration-200 hover:shadow-md sm:p-6">
                      <div className="mb-5 flex items-center gap-3 border-b border-[#f1e7e7] pb-4">
                        {product ? (
                          <Link href={`/product/${product.slug}`} className="shrink-0">
                            <Image src={product.image} alt={product.name} width={64} height={80} className="h-20 w-16 rounded-xl object-cover" />
                          </Link>
                        ) : (
                          <div role="img" aria-label="Product image unavailable" className="flex h-20 w-16 shrink-0 items-center justify-center rounded-xl bg-[#fff5f5] text-[#caa8a8]"><ImageOff size={22} /></div>
                        )}
                        <div className="min-w-0">
                          <p className="text-xs font-bold uppercase tracking-wider text-[#922424]">Reviewed product</p>
                          {product ? <Link href={`/product/${product.slug}`} className="mt-1 block break-words text-sm font-bold text-slate-900 hover:text-[#922424]">{product.name}</Link> : <p className="mt-1 break-words text-sm font-bold text-slate-900">{review.productName}</p>}
                        </div>
                      </div>
                      <div className="flex items-start justify-between gap-3">
                        <p className="font-bold text-slate-950">{review.customerName}</p>
                        <time className="text-xs text-slate-500">{new Date(review.createdAt).toLocaleDateString("en-IN")}</time>
                      </div>
                      <p className="mt-4 text-sm font-bold text-[#922424]" aria-label={`${review.rating} out of 5 stars`}>{Array.from({ length: 5 }, (_, index) => index < review.rating ? "★" : "☆").join("")}</p>
                      <p className="mt-2 whitespace-pre-wrap break-words text-sm leading-6 text-slate-600">{review.comment}</p>
                      {review.photos && <div className="mt-4 flex flex-wrap gap-2">{review.photos.map((src) => (
                        // eslint-disable-next-line @next/next/no-img-element
                        <img key={src} src={src} alt="Customer review" className="h-24 w-24 rounded-xl object-cover" />
                      ))}</div>}
                    </article>
                  );
                })}
              </div>
              {result.loadingMore && <p role="status" className="mt-6 text-sm text-slate-600">Loading more reviews...</p>}
            </>
          )}
        </div>
      </div>
    </main>
  );
}
