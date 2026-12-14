import jwt from "jsonwebtoken";
import { createHmac, randomBytes, randomInt, timingSafeEqual } from "node:crypto";
import { User } from "../models/user";
import { AdminCode, AdminSession, LoginWindow } from "../models/admin";
import { sendLoginCode } from "./email";

export function normalizeEmail(value: unknown) {
  const email = typeof value === "string" ? value.trim().toLowerCase() : "";
  if (email.length > 254 || !/^[a-z0-9_+.%'-]+@[a-z0-9.-]+\.[a-z]{2,}$/.test(email)) return null;
  const [local, domain] = email.split("@");
  if (local.length > 64 || email.includes("..") || local.startsWith(".") || local.endsWith(".")) return null;
  return domain.split(".").every(label => /^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/.test(label)) ? email : null;
}

function digest(scope: string, value: string) {
  return createHmac("sha256", process.env.OTP_SECRET!)
    .update(JSON.stringify([scope, value])).digest("hex");
}

export function authConfigured() {
  return (process.env.OTP_SECRET?.trim().length ?? 0) >= 32;
}

export type Purpose = "login" | "register" | "reset";

export async function issueCode(email: string, purpose: Purpose) {
  const key = digest(purpose, email);
  const code = randomInt(1_000_000).toString().padStart(6, "0");
  const nonce = randomBytes(16).toString("hex");
  const now = Date.now();
  try {
    // The fixed ID makes a concurrent upsert during the cooldown fail atomically.
    await AdminCode.updateOne(
      { _id: key, resendAfter: { $lte: new Date(now) } },
      { $set: {
        digest: digest(key + nonce, code), owner: email, nonce, attempts: 0,
        resendAfter: new Date(now + 60_000),
        expiresAt: new Date(now + 600_000),
      } },
      { upsert: true },
    );
  } catch (error) {
    if ((error as { code?: number }).code === 11000) return false;
    throw error;
  }
  try {
    // Bound public email requests across addresses as well as per inbox.
    const hour = Math.floor(now / 3600000);
    const quota = await LoginWindow.findOneAndUpdate(
      { _id: "mail:" + hour },
      { $inc: { attempts: 1 }, $setOnInsert: { expiresAt: new Date((hour + 1) * 3600000) } },
      { upsert: true, returnDocument: "after" },
    ).lean();
    if ((quota.attempts ?? 0) > 100) {
      await AdminCode.updateOne({ _id: key, nonce }, { $set: { attempts: 5 } });
      return false;
    }
    await sendLoginCode(email, code, purpose);
  } catch (error) {
    await AdminCode.updateOne({ _id: key, nonce }, { $set: { attempts: 5 } });
    throw error;
  }
  return true;
}

export async function verifyCode(email: string, code: string, purpose: Purpose) {
  const key = digest(purpose, email);
  const challenge = await AdminCode.findOneAndUpdate(
    { _id: key, expiresAt: { $gt: new Date() }, attempts: { $lt: 5 } },
    { $inc: { attempts: 1 } },
    { returnDocument: "after" },
  ).lean();
  if (!challenge?.nonce || !challenge.digest ||
      !timingSafeEqual(Buffer.from(challenge.digest), Buffer.from(digest(key + challenge.nonce, code)))) {
    return null;
  }
  // Exactly one concurrent verifier can consume this challenge. Keep the cooldown.
  const result = await AdminCode.updateOne(
    { _id: key, nonce: challenge.nonce, digest: challenge.digest, expiresAt: { $gt: new Date() } },
    { $unset: { digest: 1 }, $set: { attempts: 5 } },
  );
  return result.modifiedCount === 1;
}

const issuer = "portfolio-api";
const audience = "portfolio-admin";
const lifetime = 7 * 24 * 60 * 60;

function signingKey() {
  return Buffer.from(digest("jwt-signing-v2", issuer), "hex");
}

export async function createSession(user: { _id: unknown; email: string; salt: string }) {
  const id = randomBytes(32).toString("hex");
  const exp = Math.floor(Date.now() / 1000) + lifetime;
  const token = jwt.sign({ exp }, signingKey(), {
    algorithm: "HS256", issuer, audience, subject: String(user._id), jwtid: id,
  });
  const expiresAt = new Date(exp * 1000);
  // Binding the session ID to the password salt also revokes racing logins on reset.
  await AdminSession.create({ _id: digest(user.salt, id), owner: user.email, expiresAt });
  return { token, expiresAt };
}

export async function readSession(auth?: string) {
  if (!authConfigured() || !auth || !/^Bearer [\w-]+\.[\w-]+\.[\w-]+$/.test(auth)) return null;
  let payload;
  try {
    payload = jwt.verify(auth.slice(7), signingKey(), { algorithms: ["HS256"], issuer, audience });
  } catch {
    return null;
  }
  if (typeof payload === "string" || !payload.jti || !payload.exp || !payload.sub ||
      !/^[a-f0-9]{24}$/.test(payload.sub)) return null;
  const user = await User.findById(payload.sub, "email role salt").lean();
  if (!user) return null;
  const id = digest(user.salt, payload.jti);
  const active = await AdminSession.exists({ _id: id, owner: user.email, expiresAt: { $gt: new Date() } });
  return active ? { id, role: user.role } : null;
}
