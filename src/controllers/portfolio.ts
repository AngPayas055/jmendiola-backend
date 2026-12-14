import type { RequestHandler } from "express";
import { getPortfolio } from "../services/portfolio";

export const portfolio: RequestHandler = async (_, res) => {
  const content = await getPortfolio();
  if (!content) return res.sendStatus(404);
  res.json(content);
};
