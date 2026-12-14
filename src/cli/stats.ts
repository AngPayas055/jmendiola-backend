import "dotenv/config";
import { createInterface } from "node:readline/promises";

async function main() {
  const url = new URL(process.argv[2] || "http://localhost:" + (process.env.PORT || 4000));
  if (url.protocol !== "https:" && url.hostname !== "localhost") throw new Error("Use HTTPS.");
  const email = process.env.ADMIN_EMAIL;
  if (!email) throw new Error("Set ADMIN_EMAIL in backend/.env");
  async function request(path: string, options: RequestInit) {
    const response = await fetch(new URL("/api/" + path, url), { ...options, redirect: "error" });
    if (!response.ok) throw new Error("Request failed with HTTP " + response.status);
    return response;
  }
  function post(path: string, code?: string) {
    return request("admin/" + path, {
      method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ email, code }),
    });
  }
  await post("request-code");
  const input = createInterface({ input: process.stdin, output: process.stdout });
  const code = await input.question("Email code: ").finally(() => input.close());
  const { token } = await (await post("verify", code.trim())).json();
  const headers = { Authorization: "Bearer " + token };
  try {
    const { total, lastVisit } = await (await request("stats", { headers })).json();
    console.log("Page loads", total);
    console.log("Latest visit", lastVisit ? new Date(lastVisit).toLocaleString() : "None");
  } finally {
    await request("admin/logout", { method: "POST", headers });
  }
}

main().catch((error) => {
  console.error(error.message);
  process.exitCode = 1;
});
