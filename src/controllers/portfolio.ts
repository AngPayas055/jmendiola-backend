import type { RequestHandler } from "express";
import { getPortfolio, saveSection } from "../services/portfolio";

export const portfolio: RequestHandler = async (_, res) => {
  res.set("Cache-Control", "no-store");
  const content = await getPortfolio();
  if (!content) return res.sendStatus(404);
  res.json(content);
};

export const editor: RequestHandler = async (_, res) => {
  res.json((await getPortfolio()) ?? {});
};

export const updatePortfolio: RequestHandler = async (req, res) => {
  const { section, items, revision } = req.body ?? {};
  res.sendStatus(await saveSection(section, items, revision));
};
