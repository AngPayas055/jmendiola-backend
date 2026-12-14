import type { RequestHandler } from "express";
import { timingSafeEqual } from "node:crypto";

export const origin = process.env.FRONTEND_ORIGIN || "http://localhost:3000";

export const requireOrigin: RequestHandler = (req, res, next) => {
  if (req.get("Origin") !== origin) return res.sendStatus(403);
  next();
};

export const requireToken: RequestHandler = (req, res, next) => {
  res.set("Cache-Control", "no-store");
  const token = process.env.STATS_TOKEN;
  const expected = Buffer.from("Bearer " + token);
  const supplied = Buffer.from(req.get("Authorization") || "");
  if (!token || token === "your-private-random-token" ||
      supplied.length !== expected.length || !timingSafeEqual(supplied, expected)) {
    return res.sendStatus(401);
  }
  next();
};
