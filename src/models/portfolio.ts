import { model, Schema } from "mongoose";

const item = { description: String, tech: [String] };
export const Portfolio = model("Portfolio", new Schema({
  _id: String,
  revision: Number,
  projects: [{ ...item, title: String, link: String, image: String, _id: false }],
  experiences: [{ ...item, role: String, company: String, period: String, _id: false }],
  about: [{ kind: String, label: String, value: String, _id: false }],
  skills: [{ name: String, _id: false }],
  services: [{
    kind: String, name: String, price: String, summary: String,
    features: [String], icon: String, _id: false,
  }],
  contact: [{ kind: String, label: String, value: String, _id: false }],
}));
