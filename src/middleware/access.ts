import type { RequestHandler } from "express";
import { sessionId } from "../services/admin";

export const origin = process.env.FRONTEND_ORIGIN || "http://localhost:3000";

export const requireOrigin: RequestHandler = (req, res, next) => {
  if (req.get("Origin") !== origin) return res.sendStatus(403);
  next();
};

export const requireSession: RequestHandler = async (req, res, next) => {
  res.set("Cache-Control", "no-store");
  const id = await sessionId(req.get("Authorization"));
  if (!id) return res.sendStatus(401);
  res.locals.sessionId = id;
  next();
};
