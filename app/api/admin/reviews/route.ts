import { NextResponse } from "next/server";
import mongoose from "mongoose";

import { connectDatabase } from "@/lib/mongodb";
import { requireAdmin } from "@/lib/require-admin";
import { changeReview, type ReviewAction } from "@/lib/review-admin";
import { reviewPhotoUrl } from "@/lib/review-images";
import { sendReviewNotification } from "@/lib/review-notifications";
import Review from "@/models/Review";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const escapeRegex = (value: string) => value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

export async function GET(request: Request) {
  try {
    if (!(await requireAdmin())) return NextResponse.json({ success: false, message: "Unauthorized." }, { status: 401 });
    const params = new URL(request.url).searchParams;
    const search = (params.get("search") ?? "").trim();
    const productId = (params.get("productId") ?? "").trim();
    const reviewId = params.get("reviewId") ?? "";
    const rating = params.get("rating") ?? "";
    const status = params.get("status") ?? "";
    const from = params.get("from") ?? "";
    const to = params.get("to") ?? "";
    const page = Number(params.get("page") ?? "1");
    const validDate = (s: string) => /^\d{4}-\d{2}-\d{2}$/.test(s) && !Number.isNaN(Date.parse(`${s}T00:00:00Z`)) && new Date(`${s}T00:00:00Z`).toISOString().slice(0, 10) === s;
    if (search.length > 100 || productId.length > 100 || (reviewId && !/^[a-f\d]{24}$/i.test(reviewId)) || (rating && !/^[1-5]$/.test(rating)) ||
        (status && !["approved", "deleted", "pending", "rejected", "legacy"].includes(status)) ||
        (from && !validDate(from)) || (to && !validDate(to)) || (from && to && from > to) ||
        !Number.isInteger(page) || page < 1 || page > 10000) {
      return NextResponse.json({ success: false, message: "Invalid filters." }, { status: 400 });
    }
    const filter: Record<string, unknown> = { status: { $ne: "uploading" } };
    if (reviewId) filter._id = new mongoose.Types.ObjectId(reviewId);
    if (search) filter.$or = [
      { customerName: { $regex: escapeRegex(search), $options: "i" } },
      { productName: { $regex: escapeRegex(search), $options: "i" } },
    ];
    if (productId) filter.productId = productId;
    if (rating) filter.rating = Number(rating);
    if (status) filter.status = status === "legacy" ? { $exists: false } : status;
    if (from || to) {
      const dates: Record<string, Date> = {};
      if (from) dates.$gte = new Date(`${from}T00:00:00Z`);
      if (to) dates.$lt = new Date(Date.parse(`${to}T00:00:00Z`) + 86400000);
      filter.createdAt = dates;
    }
    await connectDatabase();
    const [reviews, matching, stats] = await Promise.all([
      Review.find(filter).select("+contact").sort({ createdAt: -1, _id: -1 }).skip((page - 1) * 30).limit(30).lean(),
      Review.countDocuments(filter),
      Review.aggregate([
        { $match: { status: { $ne: "uploading" } } },
        { $group: {
          _id: null,
          total: { $sum: 1 },
          published: { $sum: { $cond: [{ $eq: ["$status", "approved"] }, 1, 0] } },
          fiveStar: { $sum: { $cond: [{ $eq: ["$rating", 5] }, 1, 0] } },
          lowStar: { $sum: { $cond: [{ $and: [{ $gte: ["$rating", 1] }, { $lte: ["$rating", 2] }] }, 1, 0] } },
          withPhotos: { $sum: { $cond: [{ $gt: [{ $size: { $ifNull: ["$photoIds", []] } }, 0] }, 1, 0] } },
        } },
      ]),
    ]);
    return NextResponse.json({
      success: true, matching, page,
      stats: stats[0] ?? { total: 0, published: 0, fiveStar: 0, lowStar: 0, withPhotos: 0 },
      reviews: reviews.map((review) => ({
        id: String(review._id), productId: review.productId, productName: review.productName,
        customerName: review.customerName, contact: review.contact ?? "", userId: review.userId ? String(review.userId) : "",
        rating: review.rating, comment: review.comment, status: review.status ?? "legacy",
        verifiedPurchase: review.verifiedPurchase === true, createdAt: review.createdAt,
        photos: (review.photoIds ?? []).map(reviewPhotoUrl), audit: review.audit ?? [],
        notificationStatus: review.notificationStatus ?? null,
      })),
    });
  } catch {
    console.error("[ADMIN_REVIEWS_GET] Unable to load reviews.");
    return NextResponse.json({ success: false, message: "Unable to load reviews." }, { status: 500 });
  }
}

export async function PATCH(request: Request) {
  try {
    const admin = await requireAdmin();
    if (!admin) return NextResponse.json({ success: false, message: "Unauthorized." }, { status: 401 });
    if (request.headers.get("origin") !== new URL(request.url).origin) {
      return NextResponse.json({ success: false, message: "Invalid origin." }, { status: 403 });
    }
    const body: unknown = await request.json();
    if (!body || typeof body !== "object") return NextResponse.json({ success: false, message: "Invalid request." }, { status: 400 });
    const input = body as Record<string, unknown>;
    const action = input.action ?? (input.status === "approved" ? "approve" : input.status === "rejected" ? "reject" : undefined);
    if (typeof input.id !== "string" || !/^[a-f\d]{24}$/i.test(input.id) ||
        typeof action !== "string" || !["edit", "delete", "restore", "approve", "reject", "retry-email"].includes(action)) {
      return NextResponse.json({ success: false, message: "Invalid request." }, { status: 400 });
    }
    const comment = typeof input.comment === "string" ? input.comment.replace(/[\u0000-\u001f\u007f]/g, " ").trim() : "";
    if (action === "edit" && (comment.length < 5 || comment.length > 800)) {
      return NextResponse.json({ success: false, message: "Review text must be 5–800 characters." }, { status: 400 });
    }
    await connectDatabase();
    if (action === "retry-email") {
      const existing = await Review.findById(input.id).select("notificationStatus").lean();
      if (!existing?.notificationStatus) return NextResponse.json({ success: false, message: "No notification to retry." }, { status: 404 });
      await Review.updateOne({ _id: input.id }, { $push: { audit: { adminId: admin.session.adminId, action, at: new Date() } } });
      const result = await sendReviewNotification(input.id);
      return NextResponse.json({ success: result.sent, message: result.message }, { status: result.sent ? 200 : 409 });
    }
    const changed = await changeReview(input.id, action as ReviewAction, admin.session.adminId, comment);
    if (!changed) return NextResponse.json({ success: false, message: "Review not found or action unavailable." }, { status: 404 });
    return NextResponse.json({ success: true, message: "Review updated." });
  } catch {
    console.error("[ADMIN_REVIEWS_PATCH] Unable to update review.");
    return NextResponse.json({ success: false, message: "Unable to update review." }, { status: 500 });
  }
}
