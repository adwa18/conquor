import { TransactionType, type StakeAmount } from "@conquor/shared";
import type { RecordedTransaction, WalletLedgerStore } from "./types.js";

export class WalletService {
  constructor(private readonly store: WalletLedgerStore) {}

  async getBalance(userId: string): Promise<number> {
    return this.store.getBalance(userId);
  }

  async hasSufficientBalance(userId: string, requiredAmount: number): Promise<boolean> {
    const balance = await this.store.getBalance(userId);
    return balance >= requiredAmount;
  }

  /**
   * Admin deposit (credits ETB to user balance)
   */
  async deposit(
    userId: string,
    amount: number,
    reference?: string | null
  ): Promise<RecordedTransaction> {
    if (amount <= 0) {
      throw new Error("Deposit amount must be strictly positive");
    }
    return this.store.executeAtomicTransaction(
      userId,
      amount,
      TransactionType.DEPOSIT,
      reference || "Admin Deposit"
    );
  }

  /**
   * User withdrawal (debits ETB from user balance)
   */
  async withdraw(
    userId: string,
    amount: number,
    reference?: string | null
  ): Promise<RecordedTransaction> {
    if (amount <= 0) {
      throw new Error("Withdrawal amount must be strictly positive");
    }
    const current = await this.store.getBalance(userId);
    if (current < amount) {
      throw new Error(`Insufficient funds: current balance is ${current} ETB, requested ${amount} ETB`);
    }
    return this.store.executeAtomicTransaction(
      userId,
      -amount,
      TransactionType.WITHDRAWAL,
      reference || "User Withdrawal"
    );
  }

  /**
   * Deduct match entry stake
   */
  async lockStake(
    userId: string,
    stake: StakeAmount,
    matchId: string
  ): Promise<RecordedTransaction> {
    const current = await this.store.getBalance(userId);
    if (current < stake) {
      throw new Error(`Insufficient balance for stake: required ${stake} ETB, available ${current} ETB`);
    }
    return this.store.executeAtomicTransaction(
      userId,
      -stake,
      TransactionType.STAKE,
      `Match Stake: ${matchId}`
    );
  }

  /**
   * Refund match stake if cancelled/aborted
   */
  async refundStake(
    userId: string,
    stake: StakeAmount,
    matchId: string
  ): Promise<RecordedTransaction> {
    return this.store.executeAtomicTransaction(
      userId,
      stake,
      TransactionType.REFUND,
      `Match Refund: ${matchId}`
    );
  }

  /**
   * Credit match payout to winner
   */
  async creditPayout(
    winnerUserId: string,
    payoutAmount: number,
    matchId: string
  ): Promise<RecordedTransaction> {
    if (payoutAmount <= 0) {
      throw new Error("Payout amount must be positive");
    }
    return this.store.executeAtomicTransaction(
      winnerUserId,
      payoutAmount,
      TransactionType.PAYOUT,
      `Match Win Payout: ${matchId}`
    );
  }
}
