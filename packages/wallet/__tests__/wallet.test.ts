import { describe, it, expect, beforeEach } from "vitest";
import { TransactionStatus, TransactionType, WinType } from "@conquor/shared";
import {
  WalletService,
  SettlementService,
  type AtomicTransactionItem,
  type WalletLedgerStore,
  type RecordedTransaction,
} from "../src/index.js";

class InMemoryWalletStore implements WalletLedgerStore {
  private balances = new Map<string, number>();
  public transactions: RecordedTransaction[] = [];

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
    const snapshot = new Map(this.balances);
    const txLen = this.transactions.length;
    const out: RecordedTransaction[] = [];

    try {
      for (const item of items) {
        if (item.reference) {
          const dup = this.transactions.find(
            (t) =>
              t.userId === item.userId &&
              t.type === item.type &&
              t.reference === item.reference &&
              t.status === TransactionStatus.COMPLETED
          );
          if (dup) {
            out.push(dup);
            continue;
          }
        }

        const current = await this.getBalance(item.userId);
        const next = Math.round((current + item.delta) * 100) / 100;
        if (next < 0) {
          throw new Error(`Insufficient funds: cannot reduce balance below 0`);
        }
        this.balances.set(item.userId, next);

        const tx: RecordedTransaction = {
          id: `tx_${Date.now()}_${Math.random()}`,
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
        out.push(tx);
      }
      return out;
    } catch (err) {
      this.balances = snapshot;
      this.transactions.length = txLen;
      throw err;
    }
  }
}

describe("Wallet & Settlement Service", () => {
  let store: InMemoryWalletStore;
  let walletService: WalletService;
  let settlementService: SettlementService;

  beforeEach(() => {
    store = new InMemoryWalletStore();
    walletService = new WalletService(store);
    settlementService = new SettlementService(walletService);
  });

  it("handles admin deposit and user withdrawal", async () => {
    const userId = "user-123";

    const depTx = await walletService.deposit(userId, 500, "Initial Deposit");
    expect(depTx.balanceBefore).toBe(0);
    expect(depTx.balanceAfter).toBe(500);
    expect(await walletService.getBalance(userId)).toBe(500);

    const withTx = await walletService.withdraw(userId, 200, "Cashout");
    expect(withTx.balanceBefore).toBe(500);
    expect(withTx.balanceAfter).toBe(300);
    expect(await walletService.getBalance(userId)).toBe(300);
  });

  it("rejects withdrawal if funds are insufficient", async () => {
    const userId = "user-poor";
    await expect(walletService.withdraw(userId, 50)).rejects.toThrow("Insufficient funds");
  });

  it("locks stake and refunds stake", async () => {
    const userId = "user-player";
    await walletService.deposit(userId, 200);

    const stakeTx = await walletService.lockStake(userId, 100, "match-abc");
    expect(stakeTx.balanceAfter).toBe(100);

    const refundTx = await walletService.refundStake(userId, 100, "match-abc");
    expect(refundTx.balanceAfter).toBe(200);
  });

  it("settles 1x win atomically: winner gets payout + 1x refund, ALL losers (incl. forfeits) get 1x refund", async () => {
    const participants = ["winner-1", "p2", "p3-forfeited", "p4"];
    for (const uid of participants) {
      await walletService.deposit(uid, 500);
      await walletService.lockStake(uid, 200 as any, "match-1"); // 2x lock
    }

    const summary = await settlementService.settleMatch({
      matchId: "match-1",
      stake: 100,
      playerCount: 4,
      winnerUserId: "winner-1",
      winType: WinType.NORMAL,
      multiplier: 1,
      participantUserIds: participants,
    });

    expect(summary.potAmount).toBe(400);
    expect(summary.houseCut).toBe(40);
    expect(summary.payoutAmount).toBe(360);
    expect(summary.refundedUserIds).toEqual(["winner-1", "p2", "p3-forfeited", "p4"]);

    // Winner: 500 - 200 + 360 + 100 = 760
    expect(await walletService.getBalance("winner-1")).toBe(760);
    // Every loser (including forfeited) loses only 1x (100): 500 - 200 + 100 = 400
    expect(await walletService.getBalance("p2")).toBe(400);
    expect(await walletService.getBalance("p3-forfeited")).toBe(400);
    expect(await walletService.getBalance("p4")).toBe(400);
  });

  it("settles 2x win atomically: all 2x loser stakes consumed, winner gets 630 payout + 1x deposit refund", async () => {
    const participants = ["winner-dobe", "p2", "p3-forfeited", "p4"];
    for (const uid of participants) {
      await walletService.deposit(uid, 500);
      await walletService.lockStake(uid, 200 as any, "match-dobe"); // 2x lock
    }

    const summary = await settlementService.settleMatch({
      matchId: "match-dobe",
      stake: 100,
      playerCount: 4,
      winnerUserId: "winner-dobe",
      winType: WinType.DOBE,
      multiplier: 2,
      participantUserIds: participants,
    });

    expect(summary.potAmount).toBe(700);
    expect(summary.houseCut).toBe(70);
    expect(summary.payoutAmount).toBe(630);
    expect(summary.refundedUserIds).toEqual(["winner-dobe"]);

    // Winner: 500 - 200 + 630 + 100 = 1030
    expect(await walletService.getBalance("winner-dobe")).toBe(1030);
    // Losers lose full 2x (200): 500 - 200 = 300
    expect(await walletService.getBalance("p2")).toBe(300);
    expect(await walletService.getBalance("p3-forfeited")).toBe(300);
    expect(await walletService.getBalance("p4")).toBe(300);
  });

  it("is idempotent on duplicate settlement calls and rolls back failed batches cleanly", async () => {
    await walletService.deposit("u1", 100);
    await expect(
      walletService.executeBatch([
        { userId: "u1", delta: 500, type: TransactionType.PAYOUT, reference: "dup-1" },
        { userId: "u2", delta: -50, type: TransactionType.WITHDRAWAL, reference: "fail-1" },
      ])
    ).rejects.toThrow("Insufficient funds");

    // First credit must be rolled back because second failed
    expect(await walletService.getBalance("u1")).toBe(100);

    // Duplicate settlement calls with same matchId must never double-credit
    await settlementService.settleMatch({
      matchId: "match-idem",
      stake: 100,
      playerCount: 2,
      winnerUserId: "u1",
      winType: WinType.NORMAL,
      multiplier: 1,
      participantUserIds: ["u1", "u2"],
    });
    const balAfterFirst = await walletService.getBalance("u1");

    await settlementService.settleMatch({
      matchId: "match-idem",
      stake: 100,
      playerCount: 2,
      winnerUserId: "u1",
      winType: WinType.NORMAL,
      multiplier: 1,
      participantUserIds: ["u1", "u2"],
    });
    expect(await walletService.getBalance("u1")).toBe(balAfterFirst);
  });
});
