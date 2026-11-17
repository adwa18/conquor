import { describe, it, expect, beforeEach } from "vitest";
import { TransactionStatus, TransactionType, WinType } from "@conquor/shared";
import {
  WalletService,
  SettlementService,
  type WalletLedgerStore,
  type RecordedTransaction,
} from "../src/index.js";

class InMemoryWalletStore implements WalletLedgerStore {
  private balances = new Map<string, number>();
  public transactions: RecordedTransaction[] = [];

  async getBalance(userId: string): Promise<number> {
    return this.balances.get(userId) || 0;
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
      id: `tx_${Date.now()}_${Math.random()}`,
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

    // Deposit 500 ETB
    const depTx = await walletService.deposit(userId, 500, "Initial Deposit");
    expect(depTx.balanceBefore).toBe(0);
    expect(depTx.balanceAfter).toBe(500);
    expect(await walletService.getBalance(userId)).toBe(500);

    // Withdraw 200 ETB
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

    // Lock 100 ETB stake
    const stakeTx = await walletService.lockStake(userId, 100, "match-abc");
    expect(stakeTx.balanceAfter).toBe(100);

    // Refund 100 ETB
    const refundTx = await walletService.refundStake(userId, 100, "match-abc");
    expect(refundTx.balanceAfter).toBe(200);
  });

  it("settles 1x normal win: pot 400, house 40, winner gets 360", async () => {
    const winnerId = "winner-1";
    const summary = await settlementService.settleMatch({
      matchId: "match-1",
      stake: 100,
      playerCount: 4,
      winnerUserId: winnerId,
      winType: WinType.NORMAL,
      multiplier: 1,
      participantUserIds: [winnerId, "p2", "p3", "p4"],
    });

    expect(summary.potAmount).toBe(400);
    expect(summary.houseCut).toBe(40);
    expect(summary.payoutAmount).toBe(360);
    expect(summary.reserveContribution).toBe(0);
    expect(await walletService.getBalance(winnerId)).toBe(360);
  });

  it("settles 2x double win: pot 400, house 40, winner gets 720, reserve contributes 360", async () => {
    const winnerId = "winner-dobe";
    const summary = await settlementService.settleMatch({
      matchId: "match-dobe",
      stake: 100,
      playerCount: 4,
      winnerUserId: winnerId,
      winType: WinType.DOBE,
      multiplier: 2,
      participantUserIds: [winnerId, "p2", "p3", "p4"],
    });

    expect(summary.potAmount).toBe(400);
    expect(summary.houseCut).toBe(40);
    expect(summary.payoutAmount).toBe(720);
    expect(summary.reserveContribution).toBe(360);
    expect(await walletService.getBalance(winnerId)).toBe(720);
  });
});
