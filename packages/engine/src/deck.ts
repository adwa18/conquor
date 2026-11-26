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

/**
 * Pure TypeScript synchronous SHA-256 implementation.
 * Zero external dependencies; runs universally in Node, Browser, Edge.
 */
export function sha256Sync(ascii: string): string {
  function rightRotate(value: number, amount: number): number {
    return (value >>> amount) | (value << (32 - amount));
  }
  const maxWord = Math.pow(2, 32);
  let i = 0,
    j = 0;
  let result = "";
  const words: number[] = [];
  const asciiBitLength = ascii.length * 8;
  const hash: number[] = [];
  const k: number[] = [];
  let primeCounter = 0;

  const isComposite: Record<number, boolean> = {};
  for (let candidate = 2; primeCounter < 64; candidate++) {
    if (!isComposite[candidate]) {
      for (i = 0; i < 313; i += candidate) {
        isComposite[i] = true;
      }
      hash[primeCounter] = (Math.pow(candidate, 0.5) * maxWord) | 0;
      k[primeCounter++] = (Math.pow(candidate, 1 / 3) * maxWord) | 0;
    }
  }

  ascii += "\x80";
  while ((ascii.length % 64) - 56) ascii += "\x00";
  for (i = 0; i < ascii.length; i++) {
    j = ascii.charCodeAt(i);
    words[i >> 2] = (words[i >> 2] || 0) | (j << ((3 - (i % 4)) * 8));
  }
  words[words.length] = (asciiBitLength / maxWord) | 0;
  words[words.length] = asciiBitLength | 0;

  for (j = 0; j < words.length; ) {
    const w = words.slice(j, (j += 16));
    const oldHash = [...hash];
    for (i = 0; i < 64; i++) {
      const w15 = w[i - 15] || 0,
        w2 = w[i - 2] || 0;
      const s0 = rightRotate(w15, 7) ^ rightRotate(w15, 18) ^ (w15 >>> 3);
      const s1 = rightRotate(w2, 17) ^ rightRotate(w2, 19) ^ (w2 >>> 10);
      w[i] =
        i < 16 ? (w[i] || 0) : ((w[i - 16] || 0) + s0 + (w[i - 7] || 0) + s1) | 0;

      const h0 = hash[0]!,
        h1 = hash[1]!,
        h2 = hash[2]!,
        h3 = hash[3]!;
      const h4 = hash[4]!,
        h5 = hash[5]!,
        h6 = hash[6]!,
        h7 = hash[7]!;

      const S1 = rightRotate(h4, 6) ^ rightRotate(h4, 11) ^ rightRotate(h4, 25);
      const ch = (h4 & h5) ^ (~h4 & h6);
      const temp1 = (h7 + S1 + ch + (k[i] || 0) + (w[i] || 0)) | 0;
      const S0 = rightRotate(h0, 2) ^ rightRotate(h0, 13) ^ rightRotate(h0, 22);
      const maj = (h0 & h1) ^ (h0 & h2) ^ (h1 & h2);
      const temp2 = (S0 + maj) | 0;

      hash[7] = hash[6]!;
      hash[6] = hash[5]!;
      hash[5] = hash[4]!;
      hash[4] = (h3 + temp1) | 0;
      hash[3] = hash[2]!;
      hash[2] = hash[1]!;
      hash[1] = hash[0]!;
      hash[0] = (temp1 + temp2) | 0;
    }
    for (i = 0; i < 8; i++) {
      hash[i] = ((hash[i] || 0) + (oldHash[i] || 0)) | 0;
    }
  }

  for (i = 0; i < 8; i++) {
    for (j = 3; j + 1; j--) {
      const b = ((hash[i] || 0) >> (j * 8)) & 255;
      result += (b < 16 ? "0" : "") + b.toString(16);
    }
  }
  return result;
}

/**
 * Generates provably fair commit-reveal seeds for deck shuffle (SHA-256).
 */
export function generateProvableShuffleSeeds(clientSeed = ""): {
  serverSeed: string;
  serverSeedHash: string;
  deckSeed: string;
  shuffleProof: string;
} {
  const randomWords = new Uint32Array(8);
  globalThis.crypto.getRandomValues(randomWords);
  let serverSeed = "";
  for (let i = 0; i < randomWords.length; i++) {
    serverSeed += randomWords[i]!.toString(16).padStart(8, "0");
  }
  const serverSeedHash = sha256Sync(serverSeed);
  const deckSeed = sha256Sync(`${serverSeed}:${clientSeed || "conquor"}`);
  const shuffleProof = `SHA256(${serverSeed}:${clientSeed || "conquor"})=${deckSeed}`;
  return { serverSeed, serverSeedHash, deckSeed, shuffleProof };
}
