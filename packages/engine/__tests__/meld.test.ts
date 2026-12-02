import { describe, it, expect } from "vitest";
import { MeldType } from "@conquor/shared";
import { validateMeld, validateSet, validateRun, getMeldPoints, canExtendMeld } from "../src/meld.js";
import type { GameCard, GameMeld } from "../src/types.js";

function c(code: string, id?: string): GameCard {
  return { id: id || code, code, isPrintedJoker: code === "JOKER" };
}

describe("Meld Module", () => {
  describe("Sets (Thrice / Quatrice)", () => {
    it("validates natural 3-card and 4-card sets", () => {
      const set3 = [c("7H", "1"), c("7D", "2"), c("7S", "3")];
      const res3 = validateSet(set3, null);
      expect(res3.valid).toBe(true);
      expect(res3.type).toBe(MeldType.THRICE);

      const set4 = [c("KH", "1"), c("KD", "2"), c("KS", "3"), c("KC", "4")];
      const res4 = validateSet(set4, null);
      expect(res4.valid).toBe(true);
      expect(res4.type).toBe(MeldType.QUATRICE);
    });

    it("validates set with wild cards", () => {
      const setWithJoker = [c("9H", "1"), c("9D", "2"), c("JOKER", "3")];
      const res = validateSet(setWithJoker, null);
      expect(res.valid).toBe(true);
      expect(res.jokerMappings?.length).toBe(1);
    });

    it("rejects set with mismatched ranks", () => {
      const setMismatched = [c("9H", "1"), c("8D", "2"), c("9S", "3")];
      expect(validateSet(setMismatched, null).valid).toBe(false);
    });
  });

  describe("Runs (Sequences)", () => {
    it("validates simple consecutive sequence", () => {
      const run = [c("4S", "1"), c("5S", "2"), c("6S", "3")];
      const res = validateRun(run, null);
      expect(res.valid).toBe(true);
      expect(res.type).toBe(MeldType.SEQUENCE);
    });

    it("Rule 7: Ace low (A-2-3) is valid", () => {
      const aceLow = [c("AS", "1"), c("2S", "2"), c("3S", "3")];
      const res = validateRun(aceLow, null);
      expect(res.valid).toBe(true);
      expect(res.type).toBe(MeldType.SEQUENCE);
    });

    it("Rule 7: Ace high (Q-K-A) is valid", () => {
      const aceHigh = [c("QH", "1"), c("KH", "2"), c("AH", "3")];
      const res = validateRun(aceHigh, null);
      expect(res.valid).toBe(true);
      expect(res.type).toBe(MeldType.SEQUENCE);
    });

    it("Rule 7: K-A-2 is strictly INVALID", () => {
      const bridge = [c("KS", "1"), c("AS", "2"), c("2S", "3")];
      const res = validateRun(bridge, null);
      expect(res.valid).toBe(false);
    });

    it("validates run with joker in gap", () => {
      const runWithJoker = [c("5D", "1"), c("JOKER", "2"), c("7D", "3")];
      const res = validateRun(runWithJoker, null);
      expect(res.valid).toBe(true);
      expect(res.jokerMappings?.[0]?.representsCode).toBe("6D");
    });
  });

  describe("Meld Points (Opening calculation)", () => {
    it("scores Ace=14 in high sequences (Q-K-A, J-Q-K-A) and Ace=1 in low runs (A-2-3) and sets (A-A-A)", () => {
      const setKings = [c("KH"), c("KD"), c("KS")]; // 13 * 3 = 39
      expect(getMeldPoints(setKings, null)).toBe(39);

      const highAce3 = [c("AH"), c("KH"), c("QH")]; // 14 + 13 + 12 = 39
      expect(getMeldPoints(highAce3, null)).toBe(39);

      const highAce4 = [c("JH"), c("QH"), c("KH"), c("AH")]; // 11 + 12 + 13 + 14 = 50
      expect(getMeldPoints(highAce4, null)).toBe(50);

      const highAceJoker = [c("AH"), c("JOKER"), c("QH")]; // 14 + 0 + 12 = 26
      expect(getMeldPoints(highAceJoker, null)).toBe(26);

      const lowAceRun = [c("AS"), c("2S"), c("3S")]; // 1 + 2 + 3 = 6
      expect(getMeldPoints(lowAceRun, null)).toBe(6);

      const lowAceSet3 = [c("AS"), c("AH"), c("AD")]; // 1 + 1 + 1 = 3
      expect(getMeldPoints(lowAceSet3, null)).toBe(3);

      const lowAceSet4 = [c("AS"), c("AH"), c("AD"), c("AC")]; // 1 * 4 = 4
      expect(getMeldPoints(lowAceSet4, null)).toBe(4);
    });
  });

  describe("canExtendMeld", () => {
    it("returns true when extending a run", () => {
      const meld: GameMeld = {
        id: "m1",
        cards: [c("4S"), c("5S"), c("6S")],
        type: MeldType.SEQUENCE,
        ownerUserId: "u1",
        jokerMappings: [],
      };
      expect(canExtendMeld(meld, [c("7S")], null)).toBe(true);
      expect(canExtendMeld(meld, [c("3S")], null)).toBe(true);
      expect(canExtendMeld(meld, [c("8S")], null)).toBe(false);
    });
  });
});
