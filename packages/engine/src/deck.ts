import type { CardCode } from "@conquor/shared";
import type { GameCard } from "./types.js";

export const SUITS = ["S", "H", "D", "C"] as const;
export const RANKS = ["2", "3", "4", "5", "6", "7", "8", "9", "10", "J", "Q", "K", "A"] as const;

export function isPrintedJoker(card: GameCard): boolean {
  return card.isPrintedJoker || card.code === "JOKER";
}

export function getCardSuit(code: CardCode): string | null {
  if (code === "JOKER") return null;
  const suitChar = code.slice(-1);
  return SUITS.includes(suitChar as any) ? suitChar : null;
}

export function getCardRank(code: CardCode): string {
  if (code === "JOKER") return "JOKER";
  return code.slice(0, -1);
}

export function getRankValue(code: CardCode): number {
  const rank = getCardRank(code);
  switch (rank) {
    case "A":
      return 14;
    case "K":
      return 13;
    case "Q":
      return 12;
    case "J":
      return 11;
    case "10":
      return 10;
    case "9":
      return 9;
    case "8":
      return 8;
    case "7":
      return 7;
    case "6":
      return 6;
    case "5":
      return 5;
    case "4":
      return 4;
    case "3":
      return 3;
    case "2":
      return 2;
    default:
      return 0; // JOKER has 0 points
  }
}

export function createDeck(playerCount: number): GameCard[] {
  const numDecks = playerCount <= 2 ? 1 : 2;
  const cards: GameCard[] = [];

  for (let d = 1; d <= numDecks; d++) {
    // 52 standard cards
    for (const suit of SUITS) {
      for (const rank of RANKS) {
        const code = `${rank}${suit}`;
        cards.push({
          id: `d${d}_${code}`,
          code,
          isPrintedJoker: false,
        });
      }
    }
    // 2 printed jokers per 52-card deck
    cards.push({
      id: `d${d}_JOKER1`,
      code: "JOKER",
      isPrintedJoker: true,
    });
    cards.push({
      id: `d${d}_JOKER2`,
      code: "JOKER",
      isPrintedJoker: true,
    });
  }

  return cards;
}

// Simple seeded random number generator (LCG)
function createRng(seedStr?: string): () => number {
  if (!seedStr) {
    return Math.random;
  }
  let seed = 0;
  for (let i = 0; i < seedStr.length; i++) {
    seed = (seed * 31 + seedStr.charCodeAt(i)) >>> 0;
  }
  return () => {
    seed = (seed * 1664525 + 1013904223) >>> 0;
    return seed / 4294967296;
  };
}

export function shuffleDeck(cards: GameCard[], seed?: string): GameCard[] {
  const deck = [...cards];
  const rng = createRng(seed);

  for (let i = deck.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    const temp = deck[i]!;
    deck[i] = deck[j]!;
    deck[j] = temp;
  }

  return deck;
}
