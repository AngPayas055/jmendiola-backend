import type { RequestHandler } from "express";
import { User } from "../models/user";
import { AdminCode, AdminSession } from "../models/admin";
import { normalizeEmail, authConfigured, createSession, issueCode, verifyCode } from "../services/admin";
import { mailConfigured } from "../services/email";
import { checkPassword, setPassword, validPassword } from "../services/password";

function validCode(code: unknown): code is string {
  return typeof code === "string" && /^\d{6}$/.test(code);
}

export const requestCode: RequestHandler = async (req, res) => {
  if (!authConfigured() || !mailConfigured()) return res.sendStatus(503);
  const email = normalizeEmail(req.body?.email);
  const { purpose = "login" } = req.body ?? {};
  if (!["register", "reset", "login"].includes(purpose)) return res.sendStatus(400);
  if (!email) return res.sendStatus(400);
  const exists = await User.exists({ email });
  if (Boolean(exists) === (purpose === "register")) return res.sendStatus(202);
  if (!await issueCode(email, purpose)) return res.set("Retry-After", "60").sendStatus(429);
  res.sendStatus(202);
};

export const verify: RequestHandler = async (req, res) => {
  if (!authConfigured()) return res.sendStatus(503);
  const email = normalizeEmail(req.body?.email);
  const { code } = req.body ?? {};
  if (!email || !validCode(code) || !await verifyCode(email, code, "login")) return res.sendStatus(401);
  const user = await User.findOne({ email }, "email salt").lean();
  if (!user) return res.sendStatus(401);
  res.json(await createSession(user));
};

export function savePassword(purpose: "register" | "reset"): RequestHandler {
  return async (req, res) => {
    if (!authConfigured()) return res.sendStatus(503);
    const email = normalizeEmail(req.body?.email);
    const { code, password } = req.body ?? {};
    if (!validPassword(password)) return res.sendStatus(400);
    if (!email || !validCode(code) || !await verifyCode(email, code, purpose)) return res.sendStatus(401);
    if (!await setPassword(email, password, purpose === "register")) return res.sendStatus(409);
    await Promise.all([AdminSession.deleteMany({ owner: email }), AdminCode.deleteMany({ owner: email })]);
    res.sendStatus(204);
  };
}

export const login: RequestHandler = async (req, res) => {
  if (!authConfigured()) return res.sendStatus(503);
  const email = normalizeEmail(req.body?.email);
  const { password } = req.body ?? {};
  if (!email || !validPassword(password)) return res.sendStatus(401);
  const user = await checkPassword(email, password);
  if (user === "limited") return res.sendStatus(429);
  if (!user) return res.sendStatus(401);
  res.json(await createSession(user));
};

export const logout: RequestHandler = async (_, res) => {
  await AdminSession.deleteOne({ _id: res.locals.sessionId });
  res.sendStatus(204);
};
