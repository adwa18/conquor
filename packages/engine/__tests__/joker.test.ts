import { describe, it, expect } from "vitest";
import { CalledJokerRule } from "@conquor/shared";
import { resolveCalledJoker, isWild, isCalledJoker } from "../src/joker.js";
import type { GameCard } from "../src/types.js";

describe("Called Joker Module", () => {
  const bottom5H: GameCard = { id: "d1_5H", code: "5H", isPrintedJoker: false };
  const bottomAS: GameCard = { id: "d1_AS", code: "AS", isPrintedJoker: false };
  const bottom2C: GameCard = { id: "d1_2C", code: "2C", isPrintedJoker: false };
  const bottomKD: GameCard = { id: "d1_KD", code: "KD", isPrintedJoker: false };

  it("SAME: retains rank and suit", () => {
    expect(resolveCalledJoker(bottom5H, CalledJokerRule.SAME)).toBe("5H");
  });

  it("ONE_UP: increases rank by 1 in same suit", () => {
    expect(resolveCalledJoker(bottom5H, CalledJokerRule.ONE_UP)).toBe("6H");
    expect(resolveCalledJoker(bottomKD, CalledJokerRule.ONE_UP)).toBe("AD");
    // Ace wraps to 2
    expect(resolveCalledJoker(bottomAS, CalledJokerRule.ONE_UP)).toBe("2S");
  });

  it("TWO_UP: increases rank by 2 in same suit", () => {
    expect(resolveCalledJoker(bottom5H, CalledJokerRule.TWO_UP)).toBe("7H");
    expect(resolveCalledJoker(bottomKD, CalledJokerRule.TWO_UP)).toBe("2D");
  });

  it("ONE_DOWN: decreases rank by 1 in same suit", () => {
    expect(resolveCalledJoker(bottom5H, CalledJokerRule.ONE_DOWN)).toBe("4H");
    // 2 wraps to A
    expect(resolveCalledJoker(bottom2C, CalledJokerRule.ONE_DOWN)).toBe("AC");
  });

  it("TWO_DOWN: decreases rank by 2 in same suit", () => {
    expect(resolveCalledJoker(bottom5H, CalledJokerRule.TWO_DOWN)).toBe("3H");
    expect(resolveCalledJoker(bottom2C, CalledJokerRule.TWO_DOWN)).toBe("KC");
  });

  it("OPPOSITE rules swap H <-> D and S <-> C", () => {
    // 5H + SAME_OPPOSITE -> 5D
    expect(resolveCalledJoker(bottom5H, CalledJokerRule.SAME_OPPOSITE)).toBe("5D");
    // 5H + ONE_UP_OPPOSITE -> 6D
    expect(resolveCalledJoker(bottom5H, CalledJokerRule.ONE_UP_OPPOSITE)).toBe("6D");
    // AS + ONE_UP_OPPOSITE -> 2C
    expect(resolveCalledJoker(bottomAS, CalledJokerRule.ONE_UP_OPPOSITE)).toBe("2C");
    // 2C + ONE_DOWN_OPPOSITE -> AS
    expect(resolveCalledJoker(bottom2C, CalledJokerRule.ONE_DOWN_OPPOSITE)).toBe("AS");
  });

  it("isWild identifies both printed jokers and called jokers", () => {
    const printedJoker: GameCard = { id: "j1", code: "JOKER", isPrintedJoker: true };
    const calledJoker: GameCard = { id: "c1", code: "6D", isPrintedJoker: false };
    const normalCard: GameCard = { id: "n1", code: "7D", isPrintedJoker: false };

    expect(isWild(printedJoker, "6D")).toBe(true);
    expect(isWild(calledJoker, "6D")).toBe(true);
    expect(isWild(normalCard, "6D")).toBe(false);

    expect(isCalledJoker(calledJoker, "6D")).toBe(true);
    expect(isCalledJoker(printedJoker, "6D")).toBe(false);
  });
});
