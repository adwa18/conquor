import type { CardCode } from "@conquor/shared";
import type { GameCard } from "./types.js";
import { validateMeld, getMeldPoints } from "./meld.js";

export interface OpeningValidationResult {
  valid: boolean;
  totalPoints: number;
  error?: string;
  meldsReport?: Array<{ valid: boolean; points: number; error?: string }>;
}

export function validateOpening(
  melds: GameCard[][],
  calledJokerCode: CardCode | null
): OpeningValidationResult {
  if (!melds || melds.length === 0) {
    return {
      valid: false,
      totalPoints: 0,
      error: "At least one valid meld is required to open",
    };
  }

  let totalPoints = 0;
  const meldsReport: Array<{ valid: boolean; points: number; error?: string }> = [];

  for (let i = 0; i < melds.length; i++) {
    const meldCards = melds[i]!;
    const validation = validateMeld(meldCards, calledJokerCode);

    if (!validation.valid) {
      meldsReport.push({
        valid: false,
        points: 0,
        error: `Meld #${i + 1} is invalid: ${validation.error}`,
      });
      return {
        valid: false,
        totalPoints: 0,
        error: `Meld #${i + 1} is invalid: ${validation.error}`,
        meldsReport,
      };
    }

    const points = getMeldPoints(meldCards, calledJokerCode);
    totalPoints += points;
    meldsReport.push({ valid: true, points });
  }

  if (totalPoints < 41) {
    return {
      valid: false,
      totalPoints,
      error: `Total meld points (${totalPoints}) is less than the required 41 points to open`,
      meldsReport,
    };
  }

  return {
    valid: true,
    totalPoints,
    meldsReport,
  };
}
