import { isOnboarded } from "../services/onboarding.js";
import { Router } from "express";
import { requireAuth, type AuthenticatedRequest } from "../auth/jwt.js";
import { defaultLedgerStore, memoryLedger } from "../prisma-ledger.js";
import { WalletService } from "@conquor/wallet";
import { getPrisma } from "../db.js";
import {
  submitDepositRequest,
  submitWithdrawalRequest,
} from "../services/wallet-requests.js";

export const walletRouter = Router();
const walletService = new WalletService(defaultLedgerStore);

walletRouter.get("/balance", requireAuth, async (req: AuthenticatedRequest, res) => {
  try {
    const userId = req.user!.userId;
    const balance = await walletService.getBalance(userId);
    res.json({ balance, currency: "ETB" });
  } catch (err: any) {
    res.status(500).json({ error: err.message || "Failed to load wallet balance" });
  }
});

walletRouter.get("/transactions", requireAuth, async (req: AuthenticatedRequest, res) => {
  const userId = req.user!.userId;
  const prisma = getPrisma();

  if (prisma) {
    try {
      const txs = await prisma.walletTransaction.findMany({
        where: { userId },
        orderBy: { createdAt: "desc" },
        take: 100,
      });
      res.json({
        transactions: txs.map((t) => ({
          ...t,
          amount: Number(t.amount),
          balanceBefore: Number(t.balanceBefore),
          balanceAfter: Number(t.balanceAfter),
        })),
      });
      return;
    } catch (err: any) {
      res.status(500).json({ error: err.message || "Failed to fetch transactions" });
      return;
    }
  }

  const devTxs = memoryLedger.transactions
    .filter((t) => t.userId === userId)
    .sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime())
    .slice(0, 100);
  res.json({ transactions: devTxs });
});

/**
 * Player withdrawal request endpoint (PENDING admin approval).
 * Enforces min 300 ETB, max 3,000 ETB daily cap, max 1 request/day.
 */
walletRouter.post("/withdraw", requireAuth, async (req: AuthenticatedRequest, res) => {
  if (!(await isOnboarded(req.user!.userId))) {
    res.status(403).json({ error: "Please confirm your age (21+) and accept the Terms first.", code: "ONBOARDING_REQUIRED" });
    return;
  }
  const userId = req.user!.userId;
  const { amount, paymentMethod, accountOrPhone, phoneOrAccount, recipientName } = req.body;

  try {
    const result = await submitWithdrawalRequest({
      userId,
      paymentMethod: paymentMethod || "TELEBIRR",
      accountOrPhone: accountOrPhone || phoneOrAccount || "",
      recipientName: recipientName || "",
      amount: typeof amount === "string" ? Number(amount) : amount,
    });

    res.status(201).json({
      success: true,
      transaction: result.transaction,
      balance: result.balance,
      message: result.message,
    });
  } catch (err: any) {
    res.status(400).json({ error: err.message });
  }
});

/**
 * Player deposit request endpoint (PENDING admin review & approval).
 * Enforces min 100 ETB; collects paymentMethod (Bank/Telebirr), senderName, amount, referenceNo.
 */
walletRouter.post("/deposit", requireAuth, async (req: AuthenticatedRequest, res) => {
  if (!(await isOnboarded(req.user!.userId))) {
    res.status(403).json({ error: "Please confirm your age (21+) and accept the Terms first.", code: "ONBOARDING_REQUIRED" });
    return;
  }
  const userId = req.user!.userId;
  const { amount, paymentMethod, senderName, referenceNo, reference } = req.body;

  try {
    const result = await submitDepositRequest({
      userId,
      paymentMethod: paymentMethod || "TELEBIRR",
      senderName: senderName || "",
      amount: typeof amount === "string" ? Number(amount) : amount,
      referenceNo: referenceNo || reference || "",
    });

    res.status(201).json({
      success: true,
      transaction: result.transaction,
      balance: result.balance,
      message: result.message,
    });
  } catch (err: any) {
    res.status(400).json({ error: err.message });
  }
});

/**
 * Referral system stats & link
 */
walletRouter.get("/referral", requireAuth, async (req: AuthenticatedRequest, res) => {
  const userId = req.user!.userId;
  const prisma = getPrisma();

  if (!prisma) {
    res.json({
      referralCode: "CQDEV1",
      referralLink: "https://t.me/ethio_conquor_bot/app?startapp=ref_CQDEV1",
      referredFriendsCount: 0,
      qualifiedFriendsCount: 0,
      earnedRewards: 0,
    });
    return;
  }

  try {
    const user = await prisma.user.findUnique({
      where: { id: userId },
      include: {
        referredUsers: {
          include: {
            matchPlayers: {
              where: {
                match: { status: "FINISHED" },
              },
            },
          },
        },
      },
    });

    if (!user) {
      res.status(404).json({ error: "User not found" });
      return;
    }

    const referralCode = user.referralCode || `CQ${user.id.slice(0, 5).toUpperCase()}`;
    const referredFriends = user.referredUsers || [];
    const referredFriendsCount = referredFriends.length;

    // A friend is qualified once they have played at least 3 finished matches
    const qualifiedFriends = referredFriends.filter((f) => f.matchPlayers.length >= 3);
    const qualifiedFriendsCount = qualifiedFriends.length;
    const earnedRewards = qualifiedFriendsCount * 15; // 15 ETB per qualified friend

    res.json({
      referralCode,
      referralLink: `https://t.me/ethio_conquor_bot/app?startapp=ref_${referralCode}`,
      referredFriendsCount,
      qualifiedFriendsCount,
      earnedRewards,
    });
  } catch (err: any) {
    res.status(400).json({ error: err.message });
  }
});
