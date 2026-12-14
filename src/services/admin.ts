import jwt from "jsonwebtoken";
import { createHmac, randomBytes, randomInt, timingSafeEqual } from "node:crypto";
import { AdminAccount, AdminCode, AdminSession } from "../models/admin";
import { sendLoginCode } from "./email";

export function adminEmail() {
  return process.env.ADMIN_EMAIL?.trim().toLowerCase() || "";
}

function digest(scope: string, value: string) {
  return createHmac("sha256", process.env.OTP_SECRET!)
    .update(JSON.stringify([adminEmail(), scope, value])).digest("hex");
}

export function authConfigured() {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(adminEmail()) &&
    (process.env.OTP_SECRET?.trim().length ?? 0) >= 32;
}

export type Purpose = "login" | "register" | "reset";

export async function issueCode(purpose: Purpose) {
  const code = randomInt(1_000_000).toString().padStart(6, "0");
  const nonce = randomBytes(16).toString("hex");
  const now = Date.now();
  try {
    // The fixed ID makes a concurrent upsert during the cooldown fail atomically.
    await AdminCode.updateOne(
      { _id: purpose, resendAfter: { $lte: new Date(now) } },
      { $set: {
        digest: digest(purpose + nonce, code), nonce, attempts: 0,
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
    await sendLoginCode(adminEmail(), code, purpose);
  } catch (error) {
    await AdminCode.updateOne({ _id: purpose, nonce }, { $set: { attempts: 5 } });
    throw error;
  }
  return true;
}

export async function verifyCode(code: string, purpose: Purpose) {
  const challenge = await AdminCode.findOneAndUpdate(
    { _id: purpose, expiresAt: { $gt: new Date() }, attempts: { $lt: 5 } },
    { $inc: { attempts: 1 } },
    { returnDocument: "after" },
  ).lean();
  if (!challenge?.nonce || !challenge.digest ||
      !timingSafeEqual(Buffer.from(challenge.digest), Buffer.from(digest(purpose + challenge.nonce, code)))) {
    return null;
  }
  // Exactly one concurrent verifier can consume this challenge. Keep the cooldown.
  const result = await AdminCode.updateOne(
    { _id: purpose, nonce: challenge.nonce, digest: challenge.digest, expiresAt: { $gt: new Date() } },
    { $unset: { digest: 1 }, $set: { attempts: 5 } },
  );
  return result.modifiedCount === 1;
}

const issuer = "portfolio-api";
const audience = "portfolio-admin";
const lifetime = 7 * 24 * 60 * 60;

// A separate signing key per allowed inbox and password version revokes old
// tokens immediately on reset, even if a password login was in progress.
function signingKey(salt: string) {
  return Buffer.from(digest("jwt-signing-v1", salt), "hex");
}

async function currentSalt() {
  return (await AdminAccount.findById(adminEmail(), "salt").lean())?.salt ?? "otp-only";
}

export async function createSession(salt?: string) {
  const id = randomBytes(32).toString("hex");
  const exp = Math.floor(Date.now() / 1000) + lifetime;
  const token = jwt.sign({ exp }, signingKey(salt ?? await currentSalt()), {
    algorithm: "HS256", issuer, audience, subject: "admin", jwtid: id,
  });
  const expiresAt = new Date(exp * 1000);
  await AdminSession.create({ _id: digest("session", id), expiresAt });
  return { token, expiresAt };
}

export async function sessionId(auth?: string) {
  if (!authConfigured() || !auth || !/^Bearer [\w-]+\.[\w-]+\.[\w-]+$/.test(auth)) return null;
  const key = signingKey(await currentSalt());
  let payload;
  try {
    payload = jwt.verify(auth.slice(7), key, {
      algorithms: ["HS256"], issuer, audience, subject: "admin",
    });
  } catch {
    return null;
  }
  if (typeof payload === "string" || !payload.jti || !payload.exp) return null;
  const id = digest("session", payload.jti);
  return await AdminSession.exists({ _id: id, expiresAt: { $gt: new Date() } }) ? id : null;
}
