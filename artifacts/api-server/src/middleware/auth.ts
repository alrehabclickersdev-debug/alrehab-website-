import type { Request, Response, NextFunction } from "express";
import { getSupabaseAdmin } from "../lib/supabaseAdmin";
import { logger } from "../lib/logger";

export interface AuthenticatedUser {
  id: string;
  email: string;
  fullName: string | null;
  role: "user" | "admin";
}

declare global {
  namespace Express {
    interface Request {
      authUser?: AuthenticatedUser;
    }
  }
}

const ADMIN_FALLBACK_EMAILS = new Set([
  "darel.rehab3@gmail.com",
  "avatar29200@gmail.com",
]);

function extractBearerToken(req: Request): string | null {
  const header = req.headers.authorization;
  if (!header || typeof header !== "string") return null;
  const parts = header.split(" ");
  if (parts.length !== 2 || parts[0].toLowerCase() !== "bearer") return null;
  const token = parts[1].trim();
  return token.length > 0 ? token : null;
}

/**
 * Verifies the caller's Supabase JWT on the backend using the Service Role client.
 * Never trusts frontend-supplied user IDs or roles.
 */
export async function requireAuth(req: Request, res: Response, next: NextFunction) {
  try {
    const token = extractBearerToken(req);
    if (!token) {
      return res.status(401).json({ error: "Authentication required" });
    }

    const supabase = getSupabaseAdmin();
    const { data, error } = await supabase.auth.getUser(token);
    if (error || !data?.user) {
      return res.status(401).json({ error: "Invalid or expired session token" });
    }

    const user = data.user;

    // Fetch authoritative role from profiles table
    const { data: profile } = await supabase
      .from("profiles")
      .select("id, email, full_name, role")
      .eq("id", user.id)
      .maybeSingle();

    const email = profile?.email || user.email || "";
    const role: "user" | "admin" =
      profile?.role === "admin" || (!profile && ADMIN_FALLBACK_EMAILS.has(email))
        ? "admin"
        : "user";

    req.authUser = {
      id: user.id,
      email,
      fullName: profile?.full_name || user.user_metadata?.full_name || null,
      role,
    };

    return next();
  } catch (err: any) {
    logger.error({ error: err?.message }, "Auth middleware error");
    return res.status(401).json({ error: "Authentication verification failed" });
  }
}

/**
 * Enforces verified admin role after requireAuth.
 */
export function requireAdmin(req: Request, res: Response, next: NextFunction) {
  if (!req.authUser) {
    return res.status(401).json({ error: "Authentication required" });
  }
  if (req.authUser.role !== "admin") {
    logger.warn({ userId: req.authUser.id, path: req.path }, "Unauthorized admin route access attempt");
    return res.status(403).json({ error: "Administrator access required" });
  }
  return next();
}

/**
 * Sets strict no-store cache headers on protected ebook responses so browsers/CDNs
 * cannot cache copyrighted chapter text publicly or in shared caches.
 */
export function noCacheProtectedHeaders(_req: Request, res: Response, next: NextFunction) {
  res.setHeader("Cache-Control", "no-store, no-cache, must-revalidate, private");
  res.setHeader("Pragma", "no-cache");
  res.setHeader("Expires", "0");
  res.setHeader("Vary", "Authorization");
  res.setHeader("X-Content-Type-Options", "nosniff");
  next();
}
