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
  houseCommissionRate = 0.1,
  playerCount?: number,
  stake?: number
): SettlementResult {
  const validMultiplier = Math.min(2, Math.max(1, multiplier));

  // Option 1A (Self-Funded 2x Pot):
  // On a 1x win, pot = stake * N.
  // On a 2x win, losers lose 2x stake and winner's 1x stake is in play -> effectivePot = (2N - 1) * stake.
  const effectivePot =
    validMultiplier === 2 && playerCount && stake
      ? (2 * playerCount - 1) * stake
      : pot;

  const houseCut = Math.round(effectivePot * houseCommissionRate * 100) / 100;
  const netPayout = Math.round((effectivePot - houseCut) * 100) / 100;

  return {
    potAmount: effectivePot,
    houseCut,
    netPayout,
    multiplier: validMultiplier,
    reserveContribution: 0, // 100% self-funded by losers' advance reserve deposits
  };
}
