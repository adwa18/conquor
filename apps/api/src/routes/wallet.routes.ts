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
