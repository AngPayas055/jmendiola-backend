import { Router, json } from "express";
import { portfolio } from "../controllers/portfolio";
import { stats, track, visits } from "../controllers/visits";
import { requireOrigin, requireToken } from "../middleware/access";

export const api = Router();
api.get("/portfolio", portfolio);
api.post("/visits", requireOrigin, json({ limit: "1kb" }), track);
api.get("/visits", requireToken, visits);
api.get("/stats", requireToken, stats);
