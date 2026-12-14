import type { RequestHandler } from "express";
import { history, recordVisit, summary } from "../services/visits";

export const track: RequestHandler = async (req, res) => {
  const session = req.body?.session;
  if (session !== undefined && (typeof session !== "string" ||
      !/^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/i.test(session))) {
    return res.sendStatus(400);
  }
  await recordVisit(req.get("User-Agent") ?? "", session);
  res.sendStatus(204);
};

export const stats: RequestHandler = async (_, res) => res.json(await summary());
export const visits: RequestHandler = async (_, res) => res.json(await history());
