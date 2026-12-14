import type { ErrorRequestHandler } from "express";

export const handleError: ErrorRequestHandler = (error, req, res, next) => {
  if (res.headersSent) return next(error);
  if (error.type === "entity.too.large") return res.sendStatus(413);
  if (error.type === "entity.parse.failed") return res.sendStatus(400);
  console.error(req.path, error.name);
  res.sendStatus(500);
};
