import { contact, inbox } from "../controllers/contact";
import { requestCode, verify, logout, login, savePassword } from "../controllers/admin";
import { Router, json } from "express";
import { portfolio, editor, updatePortfolio } from "../controllers/portfolio";
import { stats, track, visits } from "../controllers/visits";
import { requireAdmin, requireOrigin, requireSession } from "../middleware/access";

export const api = Router();
api.use("/admin", json({ limit: "1kb" }), (_, res, next) => {
  res.set("Cache-Control", "no-store");
  next();
});
api.post("/admin/request-code", requestCode);
api.post("/admin/verify", verify);
api.post("/admin/login", login);
api.post("/admin/register", savePassword("register"));
api.post("/admin/reset", savePassword("reset"));
api.post("/admin/logout", requireSession, logout);
api.post("/contact", requireOrigin, json({ limit: "24kb" }), contact);
api.get("/contact", requireSession, requireAdmin, inbox);
api.get("/portfolio", portfolio);
api.get("/portfolio/editor", requireSession, requireAdmin, editor);
api.put("/portfolio", requireSession, requireAdmin, json({ limit: "3mb" }), updatePortfolio);
api.post("/visits", requireOrigin, json({ limit: "1kb" }), track);
api.get("/visits", requireSession, requireAdmin, visits);
api.get("/stats", requireSession, requireAdmin, stats);
