import { COUNTRIES } from "../config.js";

// Accepts 07..., 2547... or +2547... (and the same pattern for UG, TZ, RW)
export const toMsisdn = (phone, country) => {
  const dial = COUNTRIES[country]?.dial;
  if (!dial) return null;
  const m = new RegExp(`^(?:0|\\+?${dial})([67]\\d{8})$|^(?:0|\\+?${dial})(1\\d{8})$`).exec(String(phone ?? "").replace(/\s/g, ""));
  return m ? dial + (m[1] || m[2]) : null;
};
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
export const isEmail = (v) => typeof v === "string" && v.length <= 254 && EMAIL.test(v);
export const str = (v, max = 100) => (typeof v === "string" ? v.trim().slice(0, max) : "");

export function payoutError(method, detail, country) {
  if (method === "Mobile money" && !toMsisdn(detail, country)) return "Enter a valid mobile money number for your country.";
  if (method === "PayPal" && !isEmail(detail)) return "Enter a valid PayPal email.";
  if (method === "Bank transfer" && detail.length < 6) return "Enter your bank name and account number.";
  return null;
}
