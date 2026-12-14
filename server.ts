import "dotenv/config";
import express, { type ErrorRequestHandler } from "express";
import cors from "cors";
import mongoose, { Schema, model } from "mongoose";
import { projects, experiences } from "./portfolio-data";

const item = { description: String, tech: [String] };
const Portfolio = model("Portfolio", new Schema({
  _id: String,
  projects: [{ ...item, title: String, link: String, image: String, _id: false }],
  experiences: [{ ...item, role: String, company: String, period: String, _id: false }],
}));
const Stats = model("Stats", new Schema({
  _id: String, total: Number, lastVisit: Date,
}));

const app = express();
const origin = process.env.FRONTEND_ORIGIN || "http://localhost:3000";
app.use(cors({ origin }));
app.get("/health", (_, res) => {
  res.sendStatus(mongoose.connection.readyState === 1 ? 200 : 503);
});

app.get("/api/portfolio", async (_, res) => {
  const content = await Portfolio.findById("main", "projects experiences -_id");
  if (!content) return res.sendStatus(404);
  res.json(content);
});

app.post("/api/visits", async (req, res) => {
  if (req.get("Origin") !== origin) return res.sendStatus(403);
  await Stats.updateOne(
    { _id: "portfolio" },
    { $inc: { total: 1 }, $currentDate: { lastVisit: true } },
    { upsert: true },
  );
  res.sendStatus(204);
});

app.get("/api/stats", async (req, res) => {
  res.set("Cache-Control", "no-store");
  const token = process.env.STATS_TOKEN;
  if (!token || req.get("Authorization") !== "Bearer " + token) {
    return res.sendStatus(401);
  }
  const stats = await Stats.findById("portfolio", "total lastVisit -_id");
  res.json(stats ?? { total: 0, lastVisit: null });
});

const handleError: ErrorRequestHandler = (error, req, res, next) => {
  if (res.headersSent) return next(error);
  console.error(req.path, error.name);
  res.sendStatus(500);
};
app.use(handleError);

async function start() {
  const uri = process.env.MONGODB_URI;
  if (!uri) throw new Error("Set MONGODB_URI in backend/.env");
  await mongoose.connect(uri);
  await Portfolio.updateOne(
    { _id: "main" },
    { $setOnInsert: { projects, experiences } },
    { upsert: true },
  );
  const port = Number(process.env.PORT || 4000);
  app.listen(port, "0.0.0.0", () => console.log("Portfolio API listening on", port));
}

start().catch((error) => {
  console.error("API startup failed. Check MONGODB_URI and database access.", error.name);
  process.exit(1);
});
