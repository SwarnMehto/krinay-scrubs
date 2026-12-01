import "server-only";

import mongoose from "mongoose";
import Review from "@/models/Review";

export type ReviewAction = "edit" | "delete" | "restore" | "approve" | "reject";

export async function changeReview(id: string, action: ReviewAction, adminId: string, comment?: string) {
  const filter = {
    _id: new mongoose.Types.ObjectId(id),
    status: action === "restore" ? "deleted" : { $nin: ["uploading", "deleted"] },
  };
  const entry: Record<string, unknown> = {
    adminId: { $literal: adminId },
    action: { $literal: action },
    at: new Date(),
  };
  const set: Record<string, unknown> = {};
  set.updatedAt = new Date();
  if (action === "edit") {
    entry.previousText = "$comment";
    entry.newText = { $literal: comment };
    set.comment = { $literal: comment };
  } else if (action === "delete") {
    set.previousStatus = { $ifNull: ["$status", "legacy"] };
    set.status = "deleted";
  } else if (action === "restore") {
    set.status = { $cond: [{ $eq: ["$previousStatus", "legacy"] }, "$$REMOVE", "$previousStatus"] };
    set.previousStatus = "$$REMOVE";
  } else {
    set.status = action === "approve" ? "approved" : "rejected";
  }
  set.audit = { $concatArrays: [{ $ifNull: ["$audit", []] }, [entry]] };
  return Review.collection.findOneAndUpdate(filter, [{ $set: set }], { returnDocument: "after" });
}
