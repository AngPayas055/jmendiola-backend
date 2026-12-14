import express from "express";
import cors from "cors";
import mongoose from "mongoose";
import { resolve } from "node:path";
import { origin } from "./middleware/access";
import { handleError } from "./middleware/errors";
import { api } from "./routes/api";

export const app = express();
app.disable("x-powered-by");
app.get("/health", (_, res) => {
  res.sendStatus(mongoose.connection.readyState === 1 ? 200 : 503);
});
app.get("/admin", (_, res) => {
  res.set({
    "Cache-Control": "no-store",
    "X-Robots-Tag": "noindex",
    "Content-Security-Policy": "default-src 'none'; style-src 'unsafe-inline'; script-src 'unsafe-inline'; connect-src 'self'; frame-ancestors 'none'; form-action 'none'; base-uri 'none'",
  });
  res.sendFile(resolve(__dirname, "../public/admin.html"));
});
app.use("/api", cors({ origin }), api);
app.use(handleError);
