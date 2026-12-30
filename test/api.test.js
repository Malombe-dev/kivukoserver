// Run: npm test  (downloads a temporary MongoDB, or set MONGODB_TEST_URI to use your own)
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import mongoose from "mongoose";

Object.assign(process.env, {
  JWT_SECRET: "test-secret-".repeat(4),
  DATA_KEY: "ab".repeat(32),
  PAYMENTS_ENABLED: "false",
});

let server, memory, base, cookie = "";

before(async () => {
  let uri = process.env.MONGODB_TEST_URI;
  if (!uri) {
    const { MongoMemoryServer } = await import("mongodb-memory-server");
    memory = await MongoMemoryServer.create();
    uri = memory.getUri();
  }
  await mongoose.connect(uri, { dbName: `kivuko_test_${Date.now()}` });
  const { default: User } = await import("../src/models/User.js");
  await User.init();
  const { default: app } = await import("../src/app.js");
  server = app.listen(0);
  base = `http://127.0.0.1:${server.address().port}/api`;
});

after(async () => {
  server?.close();
  await mongoose.connection.dropDatabase();
  await mongoose.disconnect();
  await memory?.stop();
});

async function call(path, method = "GET", body, headers = {}) {
  const res = await fetch(base + path, {
    method,
    headers: { "Content-Type": "application/json", cookie, ...headers },
    body: body && JSON.stringify(body),
  });
  const set = res.headers.get("set-cookie");
  if (set) cookie = set.split(";")[0];
  const text = await res.text();
  let data;
  try { data = JSON.parse(text); } catch { data = text; }
  return { status: res.status, data };
}

const person = {
  name: "Amina Test", email: "amina@example.com", password: "long-password-1",
  country: "KE", workType: "Translation", payoutMethod: "Mobile money", payoutDetail: "0712345678",
  acceptTerms: true, over18: true,
};

test("signup requires terms and age", async () => {
  assert.equal((await call("/auth/register", "POST", { ...person, acceptTerms: false })).status, 400);
  assert.equal((await call("/auth/register", "POST", { ...person, over18: false })).status, 400);
});

test("signup stores consent and hides secrets", async () => {
  const res = await call("/auth/register", "POST", person);
  assert.equal(res.status, 201);
  assert.equal(res.data.user.payoutHint, "••••5678");
  assert.equal(res.data.user.consent.marketing, false);
  assert.ok(res.data.user.consent.acceptedAt);
  const raw = await mongoose.connection.collection("users").findOne({});
  assert.ok(!raw.payoutDetail.includes("712345678"));
  assert.notEqual(raw.passwordHash, person.password);
});

test("duplicate email is refused", async () => {
  assert.equal((await call("/auth/register", "POST", person)).status, 409);
});

test("consent can change and data can be exported", async () => {
  const res = await call("/account/consent", "PATCH", { marketing: true });
  assert.equal(res.data.user.consent.marketing, true);
  const dump = await call("/account/export");
  assert.equal(dump.data.account.payoutDetail, "0712345678");
  assert.equal(dump.data.account.passwordHash, undefined);
});

test("payments are off by default", async () => {
  assert.equal((await call("/payments/config")).data.enabled, false);
  assert.equal((await call("/payments", "POST", { acceptFee: true })).status, 503);
  assert.equal((await call("/payments/webhook", "POST", {})).status, 404);
});

test("cross-site writes are blocked", async () => {
  assert.equal((await call("/auth/logout", "POST", undefined, { origin: "https://evil.example" })).status, 403);
});

test("logout, login and delete", async () => {
  await call("/auth/logout", "POST");
  assert.equal((await call("/account")).status, 401);
  assert.equal((await call("/auth/login", "POST", { email: person.email, password: "wrong-password" })).status, 401);
  assert.equal((await call("/auth/login", "POST", person)).status, 200);
  assert.equal((await call("/account", "DELETE", { password: "nope" })).status, 403);
  assert.equal((await call("/account", "DELETE", { password: person.password })).status, 200);
  assert.equal(await mongoose.connection.collection("users").countDocuments(), 0);
});
