import { describe, it, expect } from "vitest";
import { WinType } from "@conquor/shared";
import { canFormPairs, validateDobeHand, determineWinType } from "../src/hand.js";
import type { GameCard } from "../src/types.js";

function c(code: string, id?: string): GameCard {
  return { id: id || `${code}_${Math.random()}`, code, isPrintedJoker: code === "JOKER" };
}

describe("Hand & Dobe Module", () => {
  it("canFormPairs validates 5 distinct pairs", () => {
    const pairsCards: GameCard[] = [
      c("2H", "1"), c("2D", "2"),
      c("4S", "3"), c("4C", "4"),
      c("8H", "5"), c("8D", "6"),
      c("10S", "7"), c("10C", "8"),
      c("KH", "9"), c("KD", "10"),
    ];
    expect(canFormPairs(pairsCards, null)).toBe(true);
  });

  it("canFormPairs succeeds with wild cards filling singletons", () => {
    const pairsCards: GameCard[] = [
      c("2H", "1"), c("JOKER", "2"), // Pair 1
      c("4S", "3"), c("4C", "4"),     // Pair 2
      c("8H", "5"), c("8D", "6"),     // Pair 3
      c("10S", "7"), c("10C", "8"),   // Pair 4
      c("KH", "9"), c("KD", "10"),    // Pair 5
    ];
    expect(canFormPairs(pairsCards, null)).toBe(true);
  });

  it("validateDobeHand validates complete 14-card Dobe (5 pairs + 1 thrice + 1 discard)", () => {
    const finalDiscard = c("7S", "final_discard");
    const hand14: GameCard[] = [
      // 5 pairs (10 cards)
      c("2H", "1"), c("2D", "2"),
      c("4S", "3"), c("4C", "4"),
      c("8H", "5"), c("8D", "6"),
      c("10S", "7"), c("10C", "8"),
      c("KH", "9"), c("KD", "10"),
      // 1 thrice (3 cards)
      c("JH", "11"), c("JD", "12"), c("JS", "13"),
      // 1 final discard
      finalDiscard,
    ];

    expect(validateDobeHand(hand14, finalDiscard, null)).toBe(true);
  });

  it("determineWinType awards 2x multiplier for Dobe and Joker Finish", () => {
    const normalDiscard = c("5S", "d1");
    const jokerDiscard = c("JOKER", "d2");
    const calledJokerDiscard = c("6D", "d3");

    expect(determineWinType(true, normalDiscard, "6D").multiplier).toBe(2);
    expect(determineWinType(true, normalDiscard, "6D").winType).toBe(WinType.DOBE);

    expect(determineWinType(false, jokerDiscard, "6D").multiplier).toBe(2);
    expect(determineWinType(false, jokerDiscard, "6D").winType).toBe(WinType.JOKER_FINISH);

    expect(determineWinType(false, calledJokerDiscard, "6D").multiplier).toBe(2);
    expect(determineWinType(false, calledJokerDiscard, "6D").winType).toBe(WinType.CALLED_JOKER_FINISH);

    expect(determineWinType(false, normalDiscard, "6D").multiplier).toBe(1);
    expect(determineWinType(false, normalDiscard, "6D").winType).toBe(WinType.NORMAL);
  });
});
