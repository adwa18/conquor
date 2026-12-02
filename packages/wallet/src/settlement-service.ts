import { calculatePot, calculateSettlement } from "@conquor/engine";
import { TransactionType } from "@conquor/shared";
import type { WalletService } from "./wallet-service.js";
import type { AtomicTransactionItem, MatchSettlementInput, MatchSettlementSummary } from "./types.js";

export class SettlementService {
  constructor(private readonly walletService: WalletService) {}

  /**
   * Builds all atomic ledger entries required to settle a match:
   * - Winner receives netPayout (90% of effective pot)
   * - Winner receives their 1x advance reserve deposit refund
   * - On 1x wins, ALL other participants (including forfeited players) lose only 1x stake
   *   and receive their 1x advance reserve deposit refund.
   * - On 2x wins, losers' advance reserve deposits are consumed to self-fund the 2x payout.
   */
  buildSettlementBatch(input: MatchSettlementInput): {
    settlement: ReturnType<typeof calculateSettlement>;
    items: AtomicTransactionItem[];
    refundedUserIds: string[];
  } {
    const pot = calculatePot(input.stake, input.playerCount);
    const settlement = calculateSettlement(
      pot,
      input.multiplier,
      0.1,
      input.playerCount,
      input.stake
    );

    const items: AtomicTransactionItem[] = [
      {
        userId: input.winnerUserId,
        delta: settlement.netPayout,
        type: TransactionType.PAYOUT,
        reference: `Match Win Payout: ${input.matchId}`,
      },
      {
        userId: input.winnerUserId,
        delta: input.stake,
        type: TransactionType.REFUND,
        reference: `Match Reserve Refund: ${input.matchId}`,
      },
    ];

    const refundedUserIds: string[] = [input.winnerUserId];

    // On a 1x win, every loser (active or forfeited) loses only 1x stake and receives 1x deposit back
    if (settlement.multiplier === 1) {
      const uniqueLosers = new Set(
        input.participantUserIds.filter((uid) => uid !== input.winnerUserId)
      );
      for (const loserId of uniqueLosers) {
        items.push({
          userId: loserId,
          delta: input.stake,
          type: TransactionType.REFUND,
          reference: `Match Reserve Refund: ${input.matchId}`,
        });
        refundedUserIds.push(loserId);
      }
    }

    return { settlement, items, refundedUserIds };
  }

  async settleMatch(input: MatchSettlementInput): Promise<MatchSettlementSummary> {
    const { settlement, items, refundedUserIds } = this.buildSettlementBatch(input);

    // Execute winner payout and all advance deposit refunds in one atomic batch
    await this.walletService.executeBatch(items);

    return {
      matchId: input.matchId,
      potAmount: settlement.potAmount,
      houseCut: settlement.houseCut,
      payoutAmount: settlement.netPayout,
      multiplier: settlement.multiplier,
      reserveContribution: settlement.reserveContribution,
      winnerUserId: input.winnerUserId,
      refundedUserIds,
    };
  }
}
