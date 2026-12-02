import { TransactionStatus, TransactionType } from "@conquor/shared";
import type {
  AtomicTransactionItem,
  MatchSettlementInput,
  MatchSettlementSummary,
  SettlementService,
  WalletService,
} from "@conquor/wallet";
import { getPrisma } from "../db.js";
import { writeAuditLog } from "./audit.js";

export interface PendingReconciliationItem {
  id: string;
  matchId: string;
  userId: string;
  delta: number;
  type: TransactionType;
  reference: string;
  attempts: number;
  lastError: string;
  createdAt: Date;
  lastAttemptAt: Date;
}

export interface ReserveHealthReport {
  policy: {
    settlementModel: "SELF_FUNDED_2X";
    commissionAllocationRate: number;
    forfeit1xRefundPolicy: string;
    forfeit2xPolicy: string;
  };
  reserveBalance: number;
  totalInflows: number;
  totalOutflows: number;
  minHealthyThreshold: number;
  status: "HEALTHY" | "WARNING" | "CRITICAL";
  unreconciledCount: number;
  transactions: Array<{
    id: string;
    matchId: string | null;
    amount: number;
    reason: string;
    createdAt: Date;
  }>;
}

const DEFAULT_RESERVE_THRESHOLD = 2000; // ETB (supports 4x 500 ETB max stake coverage)

export class SettlementReconciliationService {
  private pendingQueue = new Map<string, PendingReconciliationItem>();
  private sweepTimer: NodeJS.Timeout | null = null;

  private makeKey(item: Pick<AtomicTransactionItem, "userId" | "type" | "reference">): string {
    return `${item.userId}::${item.type}::${item.reference || ""}`;
  }

  /**
   * Executes match settlement atomically. If the transaction fails, builds the exact
   * settlement items and registers them for retry & reconciliation so no player loses funds.
   */
  async settleWithReconciliation(
    settlementService: SettlementService,
    input: MatchSettlementInput
  ): Promise<{ summary: MatchSettlementSummary; reconciledImmediately: boolean; error?: string }> {
    const built = settlementService.buildSettlementBatch(input);

    try {
      const summary = await settlementService.settleMatch(input);
      return { summary, reconciledImmediately: true };
    } catch (err: any) {
      const errorMsg = err?.message || "Unknown settlement error";
      console.error("[SettlementError] Atomic settlement failed, queuing reconciliation:", {
        matchId: input.matchId,
        error: errorMsg,
      });

      await this.enqueueFailedItems(input.matchId, built.items, errorMsg);

      const fallbackSummary: MatchSettlementSummary = {
        matchId: input.matchId,
        potAmount: built.settlement.potAmount,
        houseCut: built.settlement.houseCut,
        payoutAmount: built.settlement.netPayout,
        multiplier: built.settlement.multiplier,
        reserveContribution: built.settlement.reserveContribution,
        winnerUserId: input.winnerUserId,
        refundedUserIds: [],
      };

      return {
        summary: fallbackSummary,
        reconciledImmediately: false,
        error: errorMsg,
      };
    }
  }

  /**
   * Queues unapplied payout/refund items in memory and persists FAILED records when DB is available.
   */
  async enqueueFailedItems(
    matchId: string,
    items: AtomicTransactionItem[],
    errorMsg: string
  ): Promise<void> {
    const prisma = getPrisma();

    for (const item of items) {
      const reference = item.reference || `Settlement: ${matchId}`;
      const key = this.makeKey({ ...item, reference });
      const existing = this.pendingQueue.get(key);

      this.pendingQueue.set(key, {
        id: existing?.id || `rec_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
        matchId,
        userId: item.userId,
        delta: item.delta,
        type: item.type,
        reference,
        attempts: (existing?.attempts ?? 0) + 1,
        lastError: errorMsg,
        createdAt: existing?.createdAt || new Date(),
        lastAttemptAt: new Date(),
      });

      if (prisma) {
        try {
          const alreadyLogged = await prisma.walletTransaction.findFirst({
            where: {
              userId: item.userId,
              type: item.type,
              reference,
              status: { in: [TransactionStatus.FAILED, TransactionStatus.COMPLETED] },
            },
          });
          if (!alreadyLogged) {
            const wallet = await prisma.wallet.findUnique({ where: { userId: item.userId } });
            const bal = wallet ? Number(wallet.balance) : 0;
            await prisma.walletTransaction.create({
              data: {
                userId: item.userId,
                type: item.type,
                amount: Math.abs(item.delta),
                balanceBefore: bal,
                balanceAfter: bal,
                reference,
                status: TransactionStatus.FAILED,
                reviewNote: `Pending reconciliation: ${errorMsg}`,
              },
            });
          }
        } catch (dbErr: any) {
          console.error("[ReconciliationPersistError]", dbErr.message);
        }
      }
    }

    await writeAuditLog({
      userId: null,
      action: "SETTLEMENT_RECONCILIATION_QUEUED",
      details: { matchId, itemCount: items.length, error: errorMsg },
    });
  }

  /**
   * Retries all pending failed payouts/refunds (both in-memory queue and DB FAILED rows).
   */
  async runReconciliationSweep(walletService: WalletService): Promise<{
    attempted: number;
    resolved: number;
    stillFailing: number;
  }> {
    let attempted = 0;
    let resolved = 0;
    let stillFailing = 0;

    // Load persisted FAILED payouts/refunds from DB if connected
    const prisma = getPrisma();
    if (prisma) {
      try {
        const failedRows = await prisma.walletTransaction.findMany({
          where: {
            status: TransactionStatus.FAILED,
            type: { in: [TransactionType.PAYOUT, TransactionType.REFUND] },
          },
          take: 50,
          orderBy: { createdAt: "asc" },
        });
        for (const row of failedRows) {
          const ref = row.reference || `Reconcile: ${row.id}`;
          const key = this.makeKey({
            userId: row.userId,
            type: row.type as TransactionType,
            reference: ref,
          });
          if (!this.pendingQueue.has(key)) {
            this.pendingQueue.set(key, {
              id: row.id,
              matchId: ref.split(":")[1]?.trim() || "unknown",
              userId: row.userId,
              delta: Number(row.amount),
              type: row.type as TransactionType,
              reference: ref,
              attempts: 1,
              lastError: row.reviewNote || "Previously failed",
              createdAt: row.createdAt,
              lastAttemptAt: new Date(),
            });
          }
        }
      } catch (err: any) {
        console.warn("[ReconciliationSweep] Could not query DB FAILED rows:", err.message);
      }
    }

    for (const [key, item] of Array.from(this.pendingQueue.entries())) {
      attempted++;
      try {
        await walletService.executeBatch([
          {
            userId: item.userId,
            delta: item.delta,
            type: item.type,
            reference: item.reference,
          },
        ]);
        this.pendingQueue.delete(key);
        resolved++;
      } catch (err: any) {
        stillFailing++;
        item.attempts += 1;
        item.lastAttemptAt = new Date();
        item.lastError = err?.message || "Retry failed";
        this.pendingQueue.set(key, item);
      }
    }

    if (resolved > 0) {
      await writeAuditLog({
        userId: null,
        action: "SETTLEMENT_RECONCILIATION_RESOLVED",
        details: { attempted, resolved, stillFailing },
      });
    }

    return { attempted, resolved, stillFailing };
  }

  getPendingItems(): PendingReconciliationItem[] {
    return Array.from(this.pendingQueue.values());
  }

  startBackgroundWorker(walletService: WalletService, intervalMs = 30000): void {
    if (this.sweepTimer) return;
    this.sweepTimer = setInterval(() => {
      if (this.pendingQueue.size > 0 || getPrisma()) {
        this.runReconciliationSweep(walletService).catch((err) =>
          console.error("[ReconciliationWorkerError]", err)
        );
      }
    }, intervalMs);
    // Avoid keeping test/process event loops alive unnaturally
    this.sweepTimer.unref?.();
  }

  stopBackgroundWorker(): void {
    if (this.sweepTimer) {
      clearInterval(this.sweepTimer);
      this.sweepTimer = null;
    }
  }

  async getReserveHealthReport(): Promise<ReserveHealthReport> {
    const prisma = getPrisma();
    const policy = {
      settlementModel: "SELF_FUNDED_2X" as const,
      commissionAllocationRate: 0.5,
      forfeit1xRefundPolicy:
        "All losers (including forfeited players) lose 1x stake and receive their 1x advance deposit refund on 1x wins.",
      forfeit2xPolicy:
        "All losers' 2x stakes/deposits go to self-fund the 2x winner payout.",
    };

    const unreconciledCount = this.pendingQueue.size;

    if (!prisma) {
      return {
        policy,
        reserveBalance: 5000,
        totalInflows: 5000,
        totalOutflows: 0,
        minHealthyThreshold: DEFAULT_RESERVE_THRESHOLD,
        status: unreconciledCount > 0 ? "WARNING" : "HEALTHY",
        unreconciledCount,
        transactions: [],
      };
    }

    const [transactions, sumAll, inflowAgg, outflowAgg, failedDbCount] = await Promise.all([
      prisma.reserveTransaction.findMany({
        take: 100,
        orderBy: { createdAt: "desc" },
      }),
      prisma.reserveTransaction.aggregate({ _sum: { amount: true } }),
      prisma.reserveTransaction.aggregate({
        where: { amount: { gt: 0 } },
        _sum: { amount: true },
      }),
      prisma.reserveTransaction.aggregate({
        where: { amount: { lt: 0 } },
        _sum: { amount: true },
      }),
      prisma.walletTransaction.count({
        where: {
          status: TransactionStatus.FAILED,
          type: { in: [TransactionType.PAYOUT, TransactionType.REFUND] },
        },
      }),
    ]);

    const reserveBalance = Number(sumAll._sum.amount || 0);
    const totalInflows = Number(inflowAgg._sum.amount || 0);
    const totalOutflows = Math.abs(Number(outflowAgg._sum.amount || 0));
    const totalUnreconciled = Math.max(unreconciledCount, failedDbCount);

    let status: "HEALTHY" | "WARNING" | "CRITICAL" = "HEALTHY";
    if (reserveBalance < 0 || totalUnreconciled > 5) {
      status = "CRITICAL";
    } else if (reserveBalance < DEFAULT_RESERVE_THRESHOLD || totalUnreconciled > 0) {
      status = "WARNING";
    }

    return {
      policy,
      reserveBalance,
      totalInflows,
      totalOutflows,
      minHealthyThreshold: DEFAULT_RESERVE_THRESHOLD,
      status,
      unreconciledCount: totalUnreconciled,
      transactions: transactions.map((t) => ({
        id: t.id,
        matchId: t.matchId,
        amount: Number(t.amount),
        reason: t.reason,
        createdAt: t.createdAt,
      })),
    };
  }
}

export const settlementReconciliation = new SettlementReconciliationService();
