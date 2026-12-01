import express, { type Express } from "express";
import cors from "cors";
import pinoHttp from "pino-http";
import compression from "compression";
import helmet from "helmet";
import rateLimit from "express-rate-limit";
import router from "./routes";
import uploadRouter from "./routes/upload";
import { logger } from "./lib/logger";

const app: Express = express();

// ── SECURITY: Basic HTTP headers hardening
app.use(helmet({
  contentSecurityPolicy: false, // Configured separately if needed
  crossOriginEmbedderPolicy: false,
}));

// ── PERFORMANCE: GZIP compress all API responses
// Reduces bandwidth on JSON payloads by 70-80%
app.use(compression());

// ── SECURITY: Global rate limiting — prevents abuse & DDoS
// Allows up to 200 requests per IP per 15 minutes
const globalLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 200,
  standardHeaders: true,
  legacyHeaders: false,
  message: { error: "Too many requests, please try again later." },
});
app.use(globalLimiter);

// ── SECURITY: Strict rate limit on payment endpoint specifically
// Prevents bots from hammering Paymob webhook URL (max 30/15min per IP)
const paymentLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 30,
  message: { error: "Payment rate limit exceeded." },
});
app.use("/api/paymob", paymentLimiter);

// ── PERFORMANCE: Limit request body size (25mb supports complete long manuscripts while preventing abuse)
app.use(express.json({ limit: "25mb" }));
app.use(express.urlencoded({ extended: true, limit: "25mb" }));

// ── CORS: Allow only your actual domain in production
app.use(cors({
  origin: process.env.ALLOWED_ORIGIN || "*",
  methods: ["GET", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"],
}));

// ── LOGGING
app.use(
  pinoHttp({
    logger,
    serializers: {
      req(req) {
        return {
          id: req.id,
          method: req.method,
          url: req.url?.split("?")[0],
        };
      },
      res(res) {
        return {
          statusCode: res.statusCode,
        };
      },
    },
  }),
);

import fs from "fs";
import path from "path";
import { fileURLToPath } from "url";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

app.use("/api/upload", uploadRouter);
app.use("/api", router);

// Return JSON 404 for unknown /api routes instead of falling through to SPA HTML
app.use("/api", (_req, res) => {
  res.status(404).json({ error: "API endpoint not found" });
});

// ── PRODUCTION: Serve static frontend files when running full Node server (Hostinger/self-hosted)
const clientPath = path.resolve(__dirname, "../artifacts/clickers/dist");
if (fs.existsSync(clientPath)) {
  app.use(express.static(clientPath));
  app.get(/.*/, (req, res) => {
    if (!req.path.startsWith("/api")) {
      res.sendFile(path.join(clientPath, "index.html"));
    }
  });
}

export default app;
