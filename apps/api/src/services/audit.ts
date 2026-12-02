import type { Request } from "express";
import { getPrisma } from "../db.js";

export interface AuditLogInput {
  userId?: string | null;
  action: string;
  details?: Record<string, unknown>;
  req?: Request;
}

export interface NotificationInput {
  userId: string;
  type: string;
  title: string;
  body: string;
  payload?: Record<string, unknown>;
}

const devAuditLogs: Array<{
  id: string;
  userId: string | null;
  action: string;
  details: Record<string, unknown>;
  createdAt: Date;
}> = [];

/**
 * Writes an immutable audit log entry for sensitive admin, financial, or security operations.
 */
export async function writeAuditLog(input: AuditLogInput): Promise<void> {
  const ip = input.req?.ip || input.req?.socket?.remoteAddress || null;
  const userAgent = input.req?.get("user-agent") || null;

  const prisma = getPrisma();
  if (!prisma) {
    devAuditLogs.unshift({
      id: `audit_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
      userId: input.userId || null,
      action: input.action,
      details: input.details || {},
      createdAt: new Date(),
    });
    if (devAuditLogs.length > 200) devAuditLogs.pop();
    return;
  }

  try {
    await prisma.auditLog.create({
      data: {
        userId: input.userId || null,
        action: input.action,
        details: (input.details || {}) as any,
        ip,
        userAgent,
      },
    });
  } catch (err: any) {
    console.error("[AuditLogError] Failed to write audit log:", err.message);
  }
}

export function getDevAuditLogs() {
  return [...devAuditLogs];
}

/**
 * Creates a persistent in-app notification for a player (e.g. deposit approved, withdrawal rejected).
 */
export async function createUserNotification(input: NotificationInput): Promise<void> {
  const prisma = getPrisma();
  if (!prisma) return;

  try {
    await prisma.notification.create({
      data: {
        userId: input.userId,
        type: input.type,
        title: input.title,
        body: input.body,
        payload: (input.payload || {}) as any,
      },
    });
  } catch (err: any) {
    console.warn("[NotificationError] Could not create notification:", err.message);
  }
}
