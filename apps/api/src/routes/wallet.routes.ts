import { Router } from "express";
import { requireAuth, type AuthenticatedRequest } from "../auth/jwt.js";
import { defaultLedgerStore } from "../prisma-ledger.js";
import { WalletService } from "@conquor/wallet";
import { getPrisma } from "../db.js";

export const walletRouter = Router();
const walletService = new WalletService(defaultLedgerStore);

walletRouter.get("/balance", requireAuth, async (req: AuthenticatedRequest, res) => {
  const userId = req.user!.userId;
  const balance = await walletService.getBalance(userId);
  res.json({ balance, currency: "ETB" });
});

walletRouter.get("/transactions", requireAuth, async (req: AuthenticatedRequest, res) => {
  const userId = req.user!.userId;
  const prisma = getPrisma();

  if (prisma) {
    try {
      const txs = await prisma.walletTransaction.findMany({
        where: { userId },
        orderBy: { createdAt: "desc" },
        take: 50,
      });
      res.json({ transactions: txs });
      return;
    } catch {
      // fallback
    }
  }

  res.json({ transactions: [] });
});

walletRouter.post("/withdraw", requireAuth, async (req: AuthenticatedRequest, res) => {
  const userId = req.user!.userId;
  const { amount, phoneOrAccount } = req.body;

  if (!amount || typeof amount !== "number" || amount <= 0) {
    res.status(400).json({ error: "Invalid withdrawal amount" });
    return;
  }

  try {
    const tx = await walletService.withdraw(
      userId,
      amount,
      `User withdrawal request to: ${phoneOrAccount || "N/A"}`
    );
    res.json({
      success: true,
      transaction: tx,
      message: "Withdrawal processed. Funds pending admin payout.",
    });
  } catch (err: any) {
    res.status(400).json({ error: err.message });
  }
});

/**
 * Player deposit endpoint with 10% First Deposit Bonus
 */
walletRouter.post("/deposit", requireAuth, async (req: AuthenticatedRequest, res) => {
  const userId = req.user!.userId;
  const { amount, reference } = req.body;

  if (!amount || typeof amount !== "number" || amount <= 0) {
    res.status(400).json({ error: "Invalid deposit amount" });
    return;
  }

  const prisma = getPrisma();
  let isFirstDeposit = false;

  if (prisma) {
    try {
      const priorDeposits = await (prisma as any).walletTransaction.count({
        where: {
          userId,
          type: "DEPOSIT",
          reference: { not: { contains: "Bonus" } },
        },
      });
      isFirstDeposit = priorDeposits === 0;
    } catch {
      isFirstDeposit = false;
    }
  }

  try {
    // 1. Credit base deposit
    const mainTx = await walletService.deposit(
      userId,
      amount,
      reference || "Player Wallet Deposit"
    );

    let bonusAmount = 0;
    let bonusTx = null;

    // 2. If first deposit, automatically grant 10% bonus
    if (isFirstDeposit) {
      bonusAmount = Math.round(amount * 0.1 * 100) / 100;
      if (bonusAmount > 0) {
        bonusTx = await walletService.deposit(
          userId,
          bonusAmount,
          "First Deposit Bonus (10%)"
        );
      }
    }

    const currentBalance = await walletService.getBalance(userId);

    res.json({
      success: true,
      baseAmount: amount,
      bonusAmount,
      totalCredited: amount + bonusAmount,
      isFirstDeposit,
      balance: currentBalance,
      transaction: mainTx,
      bonusTransaction: bonusTx,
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
    const user = await (prisma as any).user.findUnique({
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
    const qualifiedFriends = referredFriends.filter((f: any) => f.matchPlayers?.length >= 3);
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
