import { createHash } from "node:crypto";
import { ContactMessage } from "../models/contact";
import { Stats, Visit } from "../models/stats";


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


export function visitKey(visitor: string, session: string) {
  return createHash("sha256").update(visitor + ":" + session).digest("hex");
}

export async function recordVisit(agent: string, visitor: string, session: string,
  duration: number, interactions: string[]) {
  const hash = (value: string) => createHash("sha256").update(value).digest("hex");
  const metadata = { ...describeVisit(agent, session), visitorId: hash(visitor) };
  // Cumulative snapshots can arrive out of order, including before the initial POST.
  await Visit.updateOne({ _id: visitKey(visitor, session) }, [{
    $set: {
      ...Object.fromEntries(Object.entries(metadata).map(([key, value]) =>
        [key, { $ifNull: ["$" + key, value] }])),
      at: { $ifNull: ["$at", "$$NOW"] },
      duration: { $max: ["$duration", duration] },
      interactions: { $cond: [
        { $gt: [{ $size: { $ifNull: ["$interactions", []] } }, interactions.length] },
        "$interactions", { $literal: interactions },
      ] },
    },
  }], { upsert: true, updatePipeline: true });
}

export async function summary() {
  const [legacy, count, latest] = await Promise.all([
    Stats.findById("portfolio", "total lastVisit -_id").lean(),
    Visit.countDocuments(), Visit.findOne({}, "at").sort({ at: -1 }).lean(),
  ]);
  return { total: (legacy?.total ?? 0) + count, lastVisit: latest?.at ?? legacy?.lastVisit ?? null };
}

export async function history() {
  const [stats, records, contacts] = await Promise.all([
    Stats.findById("portfolio", "total recent -_id").lean(),
    Visit.find().sort({ at: -1 }).lean(),
    ContactMessage.find({ visitKey: { $exists: true } }, "visitKey name email createdAt -_id")
      .sort({ createdAt: -1 }).lean(),
  ]);
  const visitors = new Map(records.map(v => [String(v._id), v.visitorId]));
  const linked = contacts.flatMap(({ visitKey, name, email, createdAt }) => {
    const visitorId = visitKey && visitors.get(visitKey);
    return visitorId ? [{ visitorId, name, email, createdAt }] : [];
  });
  const visits = records.map(({ _id, ...visit }) => visit);
  return { total: (stats?.total ?? 0) + records.length, visits: [...visits, ...(stats?.recent ?? [])], linked };
}
