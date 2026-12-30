import "dotenv/config";

const e = process.env;
if (!/^[0-9a-f]{64}$/i.test(e.DATA_KEY || "")) throw new Error("Set DATA_KEY in server/.env (64 hex characters)");
if ((e.JWT_SECRET || "").length < 32) throw new Error("Set JWT_SECRET in server/.env (32+ characters)");

export const COUNTRIES = {
  KE: { name: "Kenya", currency: "KES", dial: "254" },
  UG: { name: "Uganda", currency: "UGX", dial: "256" },
  TZ: { name: "Tanzania", currency: "TZS", dial: "255" },
  RW: { name: "Rwanda", currency: "RWF", dial: "250" },
};

const fees = {};
for (const { currency } of Object.values(COUNTRIES)) {
  const raw = (e[`FEE_${currency}`] || "").trim();
  const amount = Number(raw);
  if (Number.isInteger(amount) && amount > 0) fees[currency] = amount;
}

const intasendReady = Boolean(e.INTASEND_PUBLISHABLE_KEY && e.INTASEND_WEBHOOK_CHALLENGE);

// Payments are ON by default. Only PAYMENTS_ENABLED=false turns them off.
const paymentsEnabled = e.PAYMENTS_ENABLED !== "false" && intasendReady && Object.keys(fees).length > 0;

export const config = {
  port: Number(e.PORT) || 5000,
  production: e.NODE_ENV === "production",
  mongoUri: e.MONGODB_URI || "mongodb://127.0.0.1:27017/kivuko",
  clientOrigin: e.CLIENT_ORIGIN || "http://localhost:5173",
  jwtSecret: e.JWT_SECRET,
  dataKey: Buffer.from(e.DATA_KEY, "hex"),
  fees,
  paymentsEnabled,
  intasend: {
    base: e.INTASEND_LIVE === "true" ? "https://payment.intasend.com" : "https://sandbox.intasend.com",
    publishableKey: e.INTASEND_PUBLISHABLE_KEY,
    secretKey: e.INTASEND_SECRET_KEY || "",
    challenge: e.INTASEND_WEBHOOK_CHALLENGE,
  },
};

export const POLICY_VERSION = "2026-12-30";
export const WORK_TYPES = ["Language lessons", "Transcription", "Translation", "Data annotation"];
export const PAYOUT_METHODS = ["Mobile money", "Bank transfer", "PayPal"];