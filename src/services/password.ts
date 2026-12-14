import { randomBytes, scrypt, timingSafeEqual } from "node:crypto";
import { AdminAccount, LoginWindow } from "../models/admin";

function derive(password: string, salt: string) {
  return new Promise<Buffer>((resolve, reject) => {
    scrypt(password, salt, 64, { N: 32768, r: 8, p: 3, maxmem: 64 * 1024 ** 2 },
      (error, hash) => error ? reject(error) : resolve(hash));
  });
}

export function validPassword(value: unknown): value is string {
  return typeof value === "string" && value.length >= 10 && value.length <= 128;
}

export async function setPassword(email: string, password: string, register: boolean) {
  const salt = randomBytes(16).toString("hex");
  const passwordHash = (await derive(password, salt)).toString("hex");
  if (register) {
    try {
      await AdminAccount.create({ _id: email, salt, passwordHash });
    } catch (error) {
      if ((error as { code?: number }).code === 11000) return false;
      throw error;
    }
  } else {
    const updated = await AdminAccount.updateOne({ _id: email }, { $set: { salt, passwordHash } });
    if (!updated.matchedCount) return false;
  }
  await LoginWindow.deleteMany({});
  return true;
}

export async function checkPassword(email: string, password: string) {
  const windowMs = 15 * 60_000;
  const bucket = Math.floor(Date.now() / windowMs);
  const window = await LoginWindow.findOneAndUpdate(
    { _id: String(bucket) },
    { $inc: { attempts: 1 }, $setOnInsert: { expiresAt: new Date((bucket + 1) * windowMs) } },
    { upsert: true, returnDocument: "after" },
  ).lean();
  if ((window.attempts ?? 0) > 10) return "limited";
  const account = await AdminAccount.findById(email).lean();
  if (!account) return null;
  const hash = await derive(password, account.salt);
  return timingSafeEqual(hash, Buffer.from(account.passwordHash, "hex")) ? account.salt : null;
}
