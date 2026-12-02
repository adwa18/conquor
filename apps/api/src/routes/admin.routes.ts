import { Router } from "express";
import { TransactionStatus } from "@conquor/shared";
import { WalletService } from "@conquor/wallet";
import { requireAdmin, type AuthenticatedRequest } from "../auth/jwt.js";
import { disconnectBannedUser, setDevBanState } from "../auth/ban-check.js";
import { defaultLedgerStore } from "../prisma-ledger.js";
import { getPrisma } from "../db.js";
import { roomManager } from "../socket/room-manager.js";
import {
  approvePendingTransaction,
  listTransactionsForReview,
  rejectPendingTransaction,
} from "../services/wallet-requests.js";
import { settlementReconciliation } from "../services/reconciliation.js";
import { createUserNotification, getDevAuditLogs, writeAuditLog } from "../services/audit.js";

export const adminRouter = Router();
const walletService = new WalletService(defaultLedgerStore);

adminRouter.post("/credit", requireAdmin, async (req: AuthenticatedRequest, res) => {
  const { userId, amount, note } = req.body;

  if (!userId || typeof amount !== "number" || amount <= 0) {
    res.status(400).json({ error: "userId and positive amount are required" });
    return;
  }

  try {
    const tx = await walletService.deposit(
      userId,
      amount,
      note || `Manual credit by Admin: ${req.user?.username || req.user?.userId}`
    );
    await Promise.all([
      writeAuditLog({
        userId: req.user!.userId,
        action: "ADMIN_MANUAL_CREDIT",
        details: { targetUserId: userId, amount, note: note || null, txId: tx.id },
        req,
      }),
      createUserNotification({
        userId,
        type: "ADMIN_CREDIT",
        title: "Wallet Credited",
        body: `An admin credited ${amount} ETB to your wallet.`,
        payload: { txId: tx.id, amount },
      }),
    ]);
    res.json({ success: true, transaction: tx });
  } catch (err: any) {
    res.status(400).json({ error: err.message });
  }
});

adminRouter.post("/debit", requireAdmin, async (req: AuthenticatedRequest, res) => {
  const { userId, amount, note } = req.body;

  if (!userId || typeof amount !== "number" || amount <= 0) {
    res.status(400).json({ error: "userId and positive amount are required" });
    return;
  }

  try {
    const tx = await walletService.withdraw(
      userId,
      amount,
      note || `Manual debit by Admin: ${req.user?.username || req.user?.userId}`
    );
    await Promise.all([
      writeAuditLog({
        userId: req.user!.userId,
        action: "ADMIN_MANUAL_DEBIT",
        details: { targetUserId: userId, amount, note: note || null, txId: tx.id },
        req,
      }),
      createUserNotification({
        userId,
        type: "ADMIN_DEBIT",
        title: "Wallet Adjustment",
        body: `An admin debited ${amount} ETB from your wallet.`,
        payload: { txId: tx.id, amount },
      }),
    ]);
    res.json({ success: true, transaction: tx });
  } catch (err: any) {
    res.status(400).json({ error: err.message });
  }
});

adminRouter.get("/users", requireAdmin, async (_req, res) => {
  const prisma = getPrisma();
  if (prisma) {
    try {
      const users = await prisma.user.findMany({
        include: { wallet: true },
        take: 100,
        orderBy: { createdAt: "desc" },
      });
      res.json({ users });
      return;
    } catch (err: any) {
      res.status(500).json({ error: err.message || "Failed to fetch users" });
      return;
    }
  }

  res.json({ users: [] });
});

adminRouter.get("/stats", requireAdmin, async (_req, res) => {
  const prisma = getPrisma();
  if (prisma) {
    try {
      const totalUsers = await prisma.user.count();
      const totalMatches = await prisma.match.count();
      const pendingTxCount = await prisma.walletTransaction.count({
        where: { status: TransactionStatus.PENDING },
      });
      const settlements = await prisma.settlement.aggregate({
        _sum: {
          houseCut: true,
          potAmount: true,
          reserveContribution: true,
        },
      });

      res.json({
        totalUsers,
        totalMatches,
        pendingTxCount,
        totalPotVolume: Number(settlements._sum.potAmount || 0),
        totalHouseCommission: Number(settlements._sum.houseCut || 0),
        totalReserveContributions: Number(settlements._sum.reserveContribution || 0),
      });
      return;
    } catch (err: any) {
      res.status(500).json({ error: err.message || "Failed to fetch stats" });
      return;
    }
  }

  res.json({
    totalUsers: 1,
    totalMatches: 0,
    pendingTxCount: 0,
    totalPotVolume: 0,
    totalHouseCommission: 0,
    totalReserveContributions: 0,
  });
});

/**
 * List deposit & withdrawal requests for admin review (defaults to PENDING).
 */
adminRouter.get("/transactions/pending", requireAdmin, async (req, res) => {
  const rawStatus = (req.query.status as string | undefined)?.toUpperCase();
  const status =
    rawStatus === "ALL"
      ? "ALL"
      : rawStatus && Object.values(TransactionStatus).includes(rawStatus as TransactionStatus)
      ? (rawStatus as TransactionStatus)
      : TransactionStatus.PENDING;

  try {
    const transactions = await listTransactionsForReview(status);
    res.json({ transactions });
  } catch (err: any) {
    res.status(500).json({ error: err.message || "Failed to load transactions" });
  }
});

/**
 * Approve a PENDING deposit (credits wallet + 10% first-deposit bonus) or withdrawal.
 */
adminRouter.post("/transactions/:id/approve", requireAdmin, async (req: AuthenticatedRequest, res) => {
  try {
    const result = await approvePendingTransaction({
      txId: req.params.id!,
      adminUserId: req.user!.userId,
      note: req.body?.note,
      req,
    });
    res.json({ success: true, ...result });
  } catch (err: any) {
    res.status(400).json({ error: err.message });
  }
});

/**
 * Reject a PENDING deposit (cancels) or withdrawal (cancels & refunds held balance).
 */
adminRouter.post("/transactions/:id/reject", requireAdmin, async (req: AuthenticatedRequest, res) => {
  try {
    const result = await rejectPendingTransaction({
      txId: req.params.id!,
      adminUserId: req.user!.userId,
      note: req.body?.reason || req.body?.note,
      req,
    });
    res.json({ success: true, ...result });
  } catch (err: any) {
    res.status(400).json({ error: err.message });
  }
});

/**
 * Toggle user ban status and immediately disconnect any active sockets when banned.
 */
adminRouter.post("/users/:id/toggle-ban", requireAdmin, async (req: AuthenticatedRequest, res) => {
  const targetUserId = req.params.id!;
  const prisma = getPrisma();

  if (!prisma) {
    const { isDevUserBanned } = await import("../auth/ban-check.js");
    const nextBanned = !isDevUserBanned(targetUserId);
    setDevBanState(targetUserId, nextBanned);
    if (nextBanned) {
      disconnectBannedUser(targetUserId);
    }
    await writeAuditLog({
      userId: req.user!.userId,
      action: "ADMIN_TOGGLE_BAN",
      details: { targetUserId, isBanned: nextBanned, mode: "memory" },
      req,
    });
    res.json({ success: true, isBanned: nextBanned });
    return;
  }

  try {
    const user = await prisma.user.findUnique({ where: { id: targetUserId } });
    if (!user) {
      res.status(404).json({ error: "User not found" });
      return;
    }

    const updated = await prisma.user.update({
      where: { id: targetUserId },
      data: { isBanned: !user.isBanned },
    });

    if (updated.isBanned) {
      disconnectBannedUser(targetUserId);
    }

    await writeAuditLog({
      userId: req.user!.userId,
      action: "ADMIN_TOGGLE_BAN",
      details: { targetUserId, isBanned: updated.isBanned },
      req,
    });

    res.json({ success: true, isBanned: updated.isBanned });
  } catch (err: any) {
    res.status(400).json({ error: err.message });
  }
});

/**
 * Inspect recent matches
 */
adminRouter.get("/matches", requireAdmin, async (_req, res) => {
  const prisma = getPrisma();
  if (!prisma) {
    res.json({ matches: [] });
    return;
  }

  try {
    const matches = await prisma.match.findMany({
      include: {
        settlement: true,
        players: { include: { user: true } },
      },
      take: 50,
      orderBy: { createdAt: "desc" },
    });
    res.json({ matches });
  } catch (err: any) {
    res.status(400).json({ error: err.message });
  }
});

/**
 * Inspect active rooms in memory
 */
adminRouter.get("/rooms", requireAdmin, (_req, res) => {
  const rooms = roomManager.getPublicRooms();
  res.json({ rooms });
});

/**
 * Inspect reserve policy, balance, health status, and recent transactions
 */
adminRouter.get("/reserve", requireAdmin, async (_req, res) => {
  try {
    const report = await settlementReconciliation.getReserveHealthReport();
    res.json(report);
  } catch (err: any) {
    res.status(500).json({ error: err.message || "Failed to load reserve report" });
  }
});

/**
 * Inspect pending failed settlement payouts/refunds awaiting reconciliation
 */
adminRouter.get("/reconcile/pending", requireAdmin, (_req, res) => {
  res.json({ pending: settlementReconciliation.getPendingItems() });
});

/**
 * Manually trigger settlement reconciliation retry sweep
 */
adminRouter.post("/reconcile", requireAdmin, async (req: AuthenticatedRequest, res) => {
  try {
    const summary = await settlementReconciliation.runReconciliationSweep(walletService);
    await writeAuditLog({
      userId: req.user!.userId,
      action: "ADMIN_TRIGGER_RECONCILIATION",
      details: summary,
      req,
    });
    res.json({ success: true, ...summary });
  } catch (err: any) {
    res.status(500).json({ error: err.message || "Reconciliation sweep failed" });
  }
});

/**
 * Inspect recent security & admin audit logs
 */
adminRouter.get("/audit-logs", requireAdmin, async (_req, res) => {
  const prisma = getPrisma();
  if (!prisma) {
    res.json({ logs: getDevAuditLogs() });
    return;
  }

  try {
    const logs = await prisma.auditLog.findMany({
      take: 100,
      orderBy: { createdAt: "desc" },
      include: {
        user: { select: { id: true, username: true } },
      },
    });
    res.json({ logs });
  } catch (err: any) {
    res.status(500).json({ error: err.message || "Failed to fetch audit logs" });
  }
});
