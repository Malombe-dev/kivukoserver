import express from "express";
import helmet from "helmet";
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

app.use(helmet({
  contentSecurityPolicy: {
    directives: {
      styleSrc: ["'self'", "'unsafe-inline'", "https://fonts.googleapis.com"],
      fontSrc: ["'self'", "https://fonts.gstatic.com"],
    },
  },
}));
app.use(express.json({ limit: "20kb" }));
app.use(cookieParser());

// Block cross-site writes (M-Pesa's server sends no Origin header).
app.use((req, res, next) => {
  const origin = req.get("origin");
  const own = `${req.protocol}://${req.get("host")}`;
  if (req.method !== "GET" && origin && origin !== config.clientOrigin && origin !== own) {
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
