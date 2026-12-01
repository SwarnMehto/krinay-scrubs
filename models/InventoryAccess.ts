import { Schema, model, models, type InferSchemaType, type Model } from "mongoose";

const schema = new Schema({
  _id: { type: String, required: true },
  expiresAt: { type: Date, required: true, index: { expires: 0 } },
  email: String,
  hash: String,
  count: Number,
}, { versionKey: false });

type InventoryAccessDocument = InferSchemaType<typeof schema>;
export default (models.InventoryAccess as Model<InventoryAccessDocument>) ||
  model<InventoryAccessDocument>("InventoryAccess", schema);
