import { model, Schema } from "mongoose";

const visit = new Schema({
  at: { type: Date, required: true },
  session: String,
  visitorId: String,
  duration: Number,
  interactions: { type: [String], default: undefined },
  browser: String,
  device: String,
}, { _id: false });

export const Stats = model("Stats", new Schema({
  _id: String,
  total: Number,
  lastVisit: Date,
  recent: { type: [visit], default: undefined },
}));

// Keep the original bounded array intact. New sessions have independent, unique keys.
const record = visit.clone();
record.add({ _id: String });
record.index({ at: -1 });
export const Visit = model("Visit", record);
