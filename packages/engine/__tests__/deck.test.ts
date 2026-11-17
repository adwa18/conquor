import { describe, it, expect } from "vitest";
import { createDeck, shuffleDeck, getCardRank, getCardSuit, getRankValue, isPrintedJoker } from "../src/deck.js";

describe("Deck Module", () => {
  it("creates 54 cards for 2 players (1 deck + 2 printed jokers)", () => {
    const deck = createDeck(2);
    expect(deck.length).toBe(54);
    const jokers = deck.filter(isPrintedJoker);
    expect(jokers.length).toBe(2);
  });

  it("creates 108 cards for 3 or 4 players (2 decks + 4 printed jokers)", () => {
    const deck3 = createDeck(3);
    expect(deck3.length).toBe(108);
    const jokers3 = deck3.filter(isPrintedJoker);
    expect(jokers3.length).toBe(4);

    const deck4 = createDeck(4);
    expect(deck4.length).toBe(108);
  });

  it("extracts correct rank and suit", () => {
    expect(getCardRank("AS")).toBe("A");
    expect(getCardSuit("AS")).toBe("S");

    expect(getCardRank("10H")).toBe("10");
    expect(getCardSuit("10H")).toBe("H");

    expect(getCardRank("KD")).toBe("K");
    expect(getCardSuit("KD")).toBe("D");

    expect(getCardRank("2C")).toBe("2");
    expect(getCardSuit("2C")).toBe("C");

    expect(getCardRank("JOKER")).toBe("JOKER");
    expect(getCardSuit("JOKER")).toBe(null);
  });

  it("returns correct rank point values", () => {
    expect(getRankValue("AS")).toBe(14);
    expect(getRankValue("KH")).toBe(13);
    expect(getRankValue("QD")).toBe(12);
    expect(getRankValue("JC")).toBe(11);
    expect(getRankValue("10S")).toBe(10);
    expect(getRankValue("2H")).toBe(2);
    expect(getRankValue("JOKER")).toBe(0);
  });

  it("deterministic shuffle with seed produces same order", () => {
    const deck1 = shuffleDeck(createDeck(2), "seed-12345");
    const deck2 = shuffleDeck(createDeck(2), "seed-12345");
    expect(deck1.map((c) => c.code)).toEqual(deck2.map((c) => c.code));
  });
});
