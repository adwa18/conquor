import type { TransactionType, TransactionStatus, StakeAmount, WinType } from "@conquor/shared";

export interface NewWalletTransaction {
  userId: string;
  type: TransactionType;
  amount: number;
  reference?: string | null;
  status?: TransactionStatus;
}

export interface RecordedTransaction {
  id: string;
  userId: string;
  type: TransactionType;
  amount: number;
  balanceBefore: number;
  balanceAfter: number;
  reference: string | null;
  status: TransactionStatus;
  createdAt: Date;
}

export interface AtomicTransactionItem {
  userId: string;
  delta: number; // positive for credit, negative for debit
  type: TransactionType;
  reference?: string | null;
}

export interface WalletLedgerStore {
  getBalance(userId: string): Promise<number>;
  executeAtomicTransaction(
    userId: string,
    delta: number, // positive for credit, negative for debit
    type: TransactionType,
    reference?: string | null
  ): Promise<RecordedTransaction>;
  /**
   * Executes multiple ledger mutations inside one all-or-nothing atomic transaction.
   * Identical (userId, type, reference) rows that are already COMPLETED are idempotent no-ops.
   */
  executeAtomicBatch?(items: AtomicTransactionItem[]): Promise<RecordedTransaction[]>;
}

export interface MatchSettlementInput {
  matchId: string;
  stake: StakeAmount;
  playerCount: number;
  winnerUserId: string;
  winType: WinType;
  multiplier: number;
  participantUserIds: string[];
}

export interface MatchSettlementSummary {
  matchId: string;
  potAmount: number;
  houseCut: number;
  payoutAmount: number;
  multiplier: number;
  reserveContribution: number;
  winnerUserId: string;
  refundedUserIds: string[];
}
