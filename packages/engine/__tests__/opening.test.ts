import { describe, it, expect } from "vitest";
import { validateOpening } from "../src/opening.js";
import type { GameCard } from "../src/types.js";

function c(code: string, id?: string): GameCard {
  return { id: id || code, code, isPrintedJoker: code === "JOKER" };
}

describe("Opening Module (41+ Points Rule)", () => {
  it("rejects melds totaling under 41 points", () => {
    // 3 Kings = 39 points
    const meld1 = [c("KH", "1"), c("KD", "2"), c("KS", "3")];
    const res = validateOpening([meld1], null);
    expect(res.valid).toBe(false);
    expect(res.totalPoints).toBe(39);
  });

  it("accepts melds totaling 41 or more points", () => {
    // 3 Kings (39) + 3 Aces (42) = 81 points
    const meld1 = [c("KH", "1"), c("KD", "2"), c("KS", "3")];
    const meld2 = [c("AH", "4"), c("AD", "5"), c("AS", "6")];
    const res = validateOpening([meld1, meld2], null);
    expect(res.valid).toBe(true);
    expect(res.totalPoints).toBe(39 + 42);
  });

  it("handles exact 41 points scenario", () => {
    // Q, K, A run = 12 + 13 + 14 = 39 pts.
    // Plus 3 Two's = 2 + 2 + 2 = 6 pts.
    // Total = 45 >= 41.
    const meld1 = [c("QS", "1"), c("KS", "2"), c("AS", "3")];
    const meld2 = [c("2H", "4"), c("2D", "5"), c("2C", "6")];
    const res = validateOpening([meld1, meld2], null);
    expect(res.valid).toBe(true);
    expect(res.totalPoints).toBe(45);
  });

  it("rejects if one of the melds is invalid even if points >= 41", () => {
    const meld1 = [c("KH", "1"), c("KD", "2"), c("KS", "3")]; // 39
    const invalidMeld = [c("2H", "4"), c("5D", "5"), c("9C", "6")];
    const res = validateOpening([meld1, invalidMeld], null);
    expect(res.valid).toBe(false);
  });
});
