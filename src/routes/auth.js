import { Router } from "express";
import bcrypt from "bcryptjs";
import { rateLimit } from "express-rate-limit";
import User from "../models/User.js";
import { encrypt } from "../lib/crypto.js";
import { startSession, endSession } from "../lib/auth.js";
import { isEmail, str, payoutError } from "../lib/validate.js";
import { POLICY_VERSION, WORK_TYPES, PAYOUT_METHODS, COUNTRIES } from "../config.js";
import { publicUser } from "./account.js";

const router = Router();
const limiter = rateLimit({ windowMs: 15 * 60e3, limit: 20, message: { error: "Too many attempts. Try again later." } });
const fail = (res, error, status = 400) => res.status(status).json({ error });

router.post("/register", limiter, async (req, res) => {
  const b = req.body ?? {};
  const name = str(b.name);
  const email = str(b.email, 254).toLowerCase();
  const detail = str(b.payoutDetail);
  const password = typeof b.password === "string" ? b.password : "";

  if (name.length < 2) return fail(res, "Enter your name.");
  if (!isEmail(email)) return fail(res, "Enter a valid email.");
  if (password.length < 8 || Buffer.byteLength(password) > 72) return fail(res, "Password must be 8 to 72 characters.");
  if (!WORK_TYPES.includes(b.workType)) return fail(res, "Choose the work you want.");
  if (!Object.hasOwn(COUNTRIES, b.country)) return fail(res, "Choose your country.");
  if (!PAYOUT_METHODS.includes(b.payoutMethod)) return fail(res, "Choose how to get paid.");
  const bad = payoutError(b.payoutMethod, detail, b.country);
  if (bad) return fail(res, bad);
  if (b.acceptTerms !== true) return fail(res, "You must agree to the Terms and Privacy Policy.");
  if (b.over18 !== true) return fail(res, "You must be 18 or older.");

  try {
    const user = await User.create({
      name,
      email,
      passwordHash: await bcrypt.hash(password, 12),
      country: b.country,
      workType: b.workType,
      payoutMethod: b.payoutMethod,
      payoutDetail: encrypt(detail),
      consent: {
        policyVersion: POLICY_VERSION,
        acceptedAt: new Date(),
        over18: true,
        shareWithClients: b.shareWithClients === true,
        marketing: b.marketing === true,
      },
    });
    startSession(res, user);
    res.status(201).json({ user: publicUser(user) });
  } catch (err) {
    if (err.code === 11000) return fail(res, "An account with that email already exists.", 409);
    throw err;
  }
});

router.post("/login", limiter, async (req, res) => {
  const email = str(req.body?.email, 254).toLowerCase();
  const password = String(req.body?.password ?? "");
  const user = await User.findOne({ email });
  if (!user || !(await bcrypt.compare(password, user.passwordHash))) return fail(res, "Wrong email or password.", 401);
  startSession(res, user);
  res.json({ user: publicUser(user) });
});

router.post("/logout", (req, res) => {
  endSession(res);
  res.json({ ok: true });
});

export default router;
