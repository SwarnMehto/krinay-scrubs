import "server-only";

import Review from "@/models/Review";
import { reviewPhotoUrl } from "@/lib/review-images";

const RETRY_WINDOW_MS = 23 * 60 * 60 * 1000;
const CLAIM_MS = 5 * 60 * 1000;

export async function sendReviewNotification(id: string) {
  const now = new Date();
  const review = await Review.findOneAndUpdate(
    {
      _id: id,
      status: { $ne: "uploading" },
      $or: [
        { notificationStatus: { $in: ["pending", "failed"] } },
        { notificationStatus: "sending", notificationStartedAt: { $lt: new Date(now.getTime() - CLAIM_MS) } },
      ],
    },
    { $set: { notificationStatus: "sending", notificationStartedAt: now } },
    { new: true },
  ).select("+contact +notificationText").lean();
  if (!review) return { sent: false, message: "Notification is already sent, unavailable, or being processed." };

  try {
    if (review.notificationFirstAttemptAt &&
        now.getTime() - new Date(review.notificationFirstAttemptAt).getTime() >= RETRY_WINDOW_MS) {
      throw new Error("Retry window expired. Check Resend delivery before handling this notification manually.");
    }
    let text = review.notificationText;
    if (!text) {
      const base = process.env.NEXT_PUBLIC_SITE_URL;
      if (!base) throw new Error("NEXT_PUBLIC_SITE_URL is not configured.");
      const adminUrl = new URL("/admin/reviews", base);
      if (adminUrl.protocol !== "https:" && adminUrl.hostname !== "localhost") {
        throw new Error("NEXT_PUBLIC_SITE_URL must use HTTPS.");
      }
      adminUrl.searchParams.set("reviewId", id);
      text = [
        `Product: ${review.productName} (${review.productId})`,
        `Customer: ${review.customerName}`,
        `Contact: ${review.contact ?? "Not provided"}`,
        `Rating: ${review.rating}/5`,
        `Review: ${review.comment}`,
        `Submitted: ${new Date(review.createdAt).toISOString()}`,
        `Photos: ${(review.photoIds ?? []).map(reviewPhotoUrl).join(", ") || "None"}`,
        `Admin: ${adminUrl.toString()}`,
      ].join("\n");
      const saved = await Review.updateOne({ _id: id, notificationStatus: "sending", notificationStartedAt: now }, {
        $set: { notificationText: text },
      });
      if (saved.matchedCount !== 1) throw new Error("Notification claim expired.");
    }
    const { resend, resendConfig } = await import("@/lib/resend");
    if (!review.notificationFirstAttemptAt) {
      const saved = await Review.updateOne({ _id: id, notificationStatus: "sending", notificationStartedAt: now }, {
        $set: { notificationFirstAttemptAt: now },
      });
      if (saved.matchedCount !== 1) throw new Error("Notification claim expired.");
    }
    const result = await resend.emails.send({
      from: resendConfig.fromEmail,
      to: "krinayclothing@gmail.com",
      subject: "New Krinay product review",
      text,
    }, { idempotencyKey: `review/${id}` });
    if (result.error) throw new Error("Email provider did not accept the notification.");
    await Review.updateOne({ _id: id, notificationStatus: "sending", notificationStartedAt: now }, {
      $set: { notificationStatus: "sent" },
    });
    return { sent: true, message: "Notification sent." };
  } catch (error) {
    console.error("[REVIEW_NOTIFICATION] Delivery failed; review remains saved.");
    await Review.updateOne({ _id: id, notificationStatus: "sending", notificationStartedAt: now }, {
      $set: { notificationStatus: "failed" },
    });
    return {
      sent: false,
      message: error instanceof Error && error.message.startsWith("Retry window expired")
        ? error.message : "Notification failed. Check configuration and retry.",
    };
  }
}
