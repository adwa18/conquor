import {
  MatchState,
  PlayerStatus,
  TurnPhase,
  WinType,
  type CardCode,
} from "@conquor/shared";
import type {
  ActionResult,
  GameCard,
  GameEvent,
  GameMeld,
  GameState,
  PlayerState,
} from "./types.js";
import { isWild } from "./joker.js";
import { validateMeld, canExtendMeld } from "./meld.js";
import { validateOpening } from "./opening.js";
import { determineWinType, validateDobeHand, validateWinningHand } from "./hand.js";
import { advanceTurn, handleDeckExhaustion } from "./game.js";

function getActivePlayer(state: GameState, userId: string): PlayerState | null {
  if (state.currentTurnUserId !== userId) return null;
  const p = state.players.find((pl) => pl.userId === userId);
  if (!p || p.status !== PlayerStatus.ACTIVE) return null;
  return p;
}

/**
 * 1. DRAW FROM DECK
 */
export function drawFromDeck(state: GameState, userId: string): ActionResult {
  const player = getActivePlayer(state, userId);
  if (!player) return { success: false, error: "Not player's turn" };
  if (state.turnPhase !== TurnPhase.DRAW) {
    return { success: false, error: "Cannot draw: current turn phase is not DRAW" };
  }

  // Check deck exhaustion
  const { drawPile, discardPile, reshuffled } = handleDeckExhaustion(state);
  if (drawPile.length === 0) {
    return { success: false, error: "No cards left to draw" };
  }

  const card = drawPile.shift()!;
  const updatedHand = [...player.hand, card];

  const updatedPlayers = state.players.map((p) =>
    p.userId === userId
      ? { ...p, hand: updatedHand, hasDrawnThisTurn: true }
      : p
  );

  const events: GameEvent[] = [
    { type: "CARD_DRAWN", userId, source: "DECK", card: card.code },
  ];
  if (reshuffled) {
    events.push({ type: "DECK_RESHUFFLED" });
  }

  return {
    success: true,
    newState: {
      ...state,
      drawPile,
      discardPile,
      players: updatedPlayers,
      turnPhase: TurnPhase.ACTION,
      drawnCardThisTurn: card,
      drawnSourceThisTurn: "DECK",
    },
    events,
  };
}

/**
 * 2. DRAW FROM DISCARD PILE
 * Rule 15, 16, 17, 29:
 * Any active player may take the top discard card.
 * For CLOSED players the card is tracked in `unopenedDrawnDiscardCard`.
 * If the closed player fails to open (41+ pts) before discarding, the socket
 * layer calls `revertDrawnDiscard()` to push the card back and reset the timer.
 */
export function drawFromDiscard(state: GameState, userId: string): ActionResult {
  const player = getActivePlayer(state, userId);
  if (!player) return { success: false, error: "Not player's turn" };
  if (state.turnPhase !== TurnPhase.DRAW) {
    return { success: false, error: "Cannot draw: current turn phase is not DRAW" };
  }
  if (state.discardPile.length === 0) {
    return { success: false, error: "Discard pile is empty" };
  }

  const discardPile = [...state.discardPile];
  const card = discardPile.pop()!;
  const updatedHand = [...player.hand, card];

  const updatedPlayers = state.players.map((p) =>
    p.userId === userId
      ? {
          ...p,
          hand: updatedHand,
          hasDrawnThisTurn: true,
          // Track the card for closed-player Rule 17 enforcement
          unopenedDrawnDiscardCard: !p.isOpen ? card : null,
        }
      : p
  );

  return {
    success: true,
    newState: {
      ...state,
      discardPile,
      players: updatedPlayers,
      turnPhase: TurnPhase.ACTION,
      drawnCardThisTurn: card,
      drawnSourceThisTurn: "DISCARD",
    },
    events: [{ type: "CARD_DRAWN", userId, source: "DISCARD", card: card.code }],
  };
}

/**
 * 2b. REVERT DRAWN DISCARD (Rule 17 auto-revert)
 * Called by the socket layer when a closed player drew from discard but failed
 * to open (41+ pts) within the timer window.
 * The card returns to the top of the discard pile and the player's turn
 * phase resets to DRAW so they can choose another draw source.
 */
export function revertDrawnDiscard(state: GameState, userId: string): ActionResult {
  const player = state.players.find((p) => p.userId === userId);
  if (!player) return { success: false, error: "Player not found" };
  if (player.isOpen) return { success: false, error: "Player is already open — revert not applicable" };

  const card = player.unopenedDrawnDiscardCard;
  if (!card) return { success: false, error: "No tracked drawn-discard card to revert" };

  // Remove the card from hand
  const newHand = player.hand.filter((c) => c.id !== card.id);
  // Push it back to the top of the discard pile
  const newDiscardPile = [...state.discardPile, card];

  const updatedPlayers = state.players.map((p) =>
    p.userId === userId
      ? { ...p, hand: newHand, hasDrawnThisTurn: false, unopenedDrawnDiscardCard: null }
      : p
  );

  return {
    success: true,
    newState: {
      ...state,
      players: updatedPlayers,
      discardPile: newDiscardPile,
      turnPhase: TurnPhase.DRAW, // Reset so player can pick another draw source
      drawnCardThisTurn: null,
      drawnSourceThisTurn: null,
    },
    events: [],
  };
}

/**
 * 3. DRAW BOTTOM CARD
 * Rule 18, 19, 20:
 * Eligible: Closed players, Dobe players.
 * Not eligible: Open players.
 */
export function drawBottomCard(state: GameState, userId: string): ActionResult {
  const player = getActivePlayer(state, userId);
  if (!player) return { success: false, error: "Not player's turn" };
  if (state.turnPhase !== TurnPhase.DRAW) {
    return { success: false, error: "Cannot draw: current turn phase is not DRAW" };
  }
  if (player.isOpen) {
    return { success: false, error: "Open players are not eligible to claim the bottom card" };
  }
  if (!state.bottomCard) {
    return { success: false, error: "Bottom card has already been claimed" };
  }

  const card = state.bottomCard;
  const updatedHand = [...player.hand, card];

  const updatedPlayers = state.players.map((p) =>
    p.userId === userId
      ? { ...p, hand: updatedHand, hasDrawnThisTurn: true }
      : p
  );

  return {
    success: true,
    newState: {
      ...state,
      bottomCard: null,
      players: updatedPlayers,
      turnPhase: TurnPhase.ACTION,
      drawnCardThisTurn: card,
      drawnSourceThisTurn: "BOTTOM",
    },
    events: [{ type: "CARD_DRAWN", userId, source: "BOTTOM", card: card.code }],
  };
}

/**
 * 4. LAY MELD(S) / OPENING
 * Rule 14: Laying valid melds worth at least 41 points to open.
 */
export function layMelds(
  state: GameState,
  userId: string,
  meldsCardIds: string[][]
): ActionResult {
  const player = getActivePlayer(state, userId);
  if (!player) return { success: false, error: "Not player's turn" };
  if (state.turnPhase !== TurnPhase.ACTION) {
    return { success: false, error: "Must be in ACTION phase to lay melds" };
  }

  // Resolve card objects from player's hand
  const handCardsMap = new Map(player.hand.map((c) => [c.id, c]));
  const meldsCards: GameCard[][] = [];
  const usedIds = new Set<string>();

  for (const group of meldsCardIds) {
    const cards: GameCard[] = [];
    for (const id of group) {
      if (usedIds.has(id)) {
        return { success: false, error: `Card ${id} is used multiple times` };
      }
      const c = handCardsMap.get(id);
      if (!c) {
        return { success: false, error: `Card ${id} is not in player's hand` };
      }
      usedIds.add(id);
      cards.push(c);
    }
    meldsCards.push(cards);
  }

  const events: GameEvent[] = [];
  let isOpeningNow = false;

  if (!player.isOpen) {
    // Player is currently closed: must meet 41-point requirement
    const openingRes = validateOpening(meldsCards, state.calledJokerCode);
    if (!openingRes.valid) {
      return { success: false, error: openingRes.error };
    }
    isOpeningNow = true;
    events.push({ type: "PLAYER_OPENED", userId });
  } else {
    // Player already open: each meld must be individually valid
    for (let i = 0; i < meldsCards.length; i++) {
      const v = validateMeld(meldsCards[i]!, state.calledJokerCode);
      if (!v.valid) {
        return { success: false, error: `Meld #${i + 1} is invalid: ${v.error}` };
      }
    }
  }

  // Create GameMeld records
  const newMelds: GameMeld[] = meldsCards.map((cards, idx) => {
    const val = validateMeld(cards, state.calledJokerCode);
    return {
      id: `meld_${state.matchId}_${Date.now()}_${idx}`,
      cards,
      type: val.type!,
      ownerUserId: userId,
      jokerMappings: val.jokerMappings || [],
    };
  });

  for (const m of newMelds) {
    events.push({ type: "MELD_LAID", userId, meld: m });
  }

  // Remove used cards from hand
  const updatedHand = player.hand.filter((c) => !usedIds.has(c.id));
  const updatedPlayers = state.players.map((p) =>
    p.userId === userId
      ? {
          ...p,
          hand: updatedHand,
          isOpen: true,
          hasOpenedThisTurn: isOpeningNow || p.hasOpenedThisTurn,
        }
      : p
  );

  return {
    success: true,
    newState: {
      ...state,
      players: updatedPlayers,
      melds: [...state.melds, ...newMelds],
    },
    events,
  };
}

/**
 * 5. EXTEND MELD
 * Rule 16 & 23: Open players may extend existing table melds.
 */
export function extendMeld(
  state: GameState,
  userId: string,
  meldId: string,
  cardIdsToAdd: string[]
): ActionResult {
  const player = getActivePlayer(state, userId);
  if (!player) return { success: false, error: "Not player's turn" };
  if (state.turnPhase !== TurnPhase.ACTION) {
    return { success: false, error: "Must be in ACTION phase to extend meld" };
  }
  if (!player.isOpen) {
    return { success: false, error: "Closed players cannot extend melds" };
  }

  const meld = state.melds.find((m) => m.id === meldId);
  if (!meld) return { success: false, error: "Target meld not found" };

  const handCardsMap = new Map(player.hand.map((c) => [c.id, c]));
  const cardsToAdd: GameCard[] = [];
  for (const id of cardIdsToAdd) {
    const c = handCardsMap.get(id);
    if (!c) return { success: false, error: `Card ${id} not found in hand` };
    cardsToAdd.push(c);
  }

  if (!canExtendMeld(meld, cardsToAdd, state.calledJokerCode)) {
    return { success: false, error: "Extended cards do not form a legal meld" };
  }

  const combinedCards = [...meld.cards, ...cardsToAdd];
  const reval = validateMeld(combinedCards, state.calledJokerCode);

  const updatedMelds = state.melds.map((m) =>
    m.id === meldId
      ? {
          ...m,
          cards: combinedCards,
          type: reval.type!,
          jokerMappings: reval.jokerMappings || [],
        }
      : m
  );

  const idsSet = new Set(cardIdsToAdd);
  const updatedHand = player.hand.filter((c) => !idsSet.has(c.id));
  const updatedPlayers = state.players.map((p) =>
    p.userId === userId ? { ...p, hand: updatedHand } : p
  );

  return {
    success: true,
    newState: {
      ...state,
      melds: updatedMelds,
      players: updatedPlayers,
    },
  };
}

/**
 * 6. REPLACE JOKER
 * Rule 22: Only open players may replace a joker used in a meld with the actual card
 * and claim the joker. The turn continues.
 */
export function replaceJoker(
  state: GameState,
  userId: string,
  meldId: string,
  jokerCardId: string,
  replacementCardId: string
): ActionResult {
  const player = getActivePlayer(state, userId);
  if (!player) return { success: false, error: "Not player's turn" };
  if (state.turnPhase !== TurnPhase.ACTION) {
    return { success: false, error: "Must be in ACTION phase to replace joker" };
  }
  if (!player.isOpen) {
    return { success: false, error: "Only open players may replace jokers" };
  }

  const meld = state.melds.find((m) => m.id === meldId);
  if (!meld) return { success: false, error: "Meld not found" };

  const jokerIndex = meld.cards.findIndex((c) => c.id === jokerCardId);
  if (jokerIndex === -1) return { success: false, error: "Joker not found in target meld" };

  const jokerCard = meld.cards[jokerIndex]!;
  if (!isWild(jokerCard, state.calledJokerCode)) {
    return { success: false, error: "Target card in meld is not a joker" };
  }

  const mapping = meld.jokerMappings.find((jm) => jm.jokerId === jokerCardId);
  if (!mapping) {
    return { success: false, error: "No mapping found for this joker in the meld" };
  }

  const repCard = player.hand.find((c) => c.id === replacementCardId);
  if (!repCard) {
    return { success: false, error: "Replacement card is not in player's hand" };
  }

  if (repCard.code !== mapping.representsCode) {
    return {
      success: false,
      error: `Replacement card ${repCard.code} does not match represented card ${mapping.representsCode}`,
    };
  }

  // Swap: repCard replaces joker in meld; player receives jokerCard in hand
  const newMeldCards = [...meld.cards];
  newMeldCards[jokerIndex] = repCard;

  const reval = validateMeld(newMeldCards, state.calledJokerCode);
  if (!reval.valid) {
    return { success: false, error: "Replacement leaves meld invalid" };
  }

  const updatedMelds = state.melds.map((m) =>
    m.id === meldId
      ? {
          ...m,
          cards: newMeldCards,
          type: reval.type!,
          jokerMappings: reval.jokerMappings || [],
        }
      : m
  );

  // Player hand: remove replacement card, add joker card
  const newHand = player.hand.filter((c) => c.id !== repCard.id);
  newHand.push(jokerCard);

  const updatedPlayers = state.players.map((p) =>
    p.userId === userId ? { ...p, hand: newHand } : p
  );

  return {
    success: true,
    newState: {
      ...state,
      melds: updatedMelds,
      players: updatedPlayers,
    },
    events: [
      {
        type: "JOKER_REPLACED",
        userId,
        meldId,
        jokerCode: jokerCard.code,
        replacedWith: repCard.code,
      },
    ],
  };
}

/**
 * 7. DISCARD
 * Rule 17: Closed player drawing discard must open this turn.
 * Rule 24: Standard turn ends with a discard.
 */
export function discard(
  state: GameState,
  userId: string,
  cardId: string,
  isTimeout = false
): ActionResult {
  const player = getActivePlayer(state, userId);
  if (!player) return { success: false, error: "Not player's turn" };

  if (state.turnPhase !== TurnPhase.ACTION && state.turnPhase !== TurnPhase.DISCARD) {
    return { success: false, error: "Cannot discard in current phase" };
  }

  // Rule 17: If closed player drew from discard AND still hasn't opened, block discard.
  // The socket layer should call revertDrawnDiscard() first; this is a safety net.
  if (player.unopenedDrawnDiscardCard && !player.isOpen) {
    return {
      success: false,
      error: "Rule 17: You drew from the discard pile without opening — the card will be returned. Open first (41+ pts) or the card reverts automatically.",
    };
  }

  const cardIdx = player.hand.findIndex((c) => c.id === cardId);
  if (cardIdx === -1) {
    return { success: false, error: "Card not in hand" };
  }

  const discardCard = player.hand[cardIdx]!;
  const newHand = [...player.hand.slice(0, cardIdx), ...player.hand.slice(cardIdx + 1)];

  const updatedPlayers = state.players.map((p) =>
    p.userId === userId ? { ...p, hand: newHand, hasDiscardedThisTurn: true } : p
  );

  const newDiscardPile = [...state.discardPile, discardCard];

  const stateAfterDiscard: GameState = {
    ...state,
    players: updatedPlayers,
    discardPile: newDiscardPile,
  };

  const nextState = advanceTurn(stateAfterDiscard, isTimeout);

  return {
    success: true,
    newState: nextState,
    events: [
      { type: "CARD_DISCARDED", userId, card: discardCard.code },
      { type: "TURN_ADVANCED", nextUserId: nextState.currentTurnUserId! },
    ],
  };
}

/**
 * 8. AUTO DISCARD
 * Rule 35: On timer expiry, random non-joker card discarded; if only jokers, random joker discarded.
 */
export function autoDiscard(state: GameState, userId: string): ActionResult {
  const player = getActivePlayer(state, userId);
  if (!player) return { success: false, error: "Not player's turn" };

  const nonJokers = player.hand.filter((c) => !isWild(c, state.calledJokerCode));
  let cardToDiscard: GameCard;

  if (nonJokers.length > 0) {
    const idx = Math.floor(Math.random() * nonJokers.length);
    cardToDiscard = nonJokers[idx]!;
  } else {
    const idx = Math.floor(Math.random() * player.hand.length);
    cardToDiscard = player.hand[idx]!;
  }

  const res = discard(state, userId, cardToDiscard.id, true);
  if (res.success && res.events) {
    res.events.unshift({
      type: "AUTO_DISCARDED",
      userId,
      card: cardToDiscard.code,
    });
  }
  return res;
}

/**
 * 9. DECLARE NORMAL WIN
 * Rule 24: Legal hand + final discard.
 * Open players with ≤2 cards remaining may extend table melds instead of forming new ones.
 */
export function declareWin(
  state: GameState,
  userId: string,
  params: {
    finalDiscardId: string;
    newMeldsToLay?: string[][];
    tableMeldExtensions?: Array<{ meldId: string; cardIds: string[] }>;
    isStreakWin?: boolean;
  }
): ActionResult {
  const player = getActivePlayer(state, userId);
  if (!player) return { success: false, error: "Not player's turn" };
  if (state.turnPhase !== TurnPhase.ACTION) {
    return { success: false, error: "Must be in ACTION phase to declare victory" };
  }

  const finalDiscardCard = player.hand.find((c) => c.id === params.finalDiscardId);
  if (!finalDiscardCard) {
    return { success: false, error: "Final discard card not found in player hand" };
  }

  // Resolve proposed new melds
  const handCardsMap = new Map(player.hand.map((c) => [c.id, c]));
  const newMeldsCards: GameCard[][] = [];
  if (params.newMeldsToLay) {
    for (const group of params.newMeldsToLay) {
      const g: GameCard[] = [];
      for (const id of group) {
        const c = handCardsMap.get(id);
        if (!c) return { success: false, error: `Card ${id} not found in player hand` };
        g.push(c);
      }
      newMeldsCards.push(g);
    }
  }

  // Resolve table meld extensions (open player endgame: 1-2 cards left)
  const tableMeldExt: Array<{ meldId: string; cards: GameCard[] }> = [];
  if (params.tableMeldExtensions) {
    for (const ext of params.tableMeldExtensions) {
      const cards: GameCard[] = [];
      for (const id of ext.cardIds) {
        const c = handCardsMap.get(id);
        if (!c) return { success: false, error: `Extension card ${id} not found in player hand` };
        cards.push(c);
      }
      tableMeldExt.push({ meldId: ext.meldId, cards });
    }
  }

  // Validate winning hand: all cards except final discard must be legally melded
  const validation = validateWinningHand(
    player.hand,
    finalDiscardCard,
    newMeldsCards,
    state.calledJokerCode,
    state.melds,       // pass table melds for extension validation
    tableMeldExt
  );

  if (!validation.valid) {
    return { success: false, error: `Invalid winning hand: ${validation.error}` };
  }

  const { winType, multiplier } = determineWinType(
    false,
    finalDiscardCard,
    state.calledJokerCode,
    params.isStreakWin
  );

  const updatedHand = player.hand.filter((c) => c.id !== finalDiscardCard.id);
  const updatedPlayers = state.players.map((p) =>
    p.userId === userId ? { ...p, hand: updatedHand } : p
  );

  return {
    success: true,
    newState: {
      ...state,
      status: MatchState.FINISHED,
      winnerId: userId,
      winType,
      multiplier,
      discardPile: [...state.discardPile, finalDiscardCard],
      players: updatedPlayers,
    },
    events: [
      {
        type: "WIN_DECLARED",
        userId,
        winType,
        multiplier,
        finalDiscard: finalDiscardCard.code,
      },
    ],
  };
}

/**
 * 10. DECLARE DOBE WIN
 * Rule 27, 28: 5 pairs + 1 thrice + 1 final discard (Multiplier: 2x).
 */
export function declareDobeWin(
  state: GameState,
  userId: string,
  finalDiscardId: string
): ActionResult {
  const player = getActivePlayer(state, userId);
  if (!player) return { success: false, error: "Not player's turn" };
  if (state.turnPhase !== TurnPhase.ACTION) {
    return { success: false, error: "Must be in ACTION phase to declare Dobe" };
  }

  const finalDiscardCard = player.hand.find((c) => c.id === finalDiscardId);
  if (!finalDiscardCard) {
    return { success: false, error: "Final discard card not found in player hand" };
  }

  // Validate 14-card Dobe hand
  if (!validateDobeHand(player.hand, finalDiscardCard, state.calledJokerCode)) {
    return { success: false, error: "Hand does not form a valid Dobe (5 pairs + 1 thrice)" };
  }

  const updatedHand = player.hand.filter((c) => c.id !== finalDiscardCard.id);
  const updatedPlayers = state.players.map((p) =>
    p.userId === userId ? { ...p, hand: updatedHand, isDobe: true } : p
  );

  return {
    success: true,
    newState: {
      ...state,
      status: MatchState.FINISHED,
      winnerId: userId,
      winType: WinType.DOBE,
      multiplier: 2,
      discardPile: [...state.discardPile, finalDiscardCard],
      players: updatedPlayers,
    },
    events: [
      {
        type: "WIN_DECLARED",
        userId,
        winType: WinType.DOBE,
        multiplier: 2,
        finalDiscard: finalDiscardCard.code,
      },
    ],
  };
}

/**
 * 11. FORFEIT
 * Rule 38: Failure to reconnect or intentional surrender results in forfeit.
 * - Forfeited player's hand cards → pushed to BOTTOM of discard pile (melds remain on table).
 * - Stakes stay in pot (no refund), so 2× loss remains possible.
 * - If <2 active players remain after forfeit, the last active player wins.
 * - Forfeit win multiplier: 1× base (streak bonus can still apply if applicable).
 */
export function forfeit(state: GameState, userId: string): ActionResult {
  const player = state.players.find((p) => p.userId === userId);
  if (!player) return { success: false, error: "Player not found" };

  // Move hand cards to the BOTTOM of the discard pile (reversed so last card is lowest)
  const cardsToBottom = [...player.hand].reverse();
  const newDiscardPile = [...cardsToBottom, ...state.discardPile];

  const updatedPlayers = state.players.map((p) =>
    p.userId === userId ? { ...p, status: PlayerStatus.FORFEITED, hand: [] } : p
  );

  const activePlayers = updatedPlayers.filter((p) => p.status === PlayerStatus.ACTIVE);

  let nextState: GameState = {
    ...state,
    players: updatedPlayers,
    discardPile: newDiscardPile,
    // Note: state.melds keeps forfeited player's melds on table (intentional)
  };

  const events: GameEvent[] = [{ type: "PLAYER_FORFEITED", userId }];

  // If only 1 player remains, they automatically win
  if (activePlayers.length === 1) {
    const winner = activePlayers[0]!;
    nextState = {
      ...nextState,
      status: MatchState.FINISHED,
      winnerId: winner.userId,
      winType: WinType.NORMAL,
      multiplier: 1,
    };
    events.push({
      type: "WIN_DECLARED",
      userId: winner.userId,
      winType: WinType.NORMAL,
      multiplier: 1,
      finalDiscard: "NONE",
    });
  } else if (state.currentTurnUserId === userId) {
    // If the forfeiting player was the active turn holder, advance turn
    nextState = advanceTurn(nextState);
    events.push({ type: "TURN_ADVANCED", nextUserId: nextState.currentTurnUserId! });
  }

  return {
    success: true,
    newState: nextState,
    events,
  };
}
