import { calculatePot, calculateSettlement } from "@conquor/engine";
import type { WalletService } from "./wallet-service.js";
import type { MatchSettlementInput, MatchSettlementSummary } from "./types.js";

export class SettlementService {
  constructor(private readonly walletService: WalletService) {}

  async settleMatch(input: MatchSettlementInput): Promise<MatchSettlementSummary> {
    const pot = calculatePot(input.stake, input.playerCount);
    const settlement = calculateSettlement(
      pot,
      input.multiplier,
      0.1,
      input.playerCount,
      input.stake
    );

    // Credit payout to winner
    await this.walletService.creditPayout(
      input.winnerUserId,
      settlement.netPayout,
      input.matchId
    );

    return {
      matchId: input.matchId,
      potAmount: settlement.potAmount,
      houseCut: settlement.houseCut,
      payoutAmount: settlement.netPayout,
      multiplier: settlement.multiplier,
      reserveContribution: settlement.reserveContribution,
      winnerUserId: input.winnerUserId,
    };
  }
}
