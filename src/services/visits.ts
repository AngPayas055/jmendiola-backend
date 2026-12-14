import { createHash } from "node:crypto";
import { Stats } from "../models/stats";

const historyLimit = 500;
const browsers: [RegExp, string][] = [
  [/bot|crawler|spider/i, "Bot"],
  [/Edg(e|A|iOS)?\//, "Edge"],
  [/OPR\//, "Opera"],
  [/Firefox|FxiOS/, "Firefox"],
  [/Chrome|CriOS/, "Chrome"],
  [/Safari/, "Safari"],
];

export function describeVisit(agent: string, session?: string) {
  const browser = browsers.find(([pattern]) => pattern.test(agent))?.[1] ?? "Other";
  const device = /iPad|Tablet|Android(?!.*Mobile)/i.test(agent) ? "Tablet"
    : /Mobile|iPhone/i.test(agent) ? "Phone"
    : /Windows|Macintosh|Linux|CrOS/i.test(agent) ? "Desktop" : "Other";
  return {
    browser, device,
    session: session ? createHash("sha256").update(session).digest("hex").slice(0, 12) : null,
  };
}

export async function recordVisit(agent: string, session?: string) {
  const at = new Date();
  const visit = { at, ...describeVisit(agent, session) };
  // One atomic write keeps the lifetime count and bounded history together.
  await Stats.updateOne({ _id: "portfolio" }, {
    $inc: { total: 1 },
    $max: { lastVisit: at },
    $push: { recent: { $each: [visit], $sort: { at: -1 }, $slice: historyLimit } },
  }, { upsert: true });
}

export async function summary() {
  return await Stats.findById("portfolio", "total lastVisit -_id").lean()
    ?? { total: 0, lastVisit: null };
}

export async function history() {
  const stats = await Stats.findById("portfolio", "total recent -_id").lean();
  return { total: stats?.total ?? 0, visits: stats?.recent ?? [] };
}
