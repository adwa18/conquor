import { CalledJokerRule, type CardCode } from "@conquor/shared";
import type { GameCard } from "./types.js";
import { getCardRank, getCardSuit, isPrintedJoker, RANKS } from "./deck.js";

const OPPOSITE_SUITS: Record<string, string> = {
  H: "D",
  D: "H",
  S: "C",
  C: "S",
};

export function resolveCalledJoker(bottomCard: GameCard, rule: CalledJokerRule): CardCode {
  let rank = getCardRank(bottomCard.code);
  let suit = getCardSuit(bottomCard.code);

  // If bottom card is somehow a printed joker, default to "AS" as baseline
  if (bottomCard.code === "JOKER" || !suit) {
    rank = "A";
    suit = "S";
  }

  let rankIdx = RANKS.indexOf(rank as any);
  if (rankIdx === -1) {
    rankIdx = 12; // "A"
  }

  let offset = 0;
  switch (rule) {
    case CalledJokerRule.SAME:
    case CalledJokerRule.SAME_OPPOSITE:
      offset = 0;
      break;
    case CalledJokerRule.ONE_UP:
    case CalledJokerRule.ONE_UP_OPPOSITE:
      offset = 1;
      break;
    case CalledJokerRule.TWO_UP:
    case CalledJokerRule.TWO_UP_OPPOSITE:
      offset = 2;
      break;
    case CalledJokerRule.ONE_DOWN:
    case CalledJokerRule.ONE_DOWN_OPPOSITE:
      offset = -1;
      break;
    case CalledJokerRule.TWO_DOWN:
    case CalledJokerRule.TWO_DOWN_OPPOSITE:
      offset = -2;
      break;
  }

  const numRanks = RANKS.length; // 13
  const targetRankIdx = (rankIdx + offset + numRanks) % numRanks;
  const targetRank = RANKS[targetRankIdx]!;

  let targetSuit = suit;
  if (rule.includes("OPPOSITE")) {
    targetSuit = OPPOSITE_SUITS[suit] || suit;
  }

  return `${targetRank}${targetSuit}`;
}

export function isWild(card: GameCard, calledJokerCode: CardCode | null): boolean {
  if (isPrintedJoker(card)) return true;
  if (calledJokerCode && card.code === calledJokerCode) return true;
  return false;
}

export function isCalledJoker(card: GameCard, calledJokerCode: CardCode | null): boolean {
  if (isPrintedJoker(card)) return false;
  return !!calledJokerCode && card.code === calledJokerCode;
}
