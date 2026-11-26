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

  it("accepts melds totaling 41 or more points (Ace = 1 in sets)", () => {
    // 3 Kings (39) + 3 Aces (3) = 42 points
    const meld1 = [c("KH", "1"), c("KD", "2"), c("KS", "3")];
    const meld2 = [c("AH", "4"), c("AD", "5"), c("AS", "6")];
    const res = validateOpening([meld1, meld2], null);
    expect(res.valid).toBe(true);
    expect(res.totalPoints).toBe(39 + 3);
  });

  it("scores Ace as 1 in A-A-A set and A-2-3 low run, and 14 in J-Q-K-A high run", () => {
    // A-A-A set = 1+1+1 = 3 pts (insufficient to open)
    const setRes = validateOpening([[c("AH", "1"), c("AD", "2"), c("AS", "3")]], null);
    expect(setRes.valid).toBe(false);
    expect(setRes.totalPoints).toBe(3);

    // A-2-3 low run = 1+2+3 = 6 pts (insufficient to open)
    const lowRunRes = validateOpening([[c("AS", "1"), c("2S", "2"), c("3S", "3")]], null);
    expect(lowRunRes.valid).toBe(false);
    expect(lowRunRes.totalPoints).toBe(6);

    // J-Q-K-A high run = 11+12+13+14 = 50 pts (valid opening)
    const highRunRes = validateOpening([[c("JS", "1"), c("QS", "2"), c("KS", "3"), c("AS", "4")]], null);
    expect(highRunRes.valid).toBe(true);
    expect(highRunRes.totalPoints).toBe(50);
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
