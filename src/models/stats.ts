import { model, Schema } from "mongoose";

const visit = new Schema({
  at: { type: Date, required: true },
  session: String,
  browser: String,
  device: String,
}, { _id: false });

export const Stats = model("Stats", new Schema({
  _id: String,
  total: Number,
  lastVisit: Date,
  recent: { type: [visit], default: undefined },
}));
