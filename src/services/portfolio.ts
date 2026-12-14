import { Portfolio } from "../models/portfolio";

export function getPortfolio() {
  return Portfolio.findById("main", "projects experiences -_id").lean();
}
