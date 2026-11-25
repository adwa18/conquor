import { Router } from "express";
import { requireAdmin, type AuthenticatedRequest } from "../auth/jwt.js";
import { defaultLedgerStore } from "../prisma-ledger.js";
import { WalletService } from "@conquor/wallet";
import { getPrisma } from "../db.js";
import { roomManager } from "../socket/room-manager.js";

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
    } catch {
      // fallback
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
        totalPotVolume: settlements._sum.potAmount || 0,
        totalHouseCommission: settlements._sum.houseCut || 0,
        totalReserveContributions: settlements._sum.reserveContribution || 0,
      });
      return;
    } catch {
      // fallback
    }
  }

  res.json({
    totalUsers: 1,
    totalMatches: 0,
    totalPotVolume: 0,
    totalHouseCommission: 0,
    totalReserveContributions: 0,
  });
});

/**
 * Toggle user ban status
 */
adminRouter.post("/users/:id/toggle-ban", requireAdmin, async (req, res) => {
  const { id } = req.params;
  const prisma = getPrisma();
  if (!prisma) {
    res.json({ success: true, message: "Ban toggled (mock mode)" });
    return;
  }

  try {
    const user = await (prisma as any).user.findUnique({ where: { id } });
    if (!user) {
      res.status(404).json({ error: "User not found" });
      return;
    }

    const updated = await (prisma as any).user.update({
      where: { id },
      data: { isBanned: !user.isBanned },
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
    const matches = await (prisma as any).match.findMany({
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
 * Inspect reserve transactions and totals
 */
adminRouter.get("/reserve", requireAdmin, async (_req, res) => {
  const prisma = getPrisma();
  if (!prisma) {
    res.json({ reserveBalance: 5000, transactions: [] });
    return;
  }

  try {
    const transactions = await (prisma as any).reserveTransaction.findMany({
      take: 100,
      orderBy: { createdAt: "desc" },
    });

    const sum = await (prisma as any).reserveTransaction.aggregate({
      _sum: { amount: true },
    });

    res.json({
      reserveBalance: sum._sum.amount || 0,
      transactions,
    });
  } catch (err: any) {
    res.status(400).json({ error: err.message });
  }
});
