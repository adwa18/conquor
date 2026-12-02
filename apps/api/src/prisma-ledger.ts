import { TransactionStatus, TransactionType } from "@conquor/shared";
import type {
  AtomicTransactionItem,
  RecordedTransaction,
  WalletLedgerStore,
} from "@conquor/wallet";
import type { PrismaClient } from "@prisma/client";
import { getPrisma } from "./db.js";
import { config } from "./config.js";

export interface ExtendedPendingTx extends RecordedTransaction {
  paymentMethod?: string | null;
  accountOrRef?: string | null;
  accountHolderName?: string | null;
  reviewedById?: string | null;
  reviewedAt?: Date | null;
  reviewNote?: string | null;
}

/**
 * Explicit development/test in-memory ledger store used ONLY when DATABASE_URL is unset
 * outside of production. Never used as a silent fallback when Postgres fails.
 */
export class InMemoryLedgerStore implements WalletLedgerStore {
  private balances = new Map<string, number>();
  public transactions: ExtendedPendingTx[] = [];

  seedInitialBalanceIfMissing(userId: string, initialAmount = 1000): void {
    if (!this.balances.has(userId)) {
      this.balances.set(userId, initialAmount);
    }
  }

  async applyDirectBalanceAdjustment(userId: string, delta: number): Promise<number> {
    const current = await this.getBalance(userId);
    const next = Math.round((current + delta) * 100) / 100;
    if (next < 0) {
      throw new Error("Insufficient funds: cannot reduce balance below 0");
    }
    this.balances.set(userId, next);
    return next;
  }

  async getBalance(userId: string): Promise<number> {
    return this.balances.get(userId) ?? 0;
  }

  async executeAtomicTransaction(
    userId: string,
    delta: number,
    type: TransactionType,
    reference?: string | null
  ): Promise<RecordedTransaction> {
    const [tx] = await this.executeAtomicBatch([{ userId, delta, type, reference }]);
    return tx!;
  }

  async executeAtomicBatch(items: AtomicTransactionItem[]): Promise<RecordedTransaction[]> {
    const balanceSnapshot = new Map(this.balances);
    const txLenSnapshot = this.transactions.length;
    const results: RecordedTransaction[] = [];

    try {
      for (const item of items) {
        // Idempotency check on (userId, type, reference)
        if (item.reference) {
          const existing = this.transactions.find(
            (t) =>
              t.userId === item.userId &&
              t.type === item.type &&
              t.reference === item.reference &&
              t.status === TransactionStatus.COMPLETED
          );
          if (existing) {
            results.push(existing);
            continue;
          }
        }

        const current = await this.getBalance(item.userId);
        const next = Math.round((current + item.delta) * 100) / 100;
        if (next < 0) {
          throw new Error("Insufficient funds: cannot reduce balance below 0");
        }

        this.balances.set(item.userId, next);

        const tx: ExtendedPendingTx = {
          id: `tx_${Date.now()}_${Math.random().toString(36).substring(2, 8)}`,
          userId: item.userId,
          type: item.type,
          amount: Math.abs(item.delta),
          balanceBefore: current,
          balanceAfter: next,
          reference: item.reference || null,
          status: TransactionStatus.COMPLETED,
          createdAt: new Date(),
        };
        this.transactions.push(tx);
        results.push(tx);
      }

      return results;
    } catch (err) {
      // Atomic rollback of in-memory state
      this.balances = balanceSnapshot;
      this.transactions.length = txLenSnapshot;
      throw err;
    }
  }

  reset(): void {
    this.balances.clear();
    this.transactions = [];
  }
}

export const memoryLedger = new InMemoryLedgerStore();
let loggedMemoryModeWarning = false;

function resolveLedgerMode(prismaOverride?: PrismaClient | null): PrismaClient | null {
  const prisma = prismaOverride !== undefined ? prismaOverride : getPrisma();
  if (!prisma) {
    if (config.nodeEnv === "production") {
      throw new Error(
        "[Ledger] DATABASE_URL is required in production. In-memory ledger is disabled."
      );
    }
    if (!loggedMemoryModeWarning) {
      loggedMemoryModeWarning = true;
      console.warn(
        "[Ledger] DATABASE_URL is not configured — using explicit dev/test InMemoryLedgerStore."
      );
    }
    return null;
  }
  return prisma;
}

async function applyPrismaItem(
  tx: Parameters<Parameters<PrismaClient["$transaction"]>[0]>[0],
  item: AtomicTransactionItem
): Promise<RecordedTransaction> {
  // Idempotency: never double-apply an already-completed (userId, type, reference)
  if (item.reference) {
    const existingCompleted = await tx.walletTransaction.findFirst({
      where: {
        userId: item.userId,
        type: item.type,
        reference: item.reference,
        status: TransactionStatus.COMPLETED,
      },
    });
    if (existingCompleted) {
      return {
        id: existingCompleted.id,
        userId: existingCompleted.userId,
        type: existingCompleted.type as TransactionType,
        amount: Number(existingCompleted.amount),
        balanceBefore: Number(existingCompleted.balanceBefore),
        balanceAfter: Number(existingCompleted.balanceAfter),
        reference: existingCompleted.reference,
        status: existingCompleted.status as TransactionStatus,
        createdAt: existingCompleted.createdAt,
      };
    }
  }

  let wallet = await tx.wallet.findUnique({ where: { userId: item.userId } });
  if (!wallet) {
    wallet = await tx.wallet.create({
      data: { userId: item.userId, balance: 0 },
    });
  }

  const balanceBefore = Number(wallet.balance);
  const balanceAfter = Math.round((balanceBefore + item.delta) * 100) / 100;

  if (balanceAfter < 0) {
    throw new Error("Insufficient funds in wallet");
  }

  await tx.wallet.update({
    where: { userId: item.userId },
    data: { balance: balanceAfter },
  });

  // If a FAILED record exists for this exact settlement item, reconcile it to COMPLETED
  const failedRecord = item.reference
    ? await tx.walletTransaction.findFirst({
        where: {
          userId: item.userId,
          type: item.type,
          reference: item.reference,
          status: TransactionStatus.FAILED,
        },
      })
    : null;

  const persisted = failedRecord
    ? await tx.walletTransaction.update({
        where: { id: failedRecord.id },
        data: {
          amount: Math.abs(item.delta),
          balanceBefore,
          balanceAfter,
          status: TransactionStatus.COMPLETED,
          reviewedAt: new Date(),
          reviewNote: "Reconciled failed transaction",
        },
      })
    : await tx.walletTransaction.create({
        data: {
          userId: item.userId,
          type: item.type,
          amount: Math.abs(item.delta),
          balanceBefore,
          balanceAfter,
          reference: item.reference || null,
          status: TransactionStatus.COMPLETED,
        },
      });

  return {
    id: persisted.id,
    userId: persisted.userId,
    type: persisted.type as TransactionType,
    amount: Number(persisted.amount),
    balanceBefore: Number(persisted.balanceBefore),
    balanceAfter: Number(persisted.balanceAfter),
    reference: persisted.reference,
    status: persisted.status as TransactionStatus,
    createdAt: persisted.createdAt,
  };
}

/**
 * Authoritative PostgreSQL-backed WalletLedgerStore.
 * Never falls back silently to in-memory storage when PostgreSQL queries fail.
 */
export class HybridLedgerStore implements WalletLedgerStore {
  constructor(private readonly getPrismaClient?: () => PrismaClient | null) {}

  private getClient(): PrismaClient | null {
    return resolveLedgerMode(this.getPrismaClient ? this.getPrismaClient() : undefined);
  }

  async getBalance(userId: string): Promise<number> {
    const prisma = this.getClient();
    if (!prisma) {
      return memoryLedger.getBalance(userId);
    }

    const wallet = await prisma.wallet.findUnique({
      where: { userId },
    });
    return wallet ? Number(wallet.balance) : 0;
  }

  async executeAtomicTransaction(
    userId: string,
    delta: number,
    type: TransactionType,
    reference?: string | null
  ): Promise<RecordedTransaction> {
    const [tx] = await this.executeAtomicBatch([{ userId, delta, type, reference }]);
    return tx!;
  }

  async executeAtomicBatch(items: AtomicTransactionItem[]): Promise<RecordedTransaction[]> {
    if (items.length === 0) return [];

    const prisma = this.getClient();
    if (!prisma) {
      return memoryLedger.executeAtomicBatch(items);
    }

    return prisma.$transaction(async (tx) => {
      const results: RecordedTransaction[] = [];
      for (const item of items) {
        results.push(await applyPrismaItem(tx, item));
      }
      return results;
    });
  }
}

export const defaultLedgerStore = new HybridLedgerStore();
