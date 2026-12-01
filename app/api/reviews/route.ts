import { createHash } from "node:crypto";
import mongoose from "mongoose";
import { NextRequest, NextResponse } from "next/server";

import { products } from "@/data/products";
import { getAuthenticatedUserOrNull } from "@/lib/auth/account";
import { connectDatabase } from "@/lib/mongodb";
import { sendReviewNotification } from "@/lib/review-notifications";
import {
  MAX_REVIEW_PHOTO_BYTES,
  MAX_REVIEW_PHOTOS,
  removeReviewPhoto,
  reviewPhotoUrl,
  uploadReviewPhoto,
  validateReviewPhotos,
} from "@/lib/review-images";
import Order from "@/models/Order";
import Review from "@/models/Review";
import ReviewRateLimit from "@/models/ReviewRateLimit";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

function cleanText(value: unknown) {
  return typeof value === "string"
    ? value.replace(/[\u0000-\u001f\u007f]/g, " ").trim()
    : "";
}

async function readReviewBody(request: NextRequest) {
  const limit = MAX_REVIEW_PHOTOS * MAX_REVIEW_PHOTO_BYTES + 65536;
  const reader = request.body?.getReader();
  if (!reader) throw new Error("Missing body.");
  const chunks: Uint8Array[] = [];
  let length = 0;
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      length += value.byteLength;
      if (length > limit) {
        await reader.cancel();
        return null;
      }
      chunks.push(value);
    }
  } finally {
    reader.releaseLock();
  }
  const bytes = new Uint8Array(length);
  let offset = 0;
  for (const chunk of chunks) {
    bytes.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return bytes;
}

export async function GET(request: NextRequest) {
  try {
    const productId = request.nextUrl.searchParams.get("productId")?.trim();
    const ratingParam = request.nextUrl.searchParams.get("rating");
    const pageParam = request.nextUrl.searchParams.get("page");
    const page = pageParam === null ? 1 : Number(pageParam);
    const rating = ratingParam ? Number(ratingParam) : undefined;
    if ((ratingParam && (!Number.isInteger(rating) || !rating || rating < 1 || rating > 5)) ||
        !Number.isInteger(page) || page < 1 || page > 10000) {
      return NextResponse.json({ success: false, message: "Invalid review filter." }, { status: 400 });
    }
    await connectDatabase();
    const baseFilter = { status: "approved" as const, ...(productId ? { productId } : {}) };
    const filter = { ...baseFilter, ...(rating ? { rating } : {}) };
    const query = Review.find(filter).sort({ createdAt: -1, _id: -1 });
    if (page > 1) query.skip((page - 1) * 100);
    const [reviews, stats] = await Promise.all([
      query.limit(101).lean(),
      Review.aggregate([
        { $match: baseFilter },
        { $group: { _id: null, count: { $sum: 1 }, average: { $avg: "$rating" } } },
      ]),
    ]);
    return NextResponse.json({
      success: true,
      count: stats[0]?.count ?? 0,
      average: stats[0]?.average ?? 0,
      hasMore: reviews.length > 100,
      reviews: reviews.slice(0, 100).map((review) => ({
        id: String(review._id),
        productId: review.productId,
        productSlug: review.productSlug,
        productName: review.productName,
        customerName: review.customerName,
        rating: review.rating,
        comment: review.comment,
        verifiedPurchase: review.verifiedPurchase === true,
        photos: (review.photoIds ?? []).map(reviewPhotoUrl),
        createdAt: review.createdAt,
      })),
    });
  } catch {
    console.error("[REVIEWS_GET_ERROR] Unable to load reviews.");
    return NextResponse.json({ success: false, message: "Reviews temporarily unavailable." }, { status: 500 });
  }
}

export async function POST(request: NextRequest) {
  try {
    const origin = request.headers.get("origin");
    if (origin && origin !== request.nextUrl.origin) {
      return NextResponse.json({ success: false, message: "Invalid origin." }, { status: 403 });
    }
    let body: unknown;
    let files: File[] = [];
    const length = Number(request.headers.get("content-length"));
    if (length > MAX_REVIEW_PHOTOS * MAX_REVIEW_PHOTO_BYTES + 65536) {
      return NextResponse.json({ success: false, message: "Review exceeds the upload limit." }, { status: 413 });
    }
    const bytes = await readReviewBody(request);
    if (!bytes) return NextResponse.json({ success: false, message: "Review exceeds the upload limit." }, { status: 413 });
    const contentType = request.headers.get("content-type") ?? "";
    if (contentType.startsWith("multipart/form-data")) {
      let form: FormData;
      try {
        form = await new Request(request.url, { method: "POST", headers: request.headers, body: bytes }).formData();
      } catch {
        return NextResponse.json({ success: false, message: "Invalid review form." }, { status: 400 });
      }
      const entries = form.getAll("photos");
      if (entries.some((entry) => !(entry instanceof File))) {
        return NextResponse.json({ success: false, message: "Invalid photo upload." }, { status: 400 });
      }
      files = entries.filter((entry): entry is File => entry instanceof File);
      body = {
        productId: form.get("productId"),
        customerName: form.get("customerName"),
        contact: form.get("contact"),
        comment: form.get("comment"),
        rating: form.get("rating"),
        website: form.get("website"),
      };
    } else if (contentType.startsWith("application/json")) {
      try {
        body = JSON.parse(new TextDecoder().decode(bytes));
      } catch {
        return NextResponse.json({ success: false, message: "Invalid review." }, { status: 400 });
      }
    } else {
      return NextResponse.json({ success: false, message: "Unsupported content type." }, { status: 415 });
    }
    if (!body || typeof body !== "object") {
      return NextResponse.json({ success: false, message: "Invalid review." }, { status: 400 });
    }
    const input = body as Record<string, unknown>;
    if ("photos" in input) {
      return NextResponse.json({ success: false, message: "Photos must be uploaded as files." }, { status: 400 });
    }
    const product = products.find((item) => item.id === input.productId);
    const customerName = cleanText(input.customerName);
    const contact = cleanText(input.contact).toLowerCase();
    const comment = cleanText(input.comment);
    const rating = Number(input.rating);
    const validContact = /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(contact) ||
      /^\+?[0-9][0-9 -]{7,18}[0-9]$/.test(contact);
    if (!product || customerName.length < 2 || customerName.length > 60 ||
        !validContact || contact.length > 254 || comment.length < 5 || comment.length > 800 ||
        ("title" in input) || cleanText(input.website) ||
        !Number.isInteger(rating) || rating < 1 || rating > 5) {
      return NextResponse.json({ success: false, message: "Please check your review details." }, { status: 400 });
    }
    let normalizedContact = contact.includes("@") ? contact : contact.replace(/[\s-]/g, "");
    if (/^\+?91[6-9]\d{9}$/.test(normalizedContact)) normalizedContact = normalizedContact.slice(-10);
    await connectDatabase();
    const now = Date.now();
    for (const [key, period, max] of [
      [`contact:${normalizedContact}`, 60 * 60 * 1000, 5],
      ["global", 60 * 1000, 60],
    ] as const) {
      const bucket = Math.floor(now / period);
      const bucketId = createHash("sha256").update(`${key}:${bucket}`).digest("hex");
      const filter = { _id: bucketId };
      const update = { $inc: { count: 1 }, $setOnInsert: { expiresAt: new Date((bucket + 2) * period) } };
      let limit;
      try {
        limit = await ReviewRateLimit.findOneAndUpdate(filter, update, { upsert: true, new: true }).lean();
      } catch (error) {
        if (!error || typeof error !== "object" || !("code" in error) || error.code !== 11000) throw error;
        limit = await ReviewRateLimit.findOneAndUpdate(filter, update, { new: true }).lean();
      }
      if (!limit) throw new Error("Unable to update review rate limit.");
      if (limit.count > max) {
        return NextResponse.json({ success: false, message: "Too many review attempts. Please try again later." }, { status: 429 });
      }
    }
    let photos: Awaited<ReturnType<typeof validateReviewPhotos>>;
    try {
      photos = await validateReviewPhotos(files);
    } catch (error) {
      return NextResponse.json({
        success: false,
        message: error instanceof Error ? error.message : "Invalid review photos.",
      }, { status: 400 });
    }
    const user = await getAuthenticatedUserOrNull();
    const identities: Array<Record<string, string>> = [];
    if (user?.emailVerified && user.email) identities.push({ "customer.email": user.email });
    if (user?.phoneVerified && user.phone) identities.push({ "customer.phone": user.phone });
    const purchase = user && identities.length > 0 && await Order.exists({
      userId: user._id,
      orderStatus: "delivered",
      paymentStatus: { $in: ["paid", "cod_pending"] },
      "items.productId": product.id,
      $or: identities,
    });
    const identity = user ? `review:${user._id}:${product.id}` : `guest-review:${normalizedContact}:${product.id}`;
    const id = new mongoose.Types.ObjectId(createHash("sha256").update(identity).digest("hex").slice(0, 24));
    await Review.create({
      _id: id,
      productId: product.id,
      productSlug: product.slug,
      productName: product.name,
      ...(user ? { userId: user._id } : {}),
      customerName,
      contact: normalizedContact,
      comment,
      rating,
      status: photos.length ? "uploading" : "approved",
      verifiedPurchase: Boolean(purchase),
      notificationStatus: "pending",
    });
    if (photos.length) {
      const uploaded: string[] = [];
      try {
        for (const photo of photos) uploaded.push(await uploadReviewPhoto(photo.buffer));
        const update = await Review.updateOne(
          { _id: id, status: "uploading" },
          { $set: { photoIds: uploaded, status: "approved" } },
        );
        if (update.matchedCount !== 1) throw new Error("Review state changed during upload.");
      } catch {
        let published = false;
        try {
          const deletion = await Review.deleteOne({ _id: id, status: "uploading" });
          if (deletion.deletedCount === 1) {
            for (const publicId of uploaded) {
              try {
                await removeReviewPhoto(publicId);
              } catch {
                console.error("[REVIEW_PHOTO_CLEANUP] Unable to remove an uploaded photo.");
              }
            }
          } else {
            const current = await Review.findById(id).select("status photoIds").lean();
            published = current?.status === "approved" &&
              current.photoIds?.length === uploaded.length &&
              current.photoIds.every((photoId, index) => photoId === uploaded[index]);
          }
        } catch {
          console.error("[REVIEW_PHOTO_CLEANUP] Upload state is uncertain; assets retained for investigation.");
        }
        if (!published) throw new Error("Review photo upload failed.");
      }
    }
    try {
      await sendReviewNotification(String(id));
    } catch {
      console.error("[REVIEW_NOTIFICATION] Unable to process the saved notification.");
    }
    return NextResponse.json({ success: true, message: "Your review has been published." }, { status: 201 });
  } catch (error) {
    if (error && typeof error === "object" && "code" in error && error.code === 11000) {
      return NextResponse.json({ success: false, message: "You have already reviewed this product." }, { status: 409 });
    }
    console.error("[REVIEWS_POST_ERROR] Unable to submit review.");
    return NextResponse.json({ success: false, message: "Unable to submit review." }, { status: 500 });
  }
}
