import { assertWithdrawalNotHeld } from "./fraud-monitor.js";
import { TransactionStatus, TransactionType } from "@conquor/shared";
import type { PrismaClient } from "@prisma/client";
import type { Request } from "express";
import { getPrisma } from "../db.js";
import {
  memoryLedger,
  defaultLedgerStore,
  type ExtendedPendingTx,
} from "../prisma-ledger.js";
import { config } from "../config.js";
import { writeAuditLog, createUserNotification } from "./audit.js";

export const MIN_DEPOSIT_ETB = 100;
export const MIN_WITHDRAWAL_ETB = 300;
export const MAX_DAILY_WITHDRAWAL_ETB = 3000;
export const MAX_DAILY_WITHDRAWAL_REQUESTS = 1;

export interface DepositRequestInput {
  userId: string;
  paymentMethod: string;
  senderName: string;
  amount: number;
  referenceNo: string;
  prismaOverride?: PrismaClient | null;
}

export interface WithdrawalRequestInput {
  userId: string;
  paymentMethod: string;
  accountOrPhone: string;
  recipientName: string;
  amount: number;
  nowMs?: number;
  prismaOverride?: PrismaClient | null;
}

export interface ReviewTransactionInput {
  txId: string;
  adminUserId: string;
  note?: string;
  req?: Request;
  prismaOverride?: PrismaClient | null;
}

/**
 * Returns the UTC start and end timestamps corresponding to the current calendar day
 * in Ethiopia Time (Africa/Addis_Ababa, UTC+3, no DST).
 */
export function getAddisAbabaDayRange(nowMs = Date.now()): { dayStart: Date; dayEnd: Date } {
  const eatOffsetMs = 3 * 60 * 60 * 1000;
  const dayMs = 24 * 60 * 60 * 1000;
  const eatDayIndex = Math.floor((nowMs + eatOffsetMs) / dayMs);
  const startMs = eatDayIndex * dayMs - eatOffsetMs;
  return {
    dayStart: new Date(startMs),
    dayEnd: new Date(startMs + dayMs),
  };
}

function normalizeText(value: unknown, label: string, minLen: number, maxLen = 100): string {
  if (typeof value !== "string") {
    throw new Error(`${label} is required`);
  }
  const trimmed = value.trim();
  if (trimmed.length < minLen || trimmed.length > maxLen) {
    throw new Error(`${label} must be between ${minLen} and ${maxLen} characters`);
  }
  return trimmed;
}

function validateAmount(amount: unknown, min: number, label: string): number {
  if (typeof amount !== "number" || !Number.isFinite(amount)) {
    throw new Error(`Invalid ${label} amount`);
  }
  const rounded = Math.round(amount * 100) / 100;
  if (rounded < min) {
    throw new Error(`Minimum ${label} is ${min} ETB`);
  }
  return rounded;
}

function resolvePrisma(override?: PrismaClient | null): PrismaClient | null {
  const prisma = override !== undefined ? override : getPrisma();
  if (!prisma && config.nodeEnv === "production") {
    throw new Error("DATABASE_URL is required in production");
  }
  return prisma;
}

/**
 * Submits a player deposit request in PENDING status (balance unchanged until admin approves).
 * Enforces minimum 100 ETB and duplicate reference rejection.
 */
export async function submitDepositRequest(input: DepositRequestInput) {
  const amount = validateAmount(input.amount, MIN_DEPOSIT_ETB, "deposit");
  const paymentMethod = normalizeText(input.paymentMethod, "Payment method (Bank / Telebirr)", 2, 40);
  const senderName = normalizeText(input.senderName, "Sender name", 2, 80);
  const referenceNo = normalizeText(input.referenceNo, "Reference number", 3, 80);

  const referenceLabel = `Deposit (${paymentMethod}) | Ref: ${referenceNo} | Sender: ${senderName}`;
  const prisma = resolvePrisma(input.prismaOverride);

  if (!prisma) {
    const duplicate = memoryLedger.transactions.find(
      (t) =>
        t.type === TransactionType.DEPOSIT &&
        t.accountOrRef?.toLowerCase() === referenceNo.toLowerCase() &&
        (t.status === TransactionStatus.PENDING || t.status === TransactionStatus.COMPLETED)
    );
    if (duplicate) {
      throw new Error(`Reference number "${referenceNo}" has already been submitted.`);
    }

    const currentBal = await memoryLedger.getBalance(input.userId);
    const pendingTx: ExtendedPendingTx = {
      id: `tx_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`,
      userId: input.userId,
      type: TransactionType.DEPOSIT,
      amount,
      balanceBefore: currentBal,
      balanceAfter: currentBal,
      reference: referenceLabel,
      status: TransactionStatus.PENDING,
      paymentMethod,
      accountOrRef: referenceNo,
      accountHolderName: senderName,
      createdAt: new Date(),
    };
    memoryLedger.transactions.push(pendingTx);
    return {
      transaction: pendingTx,
      balance: currentBal,
      message: "Deposit submitted and pending admin verification.",
    };
  }

  const created = await prisma.$transaction(async (tx) => {
    const duplicate = await tx.walletTransaction.findFirst({
      where: {
        type: TransactionType.DEPOSIT,
        accountOrRef: { equals: referenceNo, mode: "insensitive" },
        status: { in: [TransactionStatus.PENDING, TransactionStatus.COMPLETED] },
      },
    });
    if (duplicate) {
      throw new Error(`Reference number "${referenceNo}" has already been submitted.`);
    }

    const wallet = await tx.wallet.findUnique({ where: { userId: input.userId } });
    const currentBal = wallet ? Number(wallet.balance) : 0;

    return tx.walletTransaction.create({
      data: {
        userId: input.userId,
        type: TransactionType.DEPOSIT,
        amount,
        balanceBefore: currentBal,
        balanceAfter: currentBal,
        reference: referenceLabel,
        status: TransactionStatus.PENDING,
        paymentMethod,
        accountOrRef: referenceNo,
        accountHolderName: senderName,
      },
    });
  });

  await writeAuditLog({
    userId: input.userId,
    action: "DEPOSIT_REQUEST_CREATED",
    details: { txId: created.id, amount, paymentMethod, referenceNo },
  });

  return {
    transaction: {
      ...created,
      amount: Number(created.amount),
      balanceBefore: Number(created.balanceBefore),
      balanceAfter: Number(created.balanceAfter),
    },
    balance: Number(created.balanceAfter),
    message: "Deposit submitted and pending admin verification.",
  };
}

/**
 * Submits a player withdrawal request in PENDING status.
 * Enforces min 300 ETB, max 3,000 ETB/day, max 1 request/day, and immediately holds funds.
 */
export async function submitWithdrawalRequest(input: WithdrawalRequestInput) {
  await assertWithdrawalNotHeld(input.userId);
  const amount = validateAmount(input.amount, MIN_WITHDRAWAL_ETB, "withdrawal");
  if (amount > MAX_DAILY_WITHDRAWAL_ETB) {
    throw new Error(`Maximum daily withdrawal limit is ${MAX_DAILY_WITHDRAWAL_ETB} ETB`);
  }

  const paymentMethod = normalizeText(input.paymentMethod, "Payment method (Bank / Telebirr)", 2, 40);
  const accountOrPhone = normalizeText(input.accountOrPhone, "Bank account / Telebirr number", 4, 60);
  const recipientName = normalizeText(input.recipientName, "Recipient name", 2, 80);

  const { dayStart, dayEnd } = getAddisAbabaDayRange(input.nowMs);
  const referenceLabel = `Withdrawal (${paymentMethod}) | To: ${accountOrPhone} | Recipient: ${recipientName}`;
  const prisma = resolvePrisma(input.prismaOverride);

  if (!prisma) {
    const todaysWithdrawals = memoryLedger.transactions.filter(
      (t) =>
        t.userId === input.userId &&
        t.type === TransactionType.WITHDRAWAL &&
        (t.status === TransactionStatus.PENDING || t.status === TransactionStatus.COMPLETED) &&
        t.createdAt >= dayStart &&
        t.createdAt < dayEnd
    );

    if (todaysWithdrawals.length >= MAX_DAILY_WITHDRAWAL_REQUESTS) {
      throw new Error(
        `Daily limit reached: Only ${MAX_DAILY_WITHDRAWAL_REQUESTS} withdrawal request per day is allowed.`
      );
    }

    const todaysAmount = todaysWithdrawals.reduce((sum, t) => sum + t.amount, 0);
    if (todaysAmount + amount > MAX_DAILY_WITHDRAWAL_ETB) {
      throw new Error(
        `Daily withdrawal cap of ${MAX_DAILY_WITHDRAWAL_ETB} ETB exceeded.`
      );
    }

    // Hold funds immediately in in-memory store
    const heldTx = await defaultLedgerStore.executeAtomicTransaction(
      input.userId,
      -amount,
      TransactionType.WITHDRAWAL,
      referenceLabel
    );

    const stored = memoryLedger.transactions.find((t) => t.id === heldTx.id);
    if (stored) {
      stored.status = TransactionStatus.PENDING;
      stored.paymentMethod = paymentMethod;
      stored.accountOrRef = accountOrPhone;
      stored.accountHolderName = recipientName;
      if (input.nowMs !== undefined) {
        stored.createdAt = new Date(input.nowMs);
      }
    }

    return {
      transaction: stored || { ...heldTx, status: TransactionStatus.PENDING },
      balance: heldTx.balanceAfter,
      message: "Withdrawal request submitted and pending admin approval.",
    };
  }

  const result = await prisma.$transaction(async (tx) => {
    const todaysWithdrawals = await tx.walletTransaction.findMany({
      where: {
        userId: input.userId,
        type: TransactionType.WITHDRAWAL,
        status: { in: [TransactionStatus.PENDING, TransactionStatus.COMPLETED] },
        createdAt: { gte: dayStart, lt: dayEnd },
      },
    });

    if (todaysWithdrawals.length >= MAX_DAILY_WITHDRAWAL_REQUESTS) {
      throw new Error(
        `Daily limit reached: Only ${MAX_DAILY_WITHDRAWAL_REQUESTS} withdrawal request per day is allowed.`
      );
    }

    const todaysAmount = todaysWithdrawals.reduce((sum, r) => sum + Number(r.amount), 0);
    if (todaysAmount + amount > MAX_DAILY_WITHDRAWAL_ETB) {
      throw new Error(
        `Daily withdrawal cap of ${MAX_DAILY_WITHDRAWAL_ETB} ETB exceeded.`
      );
    }

    const wallet = await tx.wallet.findUnique({ where: { userId: input.userId } });
    const balanceBefore = wallet ? Number(wallet.balance) : 0;
    if (balanceBefore < amount || !wallet) {
      throw new Error(
        `Insufficient funds: current balance is ${balanceBefore} ETB, requested ${amount} ETB`
      );
    }

    const balanceAfter = Math.round((balanceBefore - amount) * 100) / 100;
    await tx.wallet.update({
      where: { userId: input.userId },
      data: { balance: balanceAfter },
    });

    const createdTx = await tx.walletTransaction.create({
      data: {
        userId: input.userId,
        type: TransactionType.WITHDRAWAL,
        amount,
        balanceBefore,
        balanceAfter,
        reference: referenceLabel,
        status: TransactionStatus.PENDING,
        paymentMethod,
        accountOrRef: accountOrPhone,
        accountHolderName: recipientName,
      },
    });

    return { createdTx, balanceAfter };
  });

  await writeAuditLog({
    userId: input.userId,
    action: "WITHDRAWAL_REQUEST_CREATED",
    details: {
      txId: result.createdTx.id,
      amount,
      paymentMethod,
      accountOrPhone,
    },
  });

  return {
    transaction: {
      ...result.createdTx,
      amount: Number(result.createdTx.amount),
      balanceBefore: Number(result.createdTx.balanceBefore),
      balanceAfter: Number(result.createdTx.balanceAfter),
    },
    balance: result.balanceAfter,
    message: "Withdrawal request submitted and pending admin approval.",
  };
}

/**
 * Admin approves a PENDING deposit (credits wallet + 10% first deposit bonus) or withdrawal (marks COMPLETED).
 */
export async function approvePendingTransaction(input: ReviewTransactionInput) {
  const prisma = resolvePrisma(input.prismaOverride);
  const reviewNote = input.note?.trim() || "Approved by Admin";

  if (!prisma) {
    const tx = memoryLedger.transactions.find((t) => t.id === input.txId);
    if (!tx) throw new Error("Transaction not found");
    if (tx.status !== TransactionStatus.PENDING) {
      throw new Error(`Transaction is already ${tx.status}`);
    }

    if (tx.type === TransactionType.DEPOSIT) {
      const priorApprovedDeposits = memoryLedger.transactions.filter(
        (t) =>
          t.userId === tx.userId &&
          t.type === TransactionType.DEPOSIT &&
          t.status === TransactionStatus.COMPLETED &&
          !(t.reference || "").includes("Bonus")
      ).length;
      const isFirstDeposit = priorApprovedDeposits === 0;

      // Mark pending record completed & credit atomically via store
      tx.status = TransactionStatus.COMPLETED;
      tx.reviewedById = input.adminUserId;
      tx.reviewedAt = new Date();
      tx.reviewNote = reviewNote;

      // Credit balance cleanly using internal adjustment + reconcile fields on tx
      const currentBal = await memoryLedger.getBalance(tx.userId);
      const afterDeposit = Math.round((currentBal + tx.amount) * 100) / 100;
      tx.balanceBefore = currentBal;
      tx.balanceAfter = afterDeposit;
      // Credit balance cleanly without pushing a duplicate transaction record
      await memoryLedger.applyDirectBalanceAdjustment(tx.userId, tx.amount);

      let bonusAmount = 0;
      if (isFirstDeposit) {
        bonusAmount = Math.round(tx.amount * 0.1 * 100) / 100;
        if (bonusAmount > 0) {
          await memoryLedger.executeAtomicTransaction(
            tx.userId,
            bonusAmount,
            TransactionType.DEPOSIT,
            "First Deposit Bonus (10%)"
          );
        }
      }

      const finalBalance = await memoryLedger.getBalance(tx.userId);
      await writeAuditLog({
        userId: input.adminUserId,
        action: "ADMIN_APPROVE_DEPOSIT",
        details: { txId: tx.id, targetUserId: tx.userId, amount: tx.amount, bonusAmount },
        req: input.req,
      });

      return { transaction: tx, bonusAmount, isFirstDeposit, balance: finalBalance };
    }

    if (tx.type === TransactionType.WITHDRAWAL) {
      tx.status = TransactionStatus.COMPLETED;
      tx.reviewedById = input.adminUserId;
      tx.reviewedAt = new Date();
      tx.reviewNote = reviewNote;

      await writeAuditLog({
        userId: input.adminUserId,
        action: "ADMIN_APPROVE_WITHDRAWAL",
        details: { txId: tx.id, targetUserId: tx.userId, amount: tx.amount },
        req: input.req,
      });

      return { transaction: tx, bonusAmount: 0, isFirstDeposit: false, balance: await memoryLedger.getBalance(tx.userId) };
    }

    throw new Error(`Unsupported transaction type for approval: ${tx.type}`);
  }

  const outcome = await prisma.$transaction(async (dbTx) => {
    const pending = await dbTx.walletTransaction.findUnique({ where: { id: input.txId } });
    if (!pending) throw new Error("Transaction not found");
    if (pending.status !== TransactionStatus.PENDING) {
      throw new Error(`Transaction is already ${pending.status}`);
    }

    if (pending.type === TransactionType.DEPOSIT) {
      const amount = Number(pending.amount);
      const priorDeposits = await dbTx.walletTransaction.count({
        where: {
          userId: pending.userId,
          type: TransactionType.DEPOSIT,
          status: TransactionStatus.COMPLETED,
          OR: [{ reference: null }, { reference: { not: { contains: "Bonus" } } }],
        },
      });
      const isFirstDeposit = priorDeposits === 0;
      const bonusAmount = isFirstDeposit ? Math.round(amount * 0.1 * 100) / 100 : 0;

      let wallet = await dbTx.wallet.findUnique({ where: { userId: pending.userId } });
      if (!wallet) {
        wallet = await dbTx.wallet.create({ data: { userId: pending.userId, balance: 0 } });
      }

      const balanceBefore = Number(wallet.balance);
      const balanceAfterDeposit = Math.round((balanceBefore + amount) * 100) / 100;
      const finalBalance = Math.round((balanceAfterDeposit + bonusAmount) * 100) / 100;

      await dbTx.wallet.update({
        where: { userId: pending.userId },
        data: { balance: finalBalance },
      });

      const updatedTx = await dbTx.walletTransaction.update({
        where: { id: pending.id },
        data: {
          status: TransactionStatus.COMPLETED,
          balanceBefore,
          balanceAfter: balanceAfterDeposit,
          reviewedById: input.adminUserId,
          reviewedAt: new Date(),
          reviewNote,
        },
      });

      if (bonusAmount > 0) {
        await dbTx.walletTransaction.create({
          data: {
            userId: pending.userId,
            type: TransactionType.DEPOSIT,
            amount: bonusAmount,
            balanceBefore: balanceAfterDeposit,
            balanceAfter: finalBalance,
            reference: "First Deposit Bonus (10%)",
            status: TransactionStatus.COMPLETED,
            reviewedById: input.adminUserId,
            reviewedAt: new Date(),
          },
        });
      }

      return { updatedTx, bonusAmount, isFirstDeposit, balance: finalBalance, targetUserId: pending.userId, amount };
    }

    if (pending.type === TransactionType.WITHDRAWAL) {
      const updatedTx = await dbTx.walletTransaction.update({
        where: { id: pending.id },
        data: {
          status: TransactionStatus.COMPLETED,
          reviewedById: input.adminUserId,
          reviewedAt: new Date(),
          reviewNote,
        },
      });
      const wallet = await dbTx.wallet.findUnique({ where: { userId: pending.userId } });
      return {
        updatedTx,
        bonusAmount: 0,
        isFirstDeposit: false,
        balance: wallet ? Number(wallet.balance) : 0,
        targetUserId: pending.userId,
        amount: Number(pending.amount),
      };
    }

    throw new Error(`Unsupported transaction type for approval: ${pending.type}`);
  });

  const action =
    outcome.updatedTx.type === TransactionType.DEPOSIT
      ? "ADMIN_APPROVE_DEPOSIT"
      : "ADMIN_APPROVE_WITHDRAWAL";

  await Promise.all([
    writeAuditLog({
      userId: input.adminUserId,
      action,
      details: {
        txId: outcome.updatedTx.id,
        targetUserId: outcome.targetUserId,
        amount: outcome.amount,
        bonusAmount: outcome.bonusAmount,
      },
      req: input.req,
    }),
    createUserNotification({
      userId: outcome.targetUserId,
      type: action,
      title:
        outcome.updatedTx.type === TransactionType.DEPOSIT
          ? "Deposit Approved"
          : "Withdrawal Completed",
      body:
        outcome.updatedTx.type === TransactionType.DEPOSIT
          ? `Your deposit of ${outcome.amount} ETB was approved${
              outcome.bonusAmount > 0 ? ` (+${outcome.bonusAmount} ETB First Deposit Bonus)` : ""
            }.`
          : `Your withdrawal of ${outcome.amount} ETB has been paid out.`,
      payload: { txId: outcome.updatedTx.id },
    }),
  ]);

  return {
    transaction: outcome.updatedTx,
    bonusAmount: outcome.bonusAmount,
    isFirstDeposit: outcome.isFirstDeposit,
    balance: outcome.balance,
  };
}

/**
 * Admin rejects a PENDING deposit (cancels) or withdrawal (cancels and refunds held funds).
 */
export async function rejectPendingTransaction(input: ReviewTransactionInput) {
  const prisma = resolvePrisma(input.prismaOverride);
  const reviewNote = input.note?.trim() || "Rejected by Admin";

  if (!prisma) {
    const tx = memoryLedger.transactions.find((t) => t.id === input.txId);
    if (!tx) throw new Error("Transaction not found");
    if (tx.status !== TransactionStatus.PENDING) {
      throw new Error(`Transaction is already ${tx.status}`);
    }

    tx.status = TransactionStatus.CANCELLED;
    tx.reviewedById = input.adminUserId;
    tx.reviewedAt = new Date();
    tx.reviewNote = reviewNote;

    if (tx.type === TransactionType.WITHDRAWAL) {
      await memoryLedger.executeAtomicTransaction(
        tx.userId,
        tx.amount,
        TransactionType.REFUND,
        `Withdrawal Refund (Rejected): ${tx.id}`
      );
    }

    await writeAuditLog({
      userId: input.adminUserId,
      action:
        tx.type === TransactionType.DEPOSIT
          ? "ADMIN_REJECT_DEPOSIT"
          : "ADMIN_REJECT_WITHDRAWAL",
      details: { txId: tx.id, targetUserId: tx.userId, amount: tx.amount, reason: reviewNote },
      req: input.req,
    });

    return {
      transaction: tx,
      balance: await memoryLedger.getBalance(tx.userId),
    };
  }

  const outcome = await prisma.$transaction(async (dbTx) => {
    const pending = await dbTx.walletTransaction.findUnique({ where: { id: input.txId } });
    if (!pending) throw new Error("Transaction not found");
    if (pending.status !== TransactionStatus.PENDING) {
      throw new Error(`Transaction is already ${pending.status}`);
    }

    const updatedTx = await dbTx.walletTransaction.update({
      where: { id: pending.id },
      data: {
        status: TransactionStatus.CANCELLED,
        reviewedById: input.adminUserId,
        reviewedAt: new Date(),
        reviewNote,
      },
    });

    let balance = 0;
    const amount = Number(pending.amount);

    if (pending.type === TransactionType.WITHDRAWAL) {
      let wallet = await dbTx.wallet.findUnique({ where: { userId: pending.userId } });
      if (!wallet) {
        wallet = await dbTx.wallet.create({ data: { userId: pending.userId, balance: 0 } });
      }
      const before = Number(wallet.balance);
      balance = Math.round((before + amount) * 100) / 100;
      await dbTx.wallet.update({
        where: { userId: pending.userId },
        data: { balance },
      });
      await dbTx.walletTransaction.create({
        data: {
          userId: pending.userId,
          type: TransactionType.REFUND,
          amount,
          balanceBefore: before,
          balanceAfter: balance,
          reference: `Withdrawal Refund (Rejected): ${pending.id}`,
          status: TransactionStatus.COMPLETED,
          reviewedById: input.adminUserId,
          reviewedAt: new Date(),
          reviewNote,
        },
      });
    } else {
      const wallet = await dbTx.wallet.findUnique({ where: { userId: pending.userId } });
      balance = wallet ? Number(wallet.balance) : 0;
    }

    return { updatedTx, balance, targetUserId: pending.userId, amount };
  });

  const action =
    outcome.updatedTx.type === TransactionType.DEPOSIT
      ? "ADMIN_REJECT_DEPOSIT"
      : "ADMIN_REJECT_WITHDRAWAL";

  await Promise.all([
    writeAuditLog({
      userId: input.adminUserId,
      action,
      details: {
        txId: outcome.updatedTx.id,
        targetUserId: outcome.targetUserId,
        amount: outcome.amount,
        reason: reviewNote,
      },
      req: input.req,
    }),
    createUserNotification({
      userId: outcome.targetUserId,
      type: action,
      title:
        outcome.updatedTx.type === TransactionType.DEPOSIT
          ? "Deposit Rejected"
          : "Withdrawal Rejected & Refunded",
      body:
        outcome.updatedTx.type === TransactionType.DEPOSIT
          ? `Your deposit request (${outcome.amount} ETB) was rejected: ${reviewNote}`
          : `Your withdrawal request (${outcome.amount} ETB) was rejected and refunded to your wallet: ${reviewNote}`,
      payload: { txId: outcome.updatedTx.id },
    }),
  ]);

  return { transaction: outcome.updatedTx, balance: outcome.balance };
}

/**
 * Lists transactions for admin review (defaults to PENDING).
 */
export async function listTransactionsForReview(
  status: TransactionStatus | "ALL" = TransactionStatus.PENDING,
  prismaOverride?: PrismaClient | null
) {
  const prisma = resolvePrisma(prismaOverride);

  if (!prisma) {
    return memoryLedger.transactions
      .filter((t) =>
        status === "ALL"
          ? t.type === TransactionType.DEPOSIT || t.type === TransactionType.WITHDRAWAL
          : t.status === status &&
            (t.type === TransactionType.DEPOSIT || t.type === TransactionType.WITHDRAWAL)
      )
      .sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime());
  }

  return prisma.walletTransaction.findMany({
    where: {
      ...(status === "ALL" ? {} : { status }),
      type: { in: [TransactionType.DEPOSIT, TransactionType.WITHDRAWAL] },
    },
    include: {
      user: {
        select: {
          id: true,
          username: true,
          firstName: true,
          lastName: true,
          telegramId: true,
          wallet: true,
        },
      },
    },
    orderBy: { createdAt: "desc" },
    take: 100,
  });
}
