import type { StakeAmount } from "@conquor/shared";

export interface SettlementResult {
  potAmount: number;
  houseCut: number;
  netPayout: number;
  multiplier: number;
  reserveContribution: number;
}

export function calculatePot(stake: StakeAmount, playerCount: number): number {
  return stake * playerCount;
}

export function calculateSettlement(
  pot: number,
  multiplier: number,
  houseCommissionRate = 0.1
): SettlementResult {
  const houseCut = Math.round(pot * houseCommissionRate * 100) / 100;
  const basePool = Math.round((pot - houseCut) * 100) / 100;

  const validMultiplier = Math.min(2, Math.max(1, multiplier));
  const netPayout = Math.round(basePool * validMultiplier * 100) / 100;

  let reserveContribution = 0;
  if (validMultiplier === 2) {
    // Additional payout beyond the pot is funded by platform reserve
    reserveContribution = Math.round((netPayout - basePool) * 100) / 100;
  }

  return {
    potAmount: pot,
    houseCut,
    netPayout,
    multiplier: validMultiplier,
    reserveContribution,
  };
}
