import test from "node:test";
import assert from "node:assert/strict";
import { once } from "node:events";
import { randomUUID } from "node:crypto";
import { SESClient } from "@aws-sdk/client-ses";
import { AdminCode, AdminSession } from "../src/models/admin";
import { app } from "../src/app";
import { origin } from "../src/middleware/access";
import { Portfolio } from "../src/models/portfolio";
import { Stats } from "../src/models/stats";

test("private dashboard and visit history", async (t) => {
  const email = "owner@example.test";
  Object.assign(process.env, {
    ADMIN_EMAIL: email, OTP_SECRET: randomUUID(), AWS_ACCESS_KEY: "example",
    AWS_SECRET_ACCESS_KEY: "example", AWS_REGION: "us-east-1", AWS_SENDER: email,
  });
  const server = app.listen(0, "127.0.0.1");
  t.after(() => server.close());
  await once(server, "listening");
  const address = server.address();
  assert.ok(address && typeof address !== "string");
  const base = "http://127.0.0.1:" + address.port;
  const url = base + "/api/visits";
  const page = await fetch(base + "/admin", { redirect: "manual" });
  assert.equal(page.headers.get("location"), origin + "/admin");
  assert.equal((await fetch(url)).status, 401);
  assert.equal((await fetch(base + "/api/stats")).status, 401);
  assert.equal((await fetch(url, { method: "POST" })).status, 403);
  const headers = { Origin: origin, "Content-Type": "application/json",
    "User-Agent": "iPhone Mobile Safari/123" };
  const send = (session: string) => fetch(url, {
    headers, method: "POST", body: JSON.stringify({ session }),
  });
  assert.equal((await send("invalid")).status, 400);

  let delivered = "";
  let challenge: any;
  let sessionDoc: any;
  t.mock.method(SESClient.prototype, "send", async command => {
    assert.deepEqual(command.input.Destination.ToAddresses, [email]);
    delivered = command.input.Message.Body.Text.Data.match(/\d{6}/)[0];
  });
  t.mock.method(AdminCode.collection, "updateOne", async (filter, update) => {
    if (filter.resendAfter) {
      if (challenge && challenge.resendAfter > filter.resendAfter.$lte)
        throw Object.assign(new Error(), { code: 11000 });
      challenge = { ...update.$set };
    } else {
      assert.equal(filter.digest, challenge.digest);
      delete challenge.digest;
      challenge.attempts = update.$set.attempts;
    }
    return { modifiedCount: 1 };
  });
  t.mock.method(AdminCode.collection, "findOneAndUpdate", async (filter, update) => {
    if (!challenge || challenge.expiresAt <= filter.expiresAt.$gt ||
        challenge.attempts >= filter.attempts.$lt) return null;
    challenge.attempts += update.$inc.attempts;
    return { ...challenge };
  });
  t.mock.method(AdminSession.collection, "insertOne", async doc => {
    sessionDoc = doc;
    return { insertedId: doc._id };
  });
  t.mock.method(AdminSession.collection, "findOne", async filter =>
    sessionDoc && filter._id === sessionDoc._id && sessionDoc.expiresAt > filter.expiresAt.$gt ? sessionDoc : null);
  t.mock.method(AdminSession.collection, "deleteOne", async filter => {
    assert.equal(filter._id, sessionDoc._id);
    sessionDoc = null;
    return { deletedCount: 1 };
  });
  const post = (action: string, body: object) => fetch(base + "/api/admin/" + action, {
    method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body),
  });
  const issue = () => post("request-code", { email });
  const verify = (code: string) => post("verify", { email, code });
  assert.equal((await post("request-code", { email: "other@example.test" })).status, 202);
  assert.equal(delivered, "");
  assert.equal((await issue()).status, 202);
  assert.match(delivered, /^\d{6}$/);
  assert.notEqual(challenge.digest, delivered);
  assert.equal((await issue()).status, 429);
  for (let i = 0; i < 5; i++) {
    assert.equal((await verify(delivered === "123456" ? "654321" : "123456")).status, 401);
  }
  assert.equal((await verify(delivered)).status, 401);
  challenge.resendAfter = new Date(0);
  await issue();
  challenge.expiresAt = new Date(0);
  assert.equal((await verify(delivered)).status, 401);
  challenge.resendAfter = new Date(0);
  await issue();
  const login = await verify(delivered);
  assert.equal(login.status, 200);
  const { token } = await login.json();
  assert.notEqual(sessionDoc._id, token);
  const auth = { headers: { Authorization: "Bearer " + token } };
  assert.equal((await verify(delivered)).status, 401);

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
  const expiry = sessionDoc.expiresAt;
  sessionDoc.expiresAt = new Date(0);
  assert.equal((await fetch(url, auth)).status, 401);
  sessionDoc.expiresAt = expiry;
  assert.equal((await fetch(base + "/api/admin/logout", { ...auth, method: "POST" })).status, 204);
  assert.equal((await fetch(url, auth)).status, 401);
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
