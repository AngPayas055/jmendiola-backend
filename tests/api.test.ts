import test from "node:test";
import assert from "node:assert/strict";
import { once } from "node:events";
import { randomUUID } from "node:crypto";
import { ContactMessage, ContactLimit } from "../src/models/contact";
import { SESClient } from "@aws-sdk/client-ses";
import { User } from "../src/models/user";
import { LoginWindow, AdminCode, AdminSession } from "../src/models/admin";
import { app } from "../src/app";
import { origin } from "../src/middleware/access";
import { Portfolio } from "../src/models/portfolio";
import { Stats, Visit } from "../src/models/stats";

test("private dashboard and visit history", async (t) => {
  const email = "owner@example.test";
  Object.assign(process.env, {
    OTP_SECRET: randomUUID(), AWS_ACCESS_KEY: "example",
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
  const visitor = randomUUID();
  const consent = "portfolio_analytics=yes; portfolio_visitor=" + visitor;
  const send = (session: string, Cookie = consent, Authorization = "") => fetch(url, {
    headers: { ...headers, Cookie, Authorization }, method: "POST", body: JSON.stringify({ session }),
  });
  assert.equal((await send("invalid")).status, 400);

  let account: any = new User({ email, role: "admin", salt: "old", passwordHash: "legacy" }).toObject();
  let attempts = 0;
  t.mock.method(User.collection, "findOne", async filter => account && (filter.email === account.email || String(filter._id) === String(account._id)) ? account : null);
  t.mock.method(User.collection, "insertOne", async doc => {
    account = doc;
    return { insertedId: doc._id };
  });
  t.mock.method(User.collection, "updateOne", async (_, update) => {
    Object.assign(account, update.$set);
    return { matchedCount: 1 };
  });
  t.mock.method(LoginWindow.collection, "findOneAndUpdate", async filter => ({ attempts: filter._id.startsWith("mail:") ? 1 : ++attempts }));
  t.mock.method(LoginWindow.collection, "deleteMany", async filter => { assert.equal(filter.owner, email); attempts = 0; });
  t.mock.method(AdminSession.collection, "deleteMany", async filter => { assert.equal(filter.owner, email); sessionDoc = null; });
  t.mock.method(AdminCode.collection, "deleteMany", async filter => { assert.equal(filter.owner, email); challenge = null; });
  const contactUrl = base + "/api/contact";
  const saved: any[] = [];
  const emails: any[] = [];
  let failMail = false;
  let contactCount = 0;
  t.mock.method(ContactLimit.collection, "findOneAndUpdate", async () => ({ count: contactCount }));
  t.mock.method(ContactMessage.collection, "insertOne", async doc => {
    saved.unshift(doc);
    return { insertedId: doc._id };
  });
  t.mock.method(ContactMessage.collection, "updateOne", async (filter, update) => {
    const doc = saved.find(d => d._id.equals(filter._id));
    Object.assign(doc, update.$set);
    return { modifiedCount: 1 };
  });
  t.mock.method(ContactMessage.collection, "find", () => ({ toArray: async () => saved }));
  t.mock.method(User.collection, "find", filter => {
    assert.deepEqual(filter, { role: "admin" });
    return { toArray: async () => [{ email }] };
  });
  let delivered = "";
  let challenge: any;
  let sessionDoc: any;
  t.mock.method(SESClient.prototype, "send", async command => {
    assert.deepEqual(command.input.Destination.ToAddresses, [email]);
    if (command.input.ReplyToAddresses) {
      emails.push(command.input);
      if (failMail) throw Error("SES unavailable");
      return;
    }
    delivered = command.input.Message.Body.Text.Data.match(/\d{6}/)[0];
  });
  t.mock.method(AdminCode.collection, "updateOne", async (filter, update) => {
    if (filter.resendAfter) {
      if (challenge && challenge.resendAfter > filter.resendAfter.$lte)
        throw Object.assign(new Error(), { code: 11000 });
      challenge = { ...update.$set, _id: filter._id };
    } else {
      assert.equal(filter.digest, challenge.digest);
      delete challenge.digest;
      challenge.attempts = update.$set.attempts;
    }
    return { modifiedCount: 1 };
  });
  t.mock.method(AdminCode.collection, "findOneAndUpdate", async (filter, update) => {
    if (!challenge || filter._id !== challenge._id || challenge.expiresAt <= filter.expiresAt.$gt ||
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
  const fields = { name: "Visitor", email: "guest@example.test", message: "Hello!", role: "admin", notification: "sent" };
  const contact = (values = fields) => fetch(contactUrl, { method: "POST", headers, body: JSON.stringify(values) });
  assert.equal((await fetch(contactUrl)).status, 401);
  assert.equal((await fetch(contactUrl, { method: "POST" })).status, 403);
  assert.equal((await contact({ ...fields, message: "  " })).status, 400);
  assert.equal((await contact({ ...fields, email: "bad" })).status, 400);
  assert.equal((await contact({ ...fields, message: "a".repeat(3001) })).status, 400);
  assert.equal((await contact()).status, 204);
  assert.equal(saved[0].notification, "sent");
  assert.equal(saved[0].role, undefined);
  assert.equal(emails.length, 1);
  assert.deepEqual(emails[0].Destination.ToAddresses, [email]);
  assert.deepEqual(emails[0].ReplyToAddresses, [fields.email]);
  assert.ok(emails[0].Message.Body.Text.Data.includes(fields.message));
  failMail = true;
  assert.equal((await contact()).status, 204);
  assert.equal(saved[0].notification, "failed");
  assert.equal(saved.length, 2);
  contactCount = 6;
  assert.equal((await contact()).status, 429);
  assert.equal(saved.length, 2);
  const claims = JSON.parse(Buffer.from(token.split(".")[1], "base64url").toString());
  assert.equal(claims.exp - claims.iat, 604800);
  assert.notEqual(sessionDoc._id, token);
  const auth = { headers: { Authorization: "Bearer " + token } };
  const portfolioUrl = base + "/api/portfolio";
  const update = (section: string, items: object[], revision: number, authorization = auth.headers.Authorization) =>
    fetch(portfolioUrl, {
      method: "PUT", headers: { Authorization: authorization, "Content-Type": "application/json" },
      body: JSON.stringify({ section, items, revision }),
    });
  let content: Record<string, unknown> = {};
  t.mock.method(Portfolio.collection, "findOne", async () => content);
  t.mock.method(Portfolio.collection, "updateOne", async (filter, changes) => {
    assert.equal(filter._id, "main");
    assert.equal(changes.$inc.revision, 1);
    if ((filter.revision ?? 0) !== (content.revision ?? 0)) {
      if (filter.$or) throw Object.assign(new Error("duplicate"), { code: 11000 });
      return { matchedCount: 0 };
    }
    content = { ...content, ...changes.$set, revision: Number(content.revision ?? 0) + 1 };
    return { matchedCount: 1 };
  });
  assert.equal((await fetch(portfolioUrl + "/editor")).status, 401);
  assert.equal((await update("skills", [], 0, "")).status, 401);
  assert.equal((await update("role", [], 0)).status, 400);
  assert.equal((await update("contact", [{ kind: "Link", label: "Bad", value: "javascript:void(0)" }], 0)).status, 400);
  const sample = {
    about: { kind: "Paragraph", value: "Welcome" },
    experiences: { company: "Test", role: "Dev", period: "2026", description: "Work", tech: ["React"] },
    projects: { title: "Demo", link: "https://example.com", image: "", description: "Work", tech: [] },
    skills: { name: "TypeScript" },
    services: { kind: "Package", name: "Site", price: "US$499", features: ["Page"] },
    contact: { kind: "Email", label: "Email", value: "hello@example.com" },
  };
  let version = 0;
  for (const [section, row] of Object.entries(sample)) {
    assert.equal((await update(section, [row], version++)).status, 204);
  }
  assert.equal((await update("skills", [], 0)).status, 409);
  assert.equal((await update("skills", [], 1)).status, 409);
  assert.equal((await update("skills", [{ name: "React" }], version++)).status, 204);
  assert.deepEqual((await (await fetch(portfolioUrl + "/editor", auth)).json()).skills, [{ name: "React" }]);
  assert.equal((await update("skills", [], version++)).status, 204);
  const published = await (await fetch(portfolioUrl)).json();
  assert.deepEqual(published.skills, []);
  assert.deepEqual(published.projects, [sample.projects]);
  assert.equal(published.revision, version);
  const inbox = await fetch(contactUrl, auth);
  assert.equal(inbox.status, 200);
  assert.equal(inbox.headers.get("cache-control"), "no-store");
  assert.equal((await inbox.json()).messages.length, 2);
  assert.equal((await verify(delivered)).status, 401);

  // Stub only the driver calls so Mongoose still casts the updates.
  const legacy = { at: new Date(), session: "old", browser: "Edge", device: "Desktop" };
  t.mock.method(Stats.collection, "findOne", async () => ({ total: 10, recent: [legacy] }));
  const records = new Map();
  t.mock.method(Visit.collection, "find", () => ({ toArray: async () => [...records.values()] }));
  let writes = 0;
  t.mock.method(Visit.collection, "updateOne", async (filter, update, options) => {
    writes++;
    assert.equal(options.upsert, true);
    const fields = update[0].$set;
    assert.equal(fields.duration.$max[0], "$duration");
    records.set(filter._id, Object.fromEntries(["session", "browser", "device", "visitorId"]
      .map(key => [key, fields[key].$ifNull[1]])));
    records.get(filter._id)._id = filter._id;
    return { acknowledged: true };
  });
  const session = randomUUID();
  for (const cookie of ["", "portfolio_analytics=no", consent + "; portfolio_exclude=1",
    consent + "; portfolio_admin=" + token]) assert.equal((await send(session, cookie)).status, 204);
  assert.equal((await send(session, consent, auth.headers.Authorization)).status, 204);
  assert.equal(writes, 0);
  for (const id of [session, session, randomUUID()]) assert.equal((await send(id)).status, 204);
  contactCount = 0;
  failMail = false;
  const submit = (Cookie: string, linkVisits: boolean, Authorization = "") =>
    fetch(contactUrl, { method: "POST", headers: { ...headers, Cookie, Authorization },
      body: JSON.stringify({ ...fields, session, linkVisits, visitKey: "forged" }) });
  for (const response of [
    () => submit(consent, false),
    () => submit("", true),
    () => submit(consent + "; portfolio_exclude=1", true),
    () => submit(consent, true, auth.headers.Authorization),
  ]) {
    assert.equal((await response()).status, 204);
    assert.equal(saved[0].visitKey, undefined);
  }
  assert.equal((await submit(consent, true)).status, 204);
  assert.ok(records.has(saved[0].visitKey));
  const result = await fetch(url, auth);
  assert.equal(result.headers.get("cache-control"), "no-store");
  const { visits, total, linked } = await result.json();
  assert.equal(linked.length, 1);
  assert.equal(linked[0].visitorId, visits[0].visitorId);
  assert.equal(linked[0].email, fields.email);
  assert.equal(linked[0].name, fields.name);
  assert.equal(linked[0].message, undefined);
  assert.equal(visits[0]._id, undefined);
  assert.equal(total, 12);
  assert.equal(visits[0].browser, "Safari");
  assert.equal(visits[0].device, "Phone");
  assert.notEqual(visits[0].session, visits[1].session);
  assert.equal(visits[0].visitorId, visits[1].visitorId);
  assert.notEqual(visits[0].visitorId, visitor);
  assert.equal(visits[2].session, "old");
  assert.equal(visits[2].visitorId, undefined);
  const expiry = sessionDoc.expiresAt;
  sessionDoc.expiresAt = new Date(0);
  assert.equal((await fetch(url, auth)).status, 401);
  sessionDoc.expiresAt = expiry;
  assert.equal((await fetch(base + "/api/admin/logout", { ...auth, method: "POST" })).status, 204);
  assert.equal((await fetch(url, auth)).status, 401);
  account = null;
  const password = randomUUID().slice(0, 10);
  const passwordLogin = () => post("login", { email, password });
  challenge.resendAfter = new Date(0);
  await post("request-code", { email, purpose: "register" });
  assert.equal((await verify(delivered)).status, 401);
  assert.equal((await post("register", { email, code: delivered, password: password.slice(0, 9) })).status, 400);
  assert.equal((await post("register", { email: "other@example.test", code: delivered, password })).status, 401);
  assert.equal((await post("register", { email: email.toUpperCase(), code: delivered, password, role: "admin" })).status, 204);
  assert.equal(account.role, "user");
  assert.equal(account.email, email);
  assert.notEqual(account.passwordHash, password);
  assert.equal((await post("register", { email, code: delivered, password })).status, 401);
  assert.equal((await post("login", { email, password: randomUUID() })).status, 401);
  const signed = await passwordLogin();
  assert.equal(signed.status, 200);
  const jwt = (await signed.json()).token;
  const cookieAuth = { headers: { Authorization: "Bearer " + jwt } };
  assert.equal((await fetch(url, cookieAuth)).status, 403);
  assert.equal((await fetch(contactUrl, cookieAuth)).status, 403);
  assert.equal((await fetch(portfolioUrl + "/editor", cookieAuth)).status, 403);
  assert.equal((await update("skills", [], version, cookieAuth.headers.Authorization)).status, 403);
  assert.equal((await fetch(base + "/api/stats", cookieAuth)).status, 403);
  account.role = "admin";
  assert.equal((await fetch(url, cookieAuth)).status, 200);
  account.role = "user";
  assert.equal((await fetch(url, cookieAuth)).status, 403);
  account.role = "admin";
  assert.equal((await fetch(url, { headers: { Authorization: "Bearer " + jwt + "x" } })).status, 401);
  const previousSession = sessionDoc;
  attempts = 10;
  assert.equal((await passwordLogin()).status, 429);
  await post("request-code", { email, purpose: "reset" });
  const replacement = randomUUID().slice(0, 10);
  assert.equal((await post("reset", { email, code: delivered, password: replacement.slice(0, 9) })).status, 400);
  assert.equal((await post("reset", { email, code: delivered, password: replacement })).status, 204);
  assert.equal(sessionDoc, null);
  assert.equal(account.role, 'admin');
  sessionDoc = previousSession;
  assert.equal((await fetch(url, cookieAuth)).status, 401);
  assert.equal((await passwordLogin()).status, 401);
  assert.equal((await post("login", { email, password: replacement })).status, 200);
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
