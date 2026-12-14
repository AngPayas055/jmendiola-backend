import type { RequestHandler } from "express";
import { AdminAccount, AdminCode, AdminSession } from "../models/admin";
import { adminEmail, authConfigured, createSession, issueCode, verifyCode } from "../services/admin";
import { mailConfigured } from "../services/email";
import { checkPassword, setPassword, validPassword } from "../services/password";

function allowed(email: unknown) {
  return typeof email === "string" && email.trim().toLowerCase() === adminEmail();
}

function validCode(code: unknown): code is string {
  return typeof code === "string" && /^\d{6}$/.test(code);
}

export const requestCode: RequestHandler = async (req, res) => {
  if (!authConfigured() || !mailConfigured()) return res.sendStatus(503);
  const { email, purpose = "login" } = req.body ?? {};
  if (!["register", "reset", "login"].includes(purpose)) return res.sendStatus(400);
  if (!allowed(email)) return res.sendStatus(202);
  if (purpose !== "login") {
    const exists = await AdminAccount.exists({ _id: adminEmail() });
    if (Boolean(exists) !== (purpose === "reset")) return res.sendStatus(202);
  }
  if (!await issueCode(purpose)) return res.set("Retry-After", "60").sendStatus(429);
  res.sendStatus(202);
};

export const verify: RequestHandler = async (req, res) => {
  if (!authConfigured()) return res.sendStatus(503);
  const { email, code } = req.body ?? {};
  if (!allowed(email) || !validCode(code) || !await verifyCode(code, "login")) return res.sendStatus(401);
  res.json(await createSession());
};

export function savePassword(purpose: "register" | "reset"): RequestHandler {
  return async (req, res) => {
    if (!authConfigured()) return res.sendStatus(503);
    const { email, code, password } = req.body ?? {};
    if (!validPassword(password)) return res.sendStatus(400);
    if (!allowed(email) || !validCode(code) || !await verifyCode(code, purpose)) return res.sendStatus(401);
    if (!await setPassword(adminEmail(), password, purpose === "register")) return res.sendStatus(409);
    await Promise.all([AdminSession.deleteMany({}), AdminCode.deleteMany({})]);
    res.sendStatus(204);
  };
}

export const login: RequestHandler = async (req, res) => {
  if (!authConfigured()) return res.sendStatus(503);
  const { email, password } = req.body ?? {};
  if (!allowed(email) || !validPassword(password)) return res.sendStatus(401);
  const salt = await checkPassword(adminEmail(), password);
  if (salt === "limited") return res.sendStatus(429);
  if (!salt) return res.sendStatus(401);
  res.json(await createSession(salt));
};

export const logout: RequestHandler = async (_, res) => {
  await AdminSession.deleteOne({ _id: res.locals.sessionId });
  res.sendStatus(204);
};
