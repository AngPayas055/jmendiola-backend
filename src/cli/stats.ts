import "dotenv/config";

async function main() {
  const api = process.argv[2] || "http://localhost:" + (process.env.PORT || 4000);
  const token = process.env.STATS_TOKEN;
  if (!token) throw new Error("Set STATS_TOKEN in backend/.env");
  const url = new URL("/api/stats", api);
  if (url.protocol !== "https:" && url.hostname !== "localhost") {
    throw new Error("Use HTTPS for remote stats");
  }
  const response = await fetch(url, {
    headers: { Authorization: "Bearer " + token },
    redirect: "error",
  });
  if (!response.ok) throw new Error("Stats request failed with HTTP " + response.status);
  const { total, lastVisit } = await response.json();
  console.log("Page loads", total);
  console.log("Latest visit", lastVisit ? new Date(lastVisit).toLocaleString() : "None");
}

main().catch((error) => {
  console.error(error.message);
  process.exitCode = 1;
});
