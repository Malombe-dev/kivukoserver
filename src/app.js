import express from "express";
import helmet from "helmet";
import cors from "cors";
import cookieParser from "cookie-parser";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { config } from "./config.js";
import auth from "./routes/auth.js";
import account from "./routes/account.js";
import payments from "./routes/payments.js";

const app = express();
if (config.production) app.set("trust proxy", 1);

// ── CORS — MUST be first, before helmet and routes ──
const allowedOrigins = [
  "http://localhost:5173",
  config.clientOrigin,                 // from CLIENT_ORIGIN env var
  "https://kivuko-client.vercel.app",  // your Vercel domain
].filter(Boolean);

app.use(cors({
  origin(origin, cb) {
    if (!origin) return cb(null, true);              // curl, webhook, server-to-server
    if (allowedOrigins.includes(origin)) return cb(null, true);
    return cb(new Error(`CORS blocked: ${origin}`));
  },
  credentials: true,
  methods: ["GET", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"],
  allowedHeaders: ["Content-Type", "Authorization"],
  maxAge: 86400,
}));

app.use(helmet({
  contentSecurityPolicy: {
    directives: {
      styleSrc: ["'self'", "'unsafe-inline'", "https://fonts.googleapis.com"],
      fontSrc: ["'self'", "https://fonts.gstatic.com"],
    },
  },
  crossOriginResourcePolicy: { policy: "cross-origin" },   // ← allow cross-origin fetches
}));

app.use(express.json({ limit: "20kb" }));
app.use(cookieParser());

// Extra safety on cross-site writes — CORS already blocks evil origins,
// this just double-checks POST/PATCH/DELETE.
app.use((req, res, next) => {
  const origin = req.get("origin");
  const own = `${req.protocol}://${req.get("host")}`;
  if (req.method !== "GET" && origin && origin !== own && !allowedOrigins.includes(origin)) {
    return res.status(403).json({ error: "Request blocked." });
  }
  next();
});

app.use("/api/auth", auth);
app.use("/api/account", account);
app.use("/api/payments", payments);
app.use("/api", (req, res) => res.status(404).json({ error: "Not found." }));

const dist = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../../client/dist");
if (fs.existsSync(dist)) {
  app.use(express.static(dist));
  app.use((req, res, next) => (req.method === "GET" ? res.sendFile(path.join(dist, "index.html")) : next()));
}

app.use((err, req, res, next) => {
  console.error(err.message);
  res.status(err.status || 500).json({ error: "Something went wrong. Please try again." });
});

export default app;