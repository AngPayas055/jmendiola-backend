import { createHmac, randomBytes, randomInt, timingSafeEqual } from "node:crypto";
import { AdminCode, AdminSession } from "../models/admin";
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

export async function issueCode() {
  const code = randomInt(1_000_000).toString().padStart(6, "0");
  const nonce = randomBytes(16).toString("hex");
  const now = Date.now();
  try {
    // The fixed ID makes a concurrent upsert during the cooldown fail atomically.
    await AdminCode.updateOne(
      { _id: "admin", resendAfter: { $lte: new Date(now) } },
      { $set: {
        digest: digest(nonce, code), nonce, attempts: 0,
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
    await sendLoginCode(adminEmail(), code);
  } catch (error) {
    await AdminCode.updateOne({ _id: "admin", nonce }, { $set: { attempts: 5 } });
    throw error;
  }
  return true;
}

export async function verifyCode(code: string) {
  const challenge = await AdminCode.findOneAndUpdate(
    { _id: "admin", expiresAt: { $gt: new Date() }, attempts: { $lt: 5 } },
    { $inc: { attempts: 1 } },
    { returnDocument: "after" },
  ).lean();
  if (!challenge?.nonce || !challenge.digest ||
      !timingSafeEqual(Buffer.from(challenge.digest), Buffer.from(digest(challenge.nonce, code)))) {
    return null;
  }
  // Exactly one concurrent verifier can consume this challenge. Keep the cooldown.
  const result = await AdminCode.updateOne(
    { _id: "admin", nonce: challenge.nonce, digest: challenge.digest, expiresAt: { $gt: new Date() } },
    { $unset: { digest: 1 }, $set: { attempts: 5 } },
  );
  if (!result.modifiedCount) return null;
  const token = randomBytes(32).toString("hex");
  const expiresAt = new Date(Date.now() + 30 * 60_000);
  await AdminSession.create({ _id: digest("session", token), expiresAt });
  return { token, expiresAt };
}

export async function sessionId(auth?: string) {
  if (!authConfigured() || !auth || !/^Bearer [a-f0-9]{64}$/.test(auth)) return null;
  const id = digest("session", auth.slice(7));
  return await AdminSession.exists({ _id: id, expiresAt: { $gt: new Date() } }) ? id : null;
}
