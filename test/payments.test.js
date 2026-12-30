// Run: npm test  (downloads a temporary MongoDB, or set MONGODB_TEST_URI to use your own)
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import mongoose from "mongoose";

Object.assign(process.env, {
  JWT_SECRET: "test-secret-".repeat(4),
  DATA_KEY: "ab".repeat(32),
  PAYMENTS_ENABLED: "true",
  FEE_UGX: "5000",
  INTASEND_PUBLISHABLE_KEY: "test-key",
  INTASEND_WEBHOOK_CHALLENGE: "test-challenge",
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

// Fake IntaSend: no real requests or money.
let invoice = {};
const realFetch = globalThis.fetch;
globalThis.fetch = async (url, options) => {
  if (!String(url).startsWith("https://sandbox.intasend.com")) return realFetch(url, options);
  const sent = JSON.parse(options.body);
  if (String(url).endsWith("/checkout/")) {
    invoice = { api_ref: sent.api_ref, currency: sent.currency, value: String(sent.amount), state: "PENDING" };
    return Response.json({ id: "chk1", url: "https://sandbox.intasend.com/checkout/chk1/" });
  }
  return Response.json({ invoice });
};

const notice = (extra) => ({ challenge: "test-challenge", invoice_id: "INV1", api_ref: invoice.api_ref, state: "COMPLETE", ...extra });

test("checkout uses the country's currency", async () => {
  const user = await call("/auth/register", "POST", {
    name: "Okello Test", email: "okello@example.com", password: "long-password-1", country: "UG",
    workType: "Transcription", payoutMethod: "Mobile money", payoutDetail: "0772123456", acceptTerms: true, over18: true,
  });
  assert.equal(user.status, 201);
  const res = await call("/payments", "POST", { acceptFee: true });
  assert.equal(res.status, 201);
  assert.equal(invoice.currency, "UGX");
  assert.equal(invoice.value, "5000");
});

test("a forged notice does not mark it paid", async () => {
  assert.equal((await call("/payments/webhook", "POST", notice({ challenge: "guess" }))).status, 404);
  // right challenge, but IntaSend itself still says pending
  await call("/payments/webhook", "POST", notice());
  assert.equal((await call("/payments/latest")).data.status, "pending");
});

test("a short payment is not accepted", async () => {
  Object.assign(invoice, { state: "COMPLETE", value: "1" });
  await call("/payments/webhook", "POST", notice());
  assert.equal((await call("/payments/latest")).data.status, "pending");
});

test("a confirmed payment is marked paid once", async () => {
  invoice.value = "5000";
  await call("/payments/webhook", "POST", notice());
  assert.equal((await call("/payments/latest")).data.status, "paid");
  assert.equal((await call("/payments", "POST", { acceptFee: true })).status, 409);
});
