import crypto from "node:crypto";
import { Router } from "express";
import { rateLimit } from "express-rate-limit";
import Payment from "../models/Payment.js";
import { requireUser } from "../lib/auth.js";
import { createCheckout, paymentStatus, stkPush } from "../lib/intasend.js";
import { config, COUNTRIES } from "../config.js";

const router = Router();
const limiter = rateLimit({ windowMs: 10 * 60e3, limit: 5, message: { error: "Too many attempts. Try again later." } });

const feeFor = (user) => {
  const currency = COUNTRIES[user.country]?.currency;
  const amount = config.paymentsEnabled ? config.fees[currency] : undefined;
  return amount ? { amount, currency } : null;
};

function resolveAmount(fee, requested) {
  if (requested == null) return fee.amount;
  const n = Number(requested);
  if (!Number.isFinite(n) || n < fee.amount) return null;
  return n;
}

async function confirm(payment) {
  const { invoice } = await paymentStatus(payment.invoiceId);
  const matches =
    invoice?.api_ref === payment.apiRef &&
    invoice.currency === payment.currency &&
    Number(invoice.value) >= payment.amount;
  if (!matches) return;
  if (invoice.state === "COMPLETE") payment.status = "paid";
  else if (invoice.state === "FAILED") payment.status = "failed";
  await payment.save();
}

router.get("/config", requireUser, async (req, res) => {
  const fee = feeFor(req.user);
  const paid = Boolean(await Payment.exists({ user: req.user.id, status: "paid" }));
  res.json({ enabled: Boolean(fee), paid, ...fee });
});

router.post("/", requireUser, limiter, async (req, res) => {
  const fee = feeFor(req.user);
  if (!fee) return res.status(503).json({ error: "Payments are not switched on. No money was requested." });
  if (req.body?.acceptFee !== true) return res.status(400).json({ error: "Please accept the fee terms." });
  if (await Payment.exists({ user: req.user.id, status: "paid" })) return res.status(409).json({ error: "You have already paid." });

  const amount = resolveAmount(fee, req.body?.amount);
  if (!amount) return res.status(400).json({ error: `Minimum is ${fee.currency} ${fee.amount}.` });

  const open = await Payment.findOne({ user: req.user.id, status: "pending", method: "hosted", createdAt: { $gt: new Date(Date.now() - 15 * 60e3) } });
  if (open) return res.json({ url: open.checkoutUrl });

  const apiRef = `kv-${crypto.randomUUID()}`;
  const [first_name, ...rest] = req.user.name.split(" ");
  const checkout = await createCheckout({
    amount, currency: fee.currency,
    api_ref: apiRef,
    email: req.user.email,
    first_name,
    last_name: rest.join(" ") || first_name,
    host: config.clientOrigin,
    redirect_url: `${config.clientOrigin}/payment`,
  });
  await Payment.create({ user: req.user.id, amount, currency: fee.currency, apiRef, checkoutId: checkout.id, checkoutUrl: checkout.url, method: "hosted" });
  res.status(201).json({ url: checkout.url });
});

router.post("/stk", requireUser, limiter, async (req, res) => {
  const fee = feeFor(req.user);
  if (!fee) return res.status(503).json({ error: "Payments are not switched on." });
  if (await Payment.exists({ user: req.user.id, status: "paid" })) return res.status(409).json({ error: "You have already paid." });

  const amount = resolveAmount(fee, req.body?.amount);
  if (!amount) return res.status(400).json({ error: `Minimum is ${fee.currency} ${fee.amount}.` });

  const raw = String(req.body?.phone || "").replace(/\D/g, "");
  const phone = raw.replace(/^0/, "254").replace(/^254254/, "254");
  if (!/^2547\d{8}$/.test(phone)) {
    return res.status(400).json({ error: "Enter a valid Safaricom number (07XX XXX XXX)." });
  }

  const open = await Payment.findOne({
    user: req.user.id, status: "pending", method: "stk", phone, amount,
    createdAt: { $gt: new Date(Date.now() - 2 * 60e3) },
  });
  if (open) return res.json({ status: "pending", reference: open.apiRef });

  const apiRef = `kv-stk-${crypto.randomUUID()}`;
  const payment = await Payment.create({
    user: req.user.id, amount, currency: fee.currency, apiRef, method: "stk", phone, status: "pending",
  });

  try {
    const result = await stkPush({ phone_number: phone, amount, currency: fee.currency, api_ref: apiRef, narrative: "Activation fee" });
    payment.invoiceId = String(result.invoice?.invoice_id || result.id || "");
    await payment.save();
    return res.status(201).json({ status: "pending", reference: apiRef });
  } catch (err) {
    payment.status = "failed";
    await payment.save();
    return res.status(502).json({ error: err.message || "STK push failed. Try again." });
  }
});

router.post("/webhook", async (req, res) => {
  const body = req.body ?? {};
  if (!config.paymentsEnabled || body.challenge !== config.intasend.challenge) return res.sendStatus(404);
  const payment = await Payment.findOne({ apiRef: String(body.api_ref) });
  if (payment && payment.status !== "paid" && body.invoice_id) {
    payment.invoiceId = String(body.invoice_id);
    await payment.save();
    await confirm(payment);
  }
  res.json({ ok: true });
});

router.get("/latest", requireUser, async (req, res) => {
  const [payment] = await Payment.find({ user: req.user.id }).sort({ createdAt: -1 }).limit(1);
  if (!payment) return res.json({ status: null });
  if (payment.status === "pending" && payment.invoiceId && config.paymentsEnabled) {
    await confirm(payment).catch(() => {});
  }
  res.json({ status: payment.status, reference: payment.apiRef });
});

export default router;