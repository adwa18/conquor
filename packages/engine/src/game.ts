import {
  MatchState,
  PlayerStatus,
  TurnPhase,
  CalledJokerRule,
  type StakeAmount,
  type CardCode,
} from "@conquor/shared";
import type { GameCard, GameState, PlayerState } from "./types.js";
import { createDeck, shuffleDeck, generateProvableShuffleSeeds } from "./deck.js";
import { resolveCalledJoker } from "./joker.js";
import { calculatePot } from "./settlement.js";

export interface InitGameParams {
  matchId: string;
  roomId: string;
  players: Array<{ userId: string; username?: string | null }>;
  stake: StakeAmount;
  previousWinnerUserId?: string | null;
  calledJokerRule?: CalledJokerRule | null;
  seed?: string;
}

export function initGame(params: {
  matchId: string;
  roomId: string;
  players: Array<{ userId: string; username?: string | null }>;
  stake: StakeAmount;
  previousWinnerUserId?: string | null;
  calledJokerRule?: CalledJokerRule | null;
  seed?: string;
}): GameState {
  const playerCount = params.players.length;
  if (playerCount < 2 || playerCount > 4) {
    throw new Error("Conquor requires 2 to 4 players");
  }

  const provable = generateProvableShuffleSeeds(params.seed);
  const deckSeed = params.seed || provable.deckSeed;
  const rawDeck = createDeck(playerCount);
  const deck = shuffleDeck(rawDeck, deckSeed);

  // Determine starting player: previous winner or seat 0
  let firstPlayerIdx = 0;
  if (params.previousWinnerUserId) {
    const idx = params.players.findIndex((p) => p.userId === params.previousWinnerUserId);
    if (idx !== -1) firstPlayerIdx = idx;
  }

  // Deal cards: previous winner gets 14 cards and discards first, others get 13 cards (Rule 5)
  const playersState: PlayerState[] = params.players.map((p, idx) => {
    const isFirst = idx === firstPlayerIdx;
    const count = isFirst ? 14 : 13;
    const hand = deck.splice(0, count);

    return {
      userId: p.userId,
      seat: idx,
      username: p.username || null,
      hand,
      isOpen: false,
      isDobe: false,
      status: PlayerStatus.ACTIVE,
      hasOpenedThisTurn: false,
      hasDrawnThisTurn: isFirst,
      hasDiscardedThisTurn: false,
      unopenedDrawnDiscardCard: null,
      consecutiveTimeouts: 0,
    };
  });

  // Reveal bottom card and place face-up at bottom of deck (Rule 11)
  // If printed joker, place in middle of deck and redraw bottom card
  let bottomCard = deck.pop() || null;
  while (bottomCard && bottomCard.isPrintedJoker && deck.length > 0) {
    deck.unshift(bottomCard);
    bottomCard = deck.pop() || null;
  }
  const calledRule = params.calledJokerRule || CalledJokerRule.SAME;
  const calledJokerCode: CardCode | null = bottomCard
    ? resolveCalledJoker(bottomCard, calledRule)
    : null;

  const pot = calculatePot(params.stake, playerCount);
  const houseCommission = Math.round(pot * 0.1 * 100) / 100;

  const firstPlayer = playersState[firstPlayerIdx]!;

  return {
    matchId: params.matchId,
    roomId: params.roomId,
    status: MatchState.IN_PROGRESS,
    playerCount,
    stake: params.stake,
    pot,
    houseCommission,
    multiplier: 1,

    drawPile: deck,
    discardPile: [],
    bottomCard,
    calledJokerCode,
    calledJokerRule: calledRule,

    players: playersState,
    melds: [],

    currentTurnUserId: firstPlayer.userId,
    // First player has 14 cards, so they can directly act/discard
    turnPhase: TurnPhase.ACTION,
    turnNumber: 1,

    previousWinnerUserId: params.previousWinnerUserId || null,
    drawnCardThisTurn: null,
    drawnSourceThisTurn: null,

    winnerId: null,
    winType: null,

    deckSeed,
    serverSeed: provable.serverSeed,
    serverSeedHash: provable.serverSeedHash,
    shuffleProof: provable.shuffleProof,
  };
}

/**
 * Advances the turn to the next active player.
 * When `isTimeout` is true, increments `consecutiveTimeouts` for the player who timed out
 * instead of resetting it to 0.
 */
export function advanceTurn(state: GameState, isTimeout = false): GameState {
  const currentIdx = state.players.findIndex((p) => p.userId === state.currentTurnUserId);
  const n = state.players.length;

  let nextIdx = (currentIdx + 1) % n;
  let loops = 0;
  while (state.players[nextIdx]!.status !== PlayerStatus.ACTIVE && loops < n) {
    nextIdx = (nextIdx + 1) % n;
    loops++;
  }

  const nextPlayer = state.players[nextIdx]!;

  // Reset per-turn flags for all players; update consecutiveTimeouts for the player who just finished
  const updatedPlayers = state.players.map((p) => ({
    ...p,
    hasOpenedThisTurn: false,
    hasDrawnThisTurn: false,
    hasDiscardedThisTurn: false,
    unopenedDrawnDiscardCard: null,
    consecutiveTimeouts:
      p.userId === state.currentTurnUserId
        ? isTimeout
          ? p.consecutiveTimeouts + 1
          : 0
        : p.consecutiveTimeouts,
  }));

  return {
    ...state,
    players: updatedPlayers,
    currentTurnUserId: nextPlayer.userId,
    turnPhase: TurnPhase.DRAW,
    turnNumber: state.turnNumber + 1,
    drawnCardThisTurn: null,
    drawnSourceThisTurn: null,
  };
}

/**
 * Handle deck exhaustion (Rule 36):
 * Reshuffle all discard cards except the most recent discard.
 */
export function handleDeckExhaustion(state: GameState): {
  drawPile: GameCard[];
  discardPile: GameCard[];
  reshuffled: boolean;
} {
  if (state.drawPile.length > 0) {
    return {
      drawPile: state.drawPile,
      discardPile: state.discardPile,
      reshuffled: false,
    };
  }

  if (state.discardPile.length <= 1) {
    return {
      drawPile: [],
      discardPile: state.discardPile,
      reshuffled: false,
    };
  }

  const topDiscard = state.discardPile[state.discardPile.length - 1]!;
  const toReshuffle = state.discardPile.slice(0, state.discardPile.length - 1);
  const newDrawPile = shuffleDeck(toReshuffle);

  return {
    drawPile: newDrawPile,
    discardPile: [topDiscard],
    reshuffled: true,
  };
}
