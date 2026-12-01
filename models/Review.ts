import mongoose, {
  Model,
  Schema,
} from "mongoose";

export interface ReviewDocument {
  productId: string;
  productSlug: string;
  productName: string;
  customerName: string;
  rating: number;
  comment: string;
  title?: string;
  status?: "uploading" | "pending" | "approved" | "rejected" | "deleted";
  previousStatus?: "pending" | "approved" | "rejected" | "legacy";
  userId?: mongoose.Types.ObjectId;
  verifiedPurchase?: boolean;
  photoIds?: string[];
  contact?: string;
  notificationStatus?: "pending" | "sending" | "failed" | "sent";
  notificationStartedAt?: Date;
  notificationFirstAttemptAt?: Date;
  notificationText?: string;
  audit?: Array<{ adminId: string; action: string; at: Date; previousText?: string; newText?: string }>;
  createdAt: Date;
  updatedAt: Date;
}

const reviewSchema =
  new Schema<ReviewDocument>(
    {
      productId: {
        type: String,
        required: true,
        trim: true,
        index: true,
      },

      productSlug: {
        type: String,
        required: true,
        trim: true,
      },

      productName: {
        type: String,
        required: true,
        trim: true,
      },

      customerName: {
        type: String,
        required: true,
        trim: true,
        minlength: 2,
        maxlength: 60,
      },

      rating: {
        type: Number,
        required: true,
        min: 1,
        max: 5,
      },

      comment: {
        type: String,
        required: true,
        trim: true,
        minlength: 5,
        maxlength: 800,
      },
      title: { type: String, trim: true, maxlength: 120, default: undefined },
      status: {
        type: String,
        enum: ["uploading", "pending", "approved", "rejected", "deleted"],
      },
      previousStatus: { type: String, enum: ["pending", "approved", "rejected", "legacy"] },
      userId: { type: Schema.Types.ObjectId, ref: "User" },
      verifiedPurchase: { type: Boolean, default: false },
      photoIds: { type: [String], default: undefined },
      contact: { type: String, select: false, maxlength: 254 },
      notificationStatus: { type: String, enum: ["pending", "sending", "failed", "sent"] },
      notificationStartedAt: Date,
      notificationFirstAttemptAt: Date,
      notificationText: { type: String, select: false },
      audit: { type: [{
        adminId: { type: String, required: true },
        action: { type: String, required: true },
        at: { type: Date, required: true },
        previousText: String,
        newText: String,
        _id: false,
      }], default: undefined },
    },
    {
      timestamps: true,
      versionKey: false,
    },
  );

reviewSchema.index({
  productId: 1,
  createdAt: -1,
});

const Review: Model<ReviewDocument> =
  mongoose.models.Review
    ? (mongoose.models.Review as Model<ReviewDocument>)
    : mongoose.model<ReviewDocument>(
        "Review",
        reviewSchema,
      );

export default Review;