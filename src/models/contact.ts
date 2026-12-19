import { model, Schema } from "mongoose";

export const ContactMessage = model("ContactMessage", new Schema({
  name: { type: String, required: true, maxlength: 80 },
  email: { type: String, required: true, maxlength: 254 },
  message: { type: String, required: true, maxlength: 3000 },
  visitKey: { type: String, select: false, index: true, sparse: true },
  notification: { type: String, enum: ["pending", "sent", "partial", "failed"], default: "pending" },
}, { timestamps: true }));

export const ContactLimit = model("ContactLimit", new Schema({
  _id: String,
  count: Number,
  expiresAt: { type: Date, expires: 0 },
}));
