import "dotenv/config";
import { app } from "./app";
import { connectDatabase, startupHint } from "./config/database";

async function start() {
  await connectDatabase();
  const port = Number(process.env.PORT || 4000);
  app.listen(port, "0.0.0.0", () => console.log("Portfolio API listening on", port));
}

start().catch((error) => {
  console.error("API startup failed.", error.name, startupHint(error));
  process.exit(1);
});
