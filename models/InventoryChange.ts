import { Schema, model, models, type InferSchemaType, type Model } from "mongoose";

const schema = new Schema({
  productId: { type: String, required: true },
  productName: { type: String, required: true },
  color: { type: String, required: true },
  part: { type: String, enum: ["top", "bottom"], required: true },
  size: { type: String, required: true },
  previousStock: { type: Number, default: null },
  newStock: { type: Number, required: true },
  actor: { type: String, required: true },
}, { timestamps: true });

schema.index({ createdAt: -1 });
type InventoryChangeDocument = InferSchemaType<typeof schema>;
export default (models.InventoryChange as Model<InventoryChangeDocument>) ||
  model<InventoryChangeDocument>("InventoryChange", schema);
