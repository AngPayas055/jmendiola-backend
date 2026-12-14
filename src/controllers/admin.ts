import type { RequestHandler } from "express";
import { AdminSession } from "../models/admin";
import { adminEmail, authConfigured, issueCode, verifyCode } from "../services/admin";
import { mailConfigured } from "../services/email";

export const requestCode: RequestHandler = async (req, res) => {
  if (!authConfigured() || !mailConfigured()) return res.sendStatus(503);
  const email = req.body?.email;
  if (typeof email !== "string" || email.trim().toLowerCase() !== adminEmail()) {
    return res.sendStatus(202);
  }
  if (!await issueCode()) return res.set("Retry-After", "60").sendStatus(429);
  res.sendStatus(202);
};

export const verify: RequestHandler = async (req, res) => {
  if (!authConfigured()) return res.sendStatus(503);
  const { email, code } = req.body ?? {};
  if (typeof email !== "string" || email.trim().toLowerCase() !== adminEmail() ||
      typeof code !== "string" || !/^\d{6}$/.test(code)) return res.sendStatus(401);
  const session = await verifyCode(code);
  if (!session) return res.sendStatus(401);
  res.json(session);
};

export const logout: RequestHandler = async (_, res) => {
  await AdminSession.deleteOne({ _id: res.locals.sessionId });
  res.sendStatus(204);
};
