import jwt from "jsonwebtoken";
import type { Request, Response, NextFunction } from "express";
import { config } from "../config.js";
import { isUserBanned } from "../auth/ban-check.js";

export interface AuthJwtPayload {
  userId: string;
  telegramId: string;
  username: string | null;
  isAdmin: boolean;
}

export function signUserToken(payload: AuthJwtPayload): string {
  return jwt.sign(payload, config.jwtSecret, { expiresIn: "7d" });
}

export function verifyUserToken(token: string): AuthJwtPayload | null {
  try {
    return jwt.verify(token, config.jwtSecret) as AuthJwtPayload;
  } catch {
    return null;
  }
}

export interface AuthenticatedRequest extends Request {
  user?: AuthJwtPayload;
}

export async function requireAuth(
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction
): Promise<void> {
  const authHeader = req.headers.authorization;
  if (!authHeader || !authHeader.startsWith("Bearer ")) {
    res.status(401).json({ error: "Missing or malformed Authorization header" });
    return;
  }

  const token = authHeader.split(" ")[1]!;
  const payload = verifyUserToken(token);
  if (!payload) {
    res.status(401).json({ error: "Invalid or expired authorization token" });
    return;
  }

  try {
    if (await isUserBanned(payload.userId)) {
      res.status(403).json({ error: "Your account has been banned. Please contact support." });
      return;
    }
  } catch (err: any) {
    res.status(500).json({ error: err?.message || "Failed to verify account status" });
    return;
  }

  req.user = payload;
  next();
}

export function requireAdmin(
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction
): void {
  void requireAuth(req, res, () => {
    if (!req.user?.isAdmin) {
      res.status(403).json({ error: "Admin access required" });
      return;
    }
    next();
  });
}
