import {
  TransactionStatus,
  TransactionType,
} from "@conquor/shared";
import type {
  RecordedTransaction,
  WalletLedgerStore,
} from "@conquor/wallet";
import { getPrisma } from "./db.js";

// In-memory fallback ledger when no database is connected
class InMemoryLedgerStore implements WalletLedgerStore {
  private balances = new Map<string, number>();
  public transactions: RecordedTransaction[] = [];

  async getBalance(userId: string): Promise<number> {
    return this.balances.get(userId) || 1000; // Provide starting 1000 ETB for easy dev testing
  }

  async executeAtomicTransaction(
    userId: string,
    delta: number,
    type: TransactionType,
    reference?: string | null
  ): Promise<RecordedTransaction> {
    const current = await this.getBalance(userId);
    const next = Math.round((current + delta) * 100) / 100;
    if (next < 0) {
      throw new Error(`Insufficient funds: cannot reduce balance below 0`);
    }

    this.balances.set(userId, next);

    const tx: RecordedTransaction = {
      id: `tx_${Date.now()}_${Math.random().toString(36).substring(2, 8)}`,
      userId,
      type,
      amount: Math.abs(delta),
      balanceBefore: current,
      balanceAfter: next,
      reference: reference || null,
      status: TransactionStatus.COMPLETED,
      createdAt: new Date(),
    };
    this.transactions.push(tx);
    return tx;
  }
}

const memoryLedger = new InMemoryLedgerStore();

export class HybridLedgerStore implements WalletLedgerStore {
  async getBalance(userId: string): Promise<number> {
    const prisma = getPrisma();
    if (!prisma) {
      return memoryLedger.getBalance(userId);
    }

    try {
      const wallet = await (prisma as any).wallet.findUnique({
        where: { userId },
      });
      return wallet ? Number(wallet.balance) : 0;
    } catch {
      return memoryLedger.getBalance(userId);
    }
  }

  async executeAtomicTransaction(
    userId: string,
    delta: number,
    type: TransactionType,
    reference?: string | null
  ): Promise<RecordedTransaction> {
    const prisma = getPrisma();
    if (!prisma) {
      return memoryLedger.executeAtomicTransaction(userId, delta, type, reference);
    }

    try {
      return await (prisma as any).$transaction(async (tx: any) => {
        let wallet = await tx.wallet.findUnique({ where: { userId } });
        if (!wallet) {
          wallet = await tx.wallet.create({
            data: { userId, balance: 0 },
          });
        }

        const balanceBefore = Number(wallet.balance);
        const balanceAfter = Math.round((balanceBefore + delta) * 100) / 100;

        if (balanceAfter < 0) {
          throw new Error("Insufficient funds in wallet");
        }

        await tx.wallet.update({
          where: { userId },
          data: { balance: balanceAfter },
        });

        const createdTx = await tx.walletTransaction.create({
          data: {
            userId,
            type,
            amount: Math.abs(delta),
            balanceBefore,
            balanceAfter,
            reference: reference || null,
            status: TransactionStatus.COMPLETED,
          },
        });

        return {
          id: createdTx.id,
          userId: createdTx.userId,
          type: createdTx.type as TransactionType,
          amount: Number(createdTx.amount),
          balanceBefore: Number(createdTx.balanceBefore),
          balanceAfter: Number(createdTx.balanceAfter),
          reference: createdTx.reference,
          status: createdTx.status as TransactionStatus,
          createdAt: createdTx.createdAt,
        };
      });
    } catch (err: any) {
      console.warn("DB transaction error, falling back to in-memory ledger:", err.message);
      return memoryLedger.executeAtomicTransaction(userId, delta, type, reference);
    }
  }
}

export const defaultLedgerStore = new HybridLedgerStore();
