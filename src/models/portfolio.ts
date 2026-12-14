import { model, Schema } from "mongoose";

const item = { description: String, tech: [String] };
export const Portfolio = model("Portfolio", new Schema({
  _id: String,
  projects: [{ ...item, title: String, link: String, image: String, _id: false }],
  experiences: [{ ...item, role: String, company: String, period: String, _id: false }],
}));
