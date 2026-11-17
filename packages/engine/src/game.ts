import {
  MatchState,
  PlayerStatus,
  TurnPhase,
  CalledJokerRule,
  type StakeAmount,
  type CardCode,
} from "@conquor/shared";
import type { GameCard, GameState, PlayerState } from "./types.js";
import { createDeck, shuffleDeck } from "./deck.js";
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

  const rawDeck = createDeck(playerCount);
  const deck = shuffleDeck(rawDeck, params.seed);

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
    };
  });

  // Reveal bottom card and place face-up at bottom of deck (Rule 11)
  const bottomCard = deck.pop() || null;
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
  };
}

/**
 * Advances the turn to the next active player.
 */
export function advanceTurn(state: GameState): GameState {
  const currentIdx = state.players.findIndex((p) => p.userId === state.currentTurnUserId);
  const n = state.players.length;

  let nextIdx = (currentIdx + 1) % n;
  let loops = 0;
  while (state.players[nextIdx]!.status !== PlayerStatus.ACTIVE && loops < n) {
    nextIdx = (nextIdx + 1) % n;
    loops++;
  }

  const nextPlayer = state.players[nextIdx]!;

  // Reset per-turn flags for players
  const updatedPlayers = state.players.map((p) => ({
    ...p,
    hasOpenedThisTurn: false,
    hasDrawnThisTurn: false,
    hasDiscardedThisTurn: false,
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
