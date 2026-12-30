import jwt from "jsonwebtoken";
import { config } from "../config.js";
import User from "../models/User.js";

const cookie = () => ({ httpOnly: true, sameSite: "strict", secure: config.production, path: "/" });

export function startSession(res, user) {
  const token = jwt.sign({ id: user.id }, config.jwtSecret, { expiresIn: "7d" });
  res.cookie("session", token, { ...cookie(), maxAge: 7 * 864e5 });
}
export const endSession = (res) => res.clearCookie("session", cookie());

export async function requireUser(req, res, next) {
  let id;
  try {
    ({ id } = jwt.verify(req.cookies.session, config.jwtSecret));
  } catch {
    return res.status(401).json({ error: "Please log in." });
  }
  req.user = await User.findById(id);
  if (!req.user) return res.status(401).json({ error: "Please log in." });
  next();
}
