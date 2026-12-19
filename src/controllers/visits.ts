import type { Request, RequestHandler } from "express";
import { history, recordVisit, summary } from "../services/visits";

import { readSession } from "../services/admin";

const uuid = /^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/;
const actions = new Set(["Home", "About", "Experience", "Projects", "Skills", "Services",
  "Contact", "Link", "Button", "Car control", "Portfolio"]);

export async function eligibleVisitor(req: Request) {
  const cookies = (req.get("Cookie") ?? "").split(/;\s*/);
  if (cookies.includes("portfolio_exclude=1") || !cookies.includes("portfolio_analytics=yes"))
    return null;
  const token = cookies.find(c => c.startsWith("portfolio_admin="))?.slice(16);
  const auth = req.get("Authorization");
  if ((auth && (await readSession(auth))?.role === "admin") ||
      (token && (await readSession("Bearer " + token))?.role === "admin"))
    return null;

  const visitor = cookies.find(c => c.startsWith("portfolio_visitor="))?.slice(18);
  return visitor && uuid.test(visitor) ? visitor : "";
}

export function validSession(value: unknown): value is string {
  return typeof value === "string" && uuid.test(value);
}

export const track: RequestHandler = async (req, res) => {
  const visitor = await eligibleVisitor(req);
  if (visitor === null) return res.sendStatus(204);
  if (req.body?.check === true) return res.sendStatus(200);
  const { session, duration = 0, interactions = [] } = req.body ?? {};
  if (!visitor || !validSession(session) ||
      !Number.isSafeInteger(duration) || duration < 0 || duration > 31536000 ||
      !Array.isArray(interactions) || interactions.length > 50 ||
      interactions.some(action => !actions.has(action))) return res.sendStatus(400);
  await recordVisit(req.get("User-Agent") ?? "", visitor, session, duration, interactions);
  res.sendStatus(204);
};

export const stats: RequestHandler = async (_, res) => res.json(await summary());
export const visits: RequestHandler = async (_, res) => res.json(await history());
