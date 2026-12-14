import type { RequestHandler } from "express";
import { readSession } from "../services/admin";

export const origin = process.env.FRONTEND_ORIGIN || "http://localhost:3000";

export const requireOrigin: RequestHandler = (req, res, next) => {
  if (req.get("Origin") !== origin) return res.sendStatus(403);
  next();
};

export const requireSession: RequestHandler = async (req, res, next) => {
  res.set("Cache-Control", "no-store");
  const session = await readSession(req.get("Authorization"));
  if (!session) return res.sendStatus(401);
  res.locals.sessionId = session.id;
  res.locals.role = session.role;
  next();
};

export const requireAdmin: RequestHandler = (_, res, next) => {
  if (res.locals.role !== "admin") return res.sendStatus(403);
  next();
};
