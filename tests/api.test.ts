import test from "node:test";
import assert from "node:assert/strict";
import { once } from "node:events";
import { randomUUID } from "node:crypto";
import { Script } from "node:vm";
import { app } from "../src/app";
import { origin } from "../src/middleware/access";
import { Portfolio } from "../src/models/portfolio";
import { Stats } from "../src/models/stats";

test("private dashboard and visit history", async (t) => {
  const token = randomUUID();
  process.env.STATS_TOKEN = token;
  const server = app.listen(0, "127.0.0.1");
  t.after(() => server.close());
  await once(server, "listening");
  const address = server.address();
  assert.ok(address && typeof address !== "string");
  const base = "http://127.0.0.1:" + address.port;
  const url = base + "/api/visits";
  const auth = { headers: { Authorization: "Bearer " + token } };
  const page = await fetch(base + "/admin");
  assert.equal(page.status, 200);
  const html = await page.text();
  assert.ok(!html.includes(token));
  new Script(html.split("<script>")[1].split("</script>")[0]);
  assert.equal((await fetch(url)).status, 401);
  assert.equal((await fetch(base + "/api/stats")).status, 401);
  assert.equal((await fetch(url, { method: "POST" })).status, 403);
  const headers = { Origin: origin, "Content-Type": "application/json",
    "User-Agent": "iPhone Mobile Safari/123" };
  const send = (session: string) => fetch(url, {
    headers, method: "POST", body: JSON.stringify({ session }),
  });
  assert.equal((await send("invalid")).status, 400);

  // Stub only the driver calls so Mongoose still casts the updates.
  const recent: object[] = [];
  t.mock.method(Stats.collection, "findOne", async () => ({
    total: 10 + recent.length, recent: recent.length ? recent : undefined,
  }));
  t.mock.method(Stats.collection, "updateOne", async (_, update, options) => {
    assert.equal(options.upsert, true);
    assert.equal(update.$inc.total, 1);
    const push = update.$push.recent;
    assert.equal(push.$slice, 500);
    assert.equal(push.$sort.at, -1);
    assert.deepEqual(push.$each[0].at, update.$max.lastVisit);
    recent.unshift(push.$each[0]);
    return { acknowledged: true };
  });
  assert.deepEqual(await (await fetch(url, auth)).json(), { total: 10, visits: [] });
  const session = randomUUID();
  for (let i = 0; i < 2; i++) assert.equal((await send(session)).status, 204);
  const result = await fetch(url, auth);
  assert.equal(result.headers.get("cache-control"), "no-store");
  const { visits, total } = await result.json();
  assert.equal(total, 12);
  assert.equal(visits[0].browser, "Safari");
  assert.equal(visits[0].device, "Phone");
  assert.equal(visits[0].session, visits[1].session);
  assert.match(visits[0].session, /^[a-f0-9]{12}$/);
  assert.deepEqual(Object.keys(visits[0]).sort(), ["at", "browser", "device", "session"]);
  assert.equal((await fetch(url, { method: "POST", headers: { Origin: origin } })).status, 204);
});

test("portfolio reflects database changes and never substitutes seed data", async (t) => {
  const server = app.listen(0, "127.0.0.1");
  t.after(() => server.close());
  await once(server, "listening");
  const address = server.address();
  assert.ok(address && typeof address !== "string");
  const url = "http://127.0.0.1:" + address.port + "/api/portfolio";
  let document: object | null = null;
  t.mock.method(Portfolio.collection, "findOne", async (filter) => {
    assert.equal(filter._id, "main");
    return document;
  });
  assert.equal((await fetch(url)).status, 404);
  document = { projects: [{ title: randomUUID() }], experiences: [] };
  assert.deepEqual(await (await fetch(url)).json(), document);
});
