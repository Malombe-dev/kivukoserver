import { config } from "../config.js";

const headers = {
  "Content-Type": "application/json",
  Authorization: `Bearer ${config.intasend.publishableKey}`,
};

export async function createCheckout({ amount, currency, api_ref, email, first_name, last_name, host, redirect_url }) {
  const res = await fetch(`${config.intasend.base}/api/v1/checkout/`, {
    method: "POST",
    headers,
    body: JSON.stringify({
      public_key: config.intasend.publishableKey,
      amount,
      currency,
      api_ref,
      email,
      first_name,
      last_name,
      host,
      redirect_url,
    }),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data?.detail || data?.message || `Checkout failed (${res.status})`);
  return { id: data.id, url: data.url };
}

export async function paymentStatus(invoiceId) {
  const res = await fetch(`${config.intasend.base}/api/v1/payment/status/`, {
    method: "POST",
    headers,
    body: JSON.stringify({ invoice_id: invoiceId }),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data?.detail || `Status check failed (${res.status})`);
  return data;
}

export async function stkPush({ phone_number, amount, currency, api_ref, narrative }) {
  const auth = config.intasend.secretKey
    ? `Bearer ${config.intasend.secretKey}`
    : `Bearer ${config.intasend.publishableKey}`;

  const res = await fetch(`${config.intasend.base}/api/v1/payment/mpesa-stk-push/`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: auth,
    },
    body: JSON.stringify({
      phone_number,
      amount: Number(amount),
      currency,
      api_ref,
      narrative,
    }),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data?.detail || data?.message || `STK push failed (${res.status})`);
  return data;
}