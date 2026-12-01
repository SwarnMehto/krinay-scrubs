import mongoose, { Schema, type Model } from "mongoose";

interface ReviewRateLimitDocument {
  _id: string;
  count: number;
  expiresAt: Date;
}

const schema = new Schema<ReviewRateLimitDocument>({
  _id: String,
  count: { type: Number, required: true },
  expiresAt: { type: Date, required: true },
}, { versionKey: false });

schema.index({ expiresAt: 1 }, { expireAfterSeconds: 0 });

export default (mongoose.models.ReviewRateLimit as Model<ReviewRateLimitDocument>) ||
  mongoose.model<ReviewRateLimitDocument>("ReviewRateLimit", schema);
