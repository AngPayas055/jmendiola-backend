import { model, Schema } from "mongoose";

export const AdminCode = model("AdminCode", new Schema({
  _id: String,
  digest: String,
  nonce: String,
  attempts: Number,
  resendAfter: Date,
  expiresAt: { type: Date, expires: 0 },
}));

export const AdminSession = model("AdminSession", new Schema({
  _id: String,
  expiresAt: { type: Date, expires: 0 },
}));
