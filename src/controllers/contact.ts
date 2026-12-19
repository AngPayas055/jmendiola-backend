import type { RequestHandler } from "express";
import { eligibleVisitor, validSession } from "./visits";
import { visitKey } from "../services/visits";
import { normalizeEmail } from "../services/admin";
import { listMessages, submitMessage } from "../services/contact";

export const contact: RequestHandler = async (req, res) => {
  const body = req.body ?? {};
  if (body.website) return res.sendStatus(204);
  const name = typeof body.name === "string" ? body.name.trim() : "";
  const message = typeof body.message === "string" ? body.message.trim() : "";
  const email = normalizeEmail(body.email);
  if (!name || name.length > 80 || /[\r\n\0]/.test(name) || !email ||
      !message || message.length > 3000 || message.includes("\0")) return res.sendStatus(400);
  let key: string | undefined;
  if (body.linkVisits === true && validSession(body.session)) {
    const visitor = await eligibleVisitor(req);
    if (visitor) key = visitKey(visitor, body.session);
  }
  const accepted = await submitMessage({ name, email, message }, key);
  res.sendStatus(accepted ? 204 : 429);
};

export const inbox: RequestHandler = async (req, res) => {
  const before = req.query.before;
  if (before !== undefined && (typeof before !== "string" || !/^[a-f0-9]{24}$/.test(before))) {
    return res.sendStatus(400);
  }
  res.json(await listMessages(before));
};
