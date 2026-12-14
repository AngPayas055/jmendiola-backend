import { model, Schema } from "mongoose";

export const User = model("User", new Schema({
  email: { type: String, required: true, unique: true, trim: true, lowercase: true },
  role: { type: String, enum: ["user", "admin"], default: "user", required: true },
  salt: { type: String, required: true },
  passwordHash: { type: String, required: true },
}, { timestamps: true }));
