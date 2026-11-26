import { MeldType, type CardCode } from "@conquor/shared";
import type { GameCard, GameMeld, JokerMappingInternal } from "./types.js";
import { getCardRank, getCardSuit, getRankValue, RANKS } from "./deck.js";
import { isWild } from "./joker.js";

export interface MeldValidationResult {
  valid: boolean;
  type?: MeldType;
  error?: string;
  jokerMappings?: JokerMappingInternal[];
  aceAsLow?: boolean;
}

// Convert rank to numeric run values:
// 2 -> 2, ..., 10 -> 10, J -> 11, Q -> 12, K -> 13
// Ace can be 1 (low) or 14 (high)
function rankToRunValue(rank: string, aceAsLow = false): number {
  if (rank === "A") return aceAsLow ? 1 : 14;
  return getRankValue(`${rank}S`);
}

function runValueToRank(val: number): string {
  if (val === 1 || val === 14) return "A";
  if (val === 13) return "K";
  if (val === 12) return "Q";
  if (val === 11) return "J";
  return val.toString();
}

/**
 * Validates if the given cards form a legal set (Thrice, Quatrice, or more).
 * Sets have 3 or more cards of the same rank.
 */
export function validateSet(
  cards: GameCard[],
  calledJokerCode: CardCode | null
): { valid: boolean; type?: MeldType; error?: string; jokerMappings?: JokerMappingInternal[] } {
  if (cards.length < 3) {
    return { valid: false, error: "Sets must have at least 3 cards" };
  }

  const naturalCards = cards.filter((c) => !isWild(c, calledJokerCode));
  const wildCards = cards.filter((c) => isWild(c, calledJokerCode));

  // Must have at least one natural card to establish the rank
  if (naturalCards.length === 0) {
    return { valid: false, error: "A set cannot consist entirely of jokers" };
  }

  const targetRank = getCardRank(naturalCards[0]!.code);

  for (const c of naturalCards) {
    if (getCardRank(c.code) !== targetRank) {
      return { valid: false, error: `All cards in a set must have rank ${targetRank}` };
    }
  }

  // Generate joker mappings
  // To avoid duplicate suits represented if possible:
  const suitsUsed = new Set<string>();
  for (const c of naturalCards) {
    const s = getCardSuit(c.code);
    if (s) suitsUsed.add(s);
  }

  const availableSuits = ["S", "H", "D", "C"].filter((s) => !suitsUsed.has(s));
  const jokerMappings: JokerMappingInternal[] = [];
  let suitIdx = 0;

  for (const w of wildCards) {
    const suit = availableSuits[suitIdx] || "S";
    suitIdx++;
    jokerMappings.push({
      jokerId: w.id,
      representsCode: `${targetRank}${suit}`,
    });
  }

  const type = cards.length === 3 ? MeldType.THRICE : MeldType.QUATRICE;
  return { valid: true, type, jokerMappings };
}

/**
 * Validates if the given cards form a legal run (Sequence).
 * 3+ consecutive cards of the same suit.
 * Ace rule: A-2-3 (Ace low) is valid, Q-K-A (Ace high) is valid.
 * K-A-2 is strictly INVALID.
 */
export function validateRun(
  cards: GameCard[],
  calledJokerCode: CardCode | null
): { valid: boolean; type?: MeldType; error?: string; jokerMappings?: JokerMappingInternal[]; aceAsLow?: boolean } {
  if (cards.length < 3) {
    return { valid: false, error: "Runs must have at least 3 cards" };
  }

  const naturalCards = cards.filter((c) => !isWild(c, calledJokerCode));
  const wildCards = cards.filter((c) => isWild(c, calledJokerCode));

  if (naturalCards.length === 0) {
    return { valid: false, error: "A run cannot consist entirely of jokers" };
  }

  // All natural cards must have the same suit
  const targetSuit = getCardSuit(naturalCards[0]!.code);
  if (!targetSuit) {
    return { valid: false, error: "Invalid suit for natural card in run" };
  }

  for (const c of naturalCards) {
    if (getCardSuit(c.code) !== targetSuit) {
      return { valid: false, error: "All natural cards in a run must have the same suit" };
    }
  }

  // Check two possible Ace configurations: Ace as low (1) or Ace as high (14)
  // But K-A-2 is NEVER allowed.
  const naturalRanks = naturalCards.map((c) => getCardRank(c.code));
  const hasAce = naturalRanks.includes("A");

  const runLength = cards.length;

  // Helper to check if a specific start value (e.g. 1 for A-2-3, or 10 for 10-J-Q-K-A) matches
  function tryMatchRun(startVal: number, aceAsLow: boolean): JokerMappingInternal[] | null {
    // If startVal + runLength - 1 > 14 (Ace high), invalid
    if (startVal < 1 || startVal + runLength - 1 > 14) return null;

    // Check Ace bridging: if sequence spans 1 to 14, invalid
    // If startVal is 1 (A-2-3...), max can be up to 13 (A-2-3-4-5-6-7-8-9-10-J-Q-K) - no K-A-2 bridge
    const expectedValues = Array.from({ length: runLength }, (_, i) => startVal + i);

    const naturalValues = naturalCards.map((c) => rankToRunValue(getCardRank(c.code), aceAsLow));
    // Check no duplicate natural values in a single run
    const uniqueNaturals = new Set(naturalValues);
    if (uniqueNaturals.size !== naturalValues.length) return null;

    // All natural values must be present in expectedValues
    for (const v of naturalValues) {
      if (!expectedValues.includes(v)) return null;
    }

    // Determine missing values that jokers must represent
    const missingValues = expectedValues.filter((v) => !uniqueNaturals.has(v));
    if (missingValues.length !== wildCards.length) return null;

    // Build mappings
    const mappings: JokerMappingInternal[] = [];
    for (let i = 0; i < wildCards.length; i++) {
      const w = wildCards[i]!;
      const repVal = missingValues[i]!;
      const repRank = runValueToRank(repVal);
      mappings.push({
        jokerId: w.id,
        representsCode: `${repRank}${targetSuit}`,
      });
    }

    return mappings;
  }

  // Try different starting positions
  // Determine bounds from natural cards
  const candidates: Array<{ start: number; aceAsLow: boolean }> = [];

  if (hasAce) {
    // If natural contains Ace, it could be Ace low (1) or Ace high (14)
    // Check Ace as low:
    const lowVals = naturalCards.map((c) => rankToRunValue(getCardRank(c.code), true));
    const minLow = Math.min(...lowVals);
    const maxLow = Math.max(...lowVals);
    for (let s = Math.max(1, maxLow - runLength + 1); s <= minLow; s++) {
      candidates.push({ start: s, aceAsLow: true });
    }

    // Check Ace as high:
    const highVals = naturalCards.map((c) => rankToRunValue(getCardRank(c.code), false));
    const minHigh = Math.min(...highVals);
    const maxHigh = Math.max(...highVals);
    for (let s = Math.max(1, maxHigh - runLength + 1); s <= minHigh; s++) {
      candidates.push({ start: s, aceAsLow: false });
    }
  } else {
    // No natural Ace
    const vals = naturalCards.map((c) => rankToRunValue(getCardRank(c.code), false));
    const minVal = Math.min(...vals);
    const maxVal = Math.max(...vals);

    // Can start from maxVal - runLength + 1 up to minVal
    for (let s = Math.max(1, maxVal - runLength + 1); s <= minVal; s++) {
      candidates.push({ start: s, aceAsLow: false });
      if (s === 1) {
        candidates.push({ start: 1, aceAsLow: true });
      }
    }
  }

  for (const { start, aceAsLow } of candidates) {
    const mappings = tryMatchRun(start, aceAsLow);
    if (mappings !== null) {
      return {
        valid: true,
        type: MeldType.SEQUENCE,
        jokerMappings: mappings,
        aceAsLow,
      };
    }
  }

  return { valid: false, error: "Cards do not form a valid consecutive sequence" };
}

/**
 * Validates whether given cards form any legal meld (Set or Run).
 */
export function validateMeld(cards: GameCard[], calledJokerCode: CardCode | null): MeldValidationResult {
  if (cards.length < 3) {
    return { valid: false, error: "A meld must contain at least 3 cards" };
  }

  // Try set first
  const setResult = validateSet(cards, calledJokerCode);
  if (setResult.valid) {
    return setResult;
  }

  // Try run
  const runResult = validateRun(cards, calledJokerCode);
  if (runResult.valid) {
    return runResult;
  }

  return {
    valid: false,
    error: "Cards do not form a valid set (thrice/quatrice) or sequence (run)",
  };
}

/**
 * Calculates point value of meld cards for the 41-point opening requirement.
 * Ace = 14 in high sequences (e.g. Q-K-A, J-Q-K-A), and 1 in low sequences (A-2-3) or sets (A-A-A).
 * K=13, Q=12, J=11, number cards = face value.
 * Jokers (printed & called) have 0 points for opening calculations.
 */
export function getMeldPoints(meldCards: GameCard[], calledJokerCode: CardCode | null): number {
  const validation = validateMeld(meldCards, calledJokerCode);
  const isHighAceRun = validation.valid && validation.type === MeldType.SEQUENCE && validation.aceAsLow === false;

  let total = 0;
  for (const card of meldCards) {
    if (isWild(card, calledJokerCode)) {
      continue; // 0 points
    }
    const rank = getCardRank(card.code);
    if (rank === "A") {
      total += isHighAceRun ? 14 : 1;
    } else {
      total += getRankValue(card.code);
    }
  }
  return total;
}

/**
 * Checks if additional cards can legally extend an existing meld.
 */
export function canExtendMeld(
  existingMeld: GameMeld,
  newCards: GameCard[],
  calledJokerCode: CardCode | null
): boolean {
  const combined = [...existingMeld.cards, ...newCards];
  if (existingMeld.type === MeldType.SEQUENCE) {
    return validateRun(combined, calledJokerCode).valid;
  }
  return validateSet(combined, calledJokerCode).valid;
}
