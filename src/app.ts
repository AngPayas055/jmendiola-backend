import express from "express";
import cors from "cors";
import mongoose from "mongoose";
import { origin } from "./middleware/access";
import { handleError } from "./middleware/errors";
import { api } from "./routes/api";

export const app = express();
app.disable("x-powered-by");
app.get("/health", (_, res) => {
  res.sendStatus(mongoose.connection.readyState === 1 ? 200 : 503);
});
app.get("/admin", (_, res) => res.redirect(origin + "/admin"));
app.use("/api", cors({ origin }), api);
app.use(handleError);
