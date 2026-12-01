import type { RequestHandler } from "express";
import rateLimit, { ipKeyGenerator } from "express-rate-limit";
import { logger } from "../lib/logger";

/**
 * Standard Rate Limiter
 * Used for general API endpoints to prevent simple spam
 */
export const standardLimiter = rateLimit({
  windowMs: 15 * 60 * 1000, // 15 minutes
  max: 150,
  message: { error: "Too many requests, please try again later." },
  handler: (req, res, _next, options) => {
    logger.warn({ ip: req.ip, path: req.path }, "Rate limit exceeded");
    res.status(options.statusCode).send(options.message);
  },
  standardHeaders: true,
  legacyHeaders: false,
}) as unknown as RequestHandler;

/**
 * Reader Content Rate Limiter
 * Prevents automated scraping / rapid chapter enumeration
 */
export const readerContentLimiter = rateLimit({
  windowMs: 5 * 60 * 1000, // 5 minutes
  max: 90, // 90 chapter/manifest requests per 5 mins per user/IP
  keyGenerator: (req) => (req.authUser?.id ? `user:${req.authUser.id}` : `ip:${ipKeyGenerator(req.ip || "127.0.0.1")}`),
  message: { error: "Reading request rate limit exceeded. Please pause briefly and try again." },
  handler: (req, res, _next, options) => {
    logger.warn({ userId: req.authUser?.id, ip: req.ip, path: req.path }, "Reader rate limit exceeded");
    res.status(options.statusCode).send(options.message);
  },
  standardHeaders: true,
  legacyHeaders: false,
}) as unknown as RequestHandler;

/**
 * Checkout & Order Limiter
 */
export const checkoutLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 25,
  keyGenerator: (req) => (req.authUser?.id ? `checkout:${req.authUser.id}` : `ip:${ipKeyGenerator(req.ip || "127.0.0.1")}`),
  message: { error: "Too many checkout requests. Please try again shortly." },
  standardHeaders: true,
  legacyHeaders: false,
}) as unknown as RequestHandler;

/**
 * Strict Rate Limiter
 * Used for sensitive endpoints like auth and uploads
 */
export const strictLimiter = rateLimit({
  windowMs: 60 * 60 * 1000, // 1 hour
  max: 20,
  message: { error: "Security limit reached. Please try again in an hour." },
  handler: (req, res, _next, options) => {
    logger.error({ ip: req.ip, path: req.path }, "Strict rate limit exceeded");
    res.status(options.statusCode).send(options.message);
  },
  standardHeaders: true,
  legacyHeaders: false,
}) as unknown as RequestHandler;
