import { WinType, type CardCode } from "@conquor/shared";
import type { GameCard, GameMeld, GameState } from "./types.js";
import { getCardRank } from "./deck.js";
import { isCalledJoker, isWild } from "./joker.js";
import { validateMeld, canExtendMeld } from "./meld.js";

/**
 * Checks if a given 10-card list can form 5 valid pairs (same rank or with wildcards).
 */
export function canFormPairs(cards: GameCard[], calledJokerCode: CardCode | null): boolean {
  if (cards.length % 2 !== 0) return false;
  if (cards.length === 0) return true;

  const naturals = cards.filter((c) => !isWild(c, calledJokerCode));
  const wilds = cards.filter((c) => isWild(c, calledJokerCode));

  // Count natural ranks
  const rankCounts: Record<string, number> = {};
  for (const c of naturals) {
    const r = getCardRank(c.code);
    rankCounts[r] = (rankCounts[r] || 0) + 1;
  }

  let singletons = 0;
  for (const r of Object.keys(rankCounts)) {
    const count = rankCounts[r]!;
    if (count % 2 !== 0) {
      singletons += 1;
    }
  }

  // Each singleton natural needs 1 wild to form a pair
  if (wilds.length < singletons) return false;

  // The remaining wilds (wilds.length - singletons) must be paired up together (even number)
  const remainingWilds = wilds.length - singletons;
  return remainingWilds % 2 === 0;
}

/**
 * Validates if 13 cards form a legal Dobe hand (5 pairs + 1 thrice).
 */
export function validateDobe13Cards(
  cards: GameCard[],
  calledJokerCode: CardCode | null
): boolean {
  if (cards.length !== 13) return false;

  // To find if 13 cards can form 1 thrice + 5 pairs:
  // Iterate through all 3-card combinations as potential thrice
  const n = cards.length;
  for (let i = 0; i < n; i++) {
    for (let j = i + 1; j < n; j++) {
      for (let k = j + 1; k < n; k++) {
        const candidateThrice = [cards[i]!, cards[j]!, cards[k]!];
        if (validateMeld(candidateThrice, calledJokerCode).valid) {
          // Check remaining 10 cards
          const remaining: GameCard[] = [];
          for (let idx = 0; idx < n; idx++) {
            if (idx !== i && idx !== j && idx !== k) {
              remaining.push(cards[idx]!);
            }
          }
          if (canFormPairs(remaining, calledJokerCode)) {
            return true;
          }
        }
      }
    }
  }

  return false;
}

/**
 * Validates Dobe when player has 14 cards (13 in hand + 1 final discard candidate).
 */
export function validateDobeHand(
  hand14: GameCard[],
  finalDiscard: GameCard,
  calledJokerCode: CardCode | null
): boolean {
  // Find finalDiscard in hand14 and remove it
  const idx = hand14.findIndex((c) => c.id === finalDiscard.id);
  if (idx === -1) return false;

  const remaining13 = [...hand14.slice(0, idx), ...hand14.slice(idx + 1)];
  return validateDobe13Cards(remaining13, calledJokerCode);
}

/**
 * Validates whether all cards in the player's hand have been legally melded,
 * leaving exactly 1 card for the final discard.
 */
export function validateWinningHand(
  playerHand: GameCard[],
  finalDiscard: GameCard,
  newMeldsToLay: GameCard[][],
  calledJokerCode: CardCode | null,
  tableMelds: GameMeld[] = [],
  tableMeldExtensions: Array<{ meldId: string; cards: GameCard[] }> = []
): { valid: boolean; error?: string } {
  // Total cards held must include the final discard
  const discardIdx = playerHand.findIndex((c) => c.id === finalDiscard.id);
  if (discardIdx === -1) {
    return { valid: false, error: "Final discard card is not in player's hand" };
  }

  const handWithoutDiscard = [
    ...playerHand.slice(0, discardIdx),
    ...playerHand.slice(discardIdx + 1),
  ];

  const usedCardIds = new Set<string>();

  // 1. All new standalone melds must be valid
  for (let i = 0; i < newMeldsToLay.length; i++) {
    const meldCards = newMeldsToLay[i]!;
    const validation = validateMeld(meldCards, calledJokerCode);
    if (!validation.valid) {
      return { valid: false, error: `Proposed meld #${i + 1} is invalid: ${validation.error}` };
    }
    for (const c of meldCards) {
      if (usedCardIds.has(c.id)) {
        return { valid: false, error: `Card ${c.code} is used in multiple melds` };
      }
      usedCardIds.add(c.id);
    }
  }

  // 2. All table meld extensions must be valid (open player 1-2 card endgame)
  for (const ext of tableMeldExtensions) {
    const targetMeld = tableMelds.find((m) => m.id === ext.meldId);
    if (!targetMeld) {
      return { valid: false, error: `Target table meld ${ext.meldId} not found` };
    }
    if (!canExtendMeld(targetMeld, ext.cards, calledJokerCode)) {
      return { valid: false, error: `Cards do not legally extend table meld ${ext.meldId}` };
    }
    for (const c of ext.cards) {
      if (usedCardIds.has(c.id)) {
        return { valid: false, error: `Card ${c.code} is used in multiple melds or extensions` };
      }
      usedCardIds.add(c.id);
    }
  }

  // All cards in handWithoutDiscard must be accounted for in either new melds or table extensions
  if (usedCardIds.size !== handWithoutDiscard.length) {
    return {
      valid: false,
      error: `Hand has ${handWithoutDiscard.length} cards to meld, but proposed melds/extensions use ${usedCardIds.size} cards`,
    };
  }

  for (const c of handWithoutDiscard) {
    if (!usedCardIds.has(c.id)) {
      return {
        valid: false,
        error: `Card ${c.code} was not included in any meld or extension`,
      };
    }
  }

  return { valid: true };
}

/**
 * Determines win type based on final discard, hand type, and room streaks.
 */
export function determineWinType(
  isDobe: boolean,
  finalDiscard: GameCard,
  calledJokerCode: CardCode | null,
  isStreakWin = false
): { winType: WinType; multiplier: number } {
  // Multipliers never stack, max is 2x
  if (isDobe) {
    return { winType: WinType.DOBE, multiplier: 2 };
  }

  if (isCalledJoker(finalDiscard, calledJokerCode)) {
    return { winType: WinType.CALLED_JOKER_FINISH, multiplier: 2 };
  }

  if (isWild(finalDiscard, calledJokerCode)) {
    return { winType: WinType.JOKER_FINISH, multiplier: 2 };
  }

  if (isStreakWin) {
    return { winType: WinType.STREAK_BONUS, multiplier: 2 };
  }

  return { winType: WinType.NORMAL, multiplier: 1 };
}
