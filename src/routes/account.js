import { Router } from "express";
import bcrypt from "bcryptjs";
import User from "../models/User.js";
import Payment from "../models/Payment.js";
import { requireUser, endSession } from "../lib/auth.js";
import { decrypt } from "../lib/crypto.js";

export const publicUser = (u) => ({
  name: u.name,
  email: u.email,
  country: u.country,
  workType: u.workType,
  payoutMethod: u.payoutMethod,
  payoutHint: "••••" + decrypt(u.payoutDetail).slice(-4),
  consent: u.consent,
});

const router = Router();
router.use(requireUser);

router.get("/", (req, res) => res.json({ user: publicUser(req.user) }));

// Right to withdraw optional consent
router.patch("/consent", async (req, res) => {
  for (const key of ["shareWithClients", "marketing"]) {
    if (typeof req.body?.[key] === "boolean") req.user.consent[key] = req.body[key];
  }
  await req.user.save();
  res.json({ user: publicUser(req.user) });
});

// Right of access and portability
router.get("/export", async (req, res) => {
  const { passwordHash, ...data } = req.user.toObject();
  data.payoutDetail = decrypt(data.payoutDetail);
  const payments = await Payment.find({ user: req.user.id }).lean();
  res.attachment("my-kivuko-data.json").json({ account: data, payments });
});

// Right to erasure. Payment records are unlinked and kept for accounting.
router.delete("/", async (req, res) => {
  if (!(await bcrypt.compare(String(req.body?.password ?? ""), req.user.passwordHash))) {
    return res.status(403).json({ error: "Wrong password." });
  }
  await Payment.updateMany({ user: req.user.id }, { $unset: { user: 1 } });
  await User.deleteOne({ _id: req.user.id });
  endSession(res);
  res.json({ ok: true });
});

export default router;
