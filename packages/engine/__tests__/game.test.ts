import { describe, it, expect } from "vitest";
import crypto from "crypto";
import { TurnPhase, MatchState, CalledJokerRule, WinType } from "@conquor/shared";
import { initGame } from "../src/game.js";
import {
  drawFromDeck,
  drawFromDiscard,
  drawBottomCard,
  discard,
  autoDiscard,
  forfeit,
  replaceJoker,
  revertDrawnDiscard,
  declareWin,
} from "../src/actions.js";
import type { GameCard, GameMeld } from "../src/types.js";

describe("Game Actions & State Flow", () => {
  const players = [
    { userId: "user-1", username: "Player 1" },
    { userId: "user-2", username: "Player 2" },
  ];

  it("initGame initializes 2-player game with correct hand sizes", () => {
    const game = initGame({
      matchId: "m1",
      roomId: "r1",
      players,
      stake: 100,
      calledJokerRule: CalledJokerRule.ONE_UP,
      seed: "fixed-seed-1",
    });

    expect(game.status).toBe(MatchState.IN_PROGRESS);
    expect(game.players.length).toBe(2);
    // Player 1 (first player) gets 14 cards
    expect(game.players[0]!.hand.length).toBe(14);
    // Player 2 gets 13 cards
    expect(game.players[1]!.hand.length).toBe(13);
    // Bottom card revealed
    expect(game.bottomCard).not.toBeNull();
    // Called joker calculated
    expect(game.calledJokerCode).not.toBeNull();
  });

  it("discard advances turn to next player in DRAW phase", () => {
    const game = initGame({
      matchId: "m1",
      roomId: "r1",
      players,
      stake: 100,
      seed: "fixed-seed-2",
    });

    const p1 = game.players[0]!;
    const cardToDiscard = p1.hand[0]!;

    const res = discard(game, p1.userId, cardToDiscard.id);
    expect(res.success).toBe(true);

    const nextState = res.newState!;
    expect(nextState.currentTurnUserId).toBe(players[1]!.userId);
    expect(nextState.turnPhase).toBe(TurnPhase.DRAW);
    expect(nextState.discardPile.length).toBe(1);
    expect(nextState.discardPile[0]!.id).toBe(cardToDiscard.id);
  });

  it("drawFromDeck gives top card and moves to ACTION phase", () => {
    const game = initGame({
      matchId: "m1",
      roomId: "r1",
      players,
      stake: 100,
      seed: "fixed-seed-3",
    });

    // p1 discards to pass to p2
    const p1 = game.players[0]!;
    const discardRes = discard(game, p1.userId, p1.hand[0]!.id);
    const p2State = discardRes.newState!;

    const p2 = p2State.players[1]!;
    const initialHandCount = p2.hand.length;

    const drawRes = drawFromDeck(p2State, p2.userId);
    expect(drawRes.success).toBe(true);
    expect(drawRes.newState!.turnPhase).toBe(TurnPhase.ACTION);
    expect(drawRes.newState!.players[1]!.hand.length).toBe(initialHandCount + 1);
  });

  it("Rule 20: drawBottomCard allowed for closed player, forbidden for open player", () => {
    const game = initGame({
      matchId: "m1",
      roomId: "r1",
      players,
      stake: 100,
      seed: "fixed-seed-4",
    });

    // Pass turn to p2
    const p1 = game.players[0]!;
    const p2State = discard(game, p1.userId, p1.hand[0]!.id).newState!;
    const p2 = p2State.players[1]!;

    // p2 is closed: can draw bottom card
    const bottomRes = drawBottomCard(p2State, p2.userId);
    expect(bottomRes.success).toBe(true);
    expect(bottomRes.newState!.bottomCard).toBeNull();

    // Now test with an open player
    const openP2State = {
      ...p2State,
      players: p2State.players.map((p) =>
        p.userId === p2.userId ? { ...p, isOpen: true } : p
      ),
    };
    const openBottomRes = drawBottomCard(openP2State, p2.userId);
    expect(openBottomRes.success).toBe(false);
    expect(openBottomRes.error).toContain("Open players are not eligible");
  });

  it("forfeit awards win immediately if only 1 player remains", () => {
    const game = initGame({
      matchId: "m1",
      roomId: "r1",
      players,
      stake: 100,
      seed: "fixed-seed-5",
    });

    const forfeitRes = forfeit(game, players[0]!.userId);
    expect(forfeitRes.success).toBe(true);
    expect(forfeitRes.newState!.status).toBe(MatchState.FINISHED);
    expect(forfeitRes.newState!.winnerId).toBe(players[1]!.userId);
  });

  it("autoDiscard increments consecutiveTimeouts up to 2 and normal discard resets it", () => {
    let state = initGame({
      matchId: "m1",
      roomId: "r1",
      players,
      stake: 100,
      seed: "fixed-seed-6",
    });

    // Turn 1: user-1 auto-discards -> consecutiveTimeouts = 1
    state = autoDiscard(state, "user-1").newState!;
    expect(state.players.find((p) => p.userId === "user-1")!.consecutiveTimeouts).toBe(1);

    // user-2 draws & discards normally -> consecutiveTimeouts = 0
    state = drawFromDeck(state, "user-2").newState!;
    state = discard(state, "user-2", state.players[1]!.hand[0]!.id).newState!;
    expect(state.players.find((p) => p.userId === "user-2")!.consecutiveTimeouts).toBe(0);

    // Turn 2: user-1 draws & auto-discards again -> consecutiveTimeouts = 2
    state = drawFromDeck(state, "user-1").newState!;
    state = autoDiscard(state, "user-1").newState!;
    expect(state.players.find((p) => p.userId === "user-1")!.consecutiveTimeouts).toBe(2);
  });

  it("Rule 17: revertDrawnDiscard returns card to top of discard pile and resets phase to DRAW", () => {
    let state = initGame({
      matchId: "m1",
      roomId: "r1",
      players,
      stake: 100,
      seed: "fixed-seed-7",
    });

    // user-1 discards a card
    const discardedCard = state.players[0]!.hand[0]!;
    state = discard(state, "user-1", discardedCard.id).newState!;

    // user-2 (closed) draws from discard pile
    state = drawFromDiscard(state, "user-2").newState!;
    expect(state.turnPhase).toBe(TurnPhase.ACTION);
    expect(state.players[1]!.unopenedDrawnDiscardCard?.id).toBe(discardedCard.id);

    // user-2 tries to discard without opening -> blocked
    const blockedDiscard = discard(state, "user-2", state.players[1]!.hand[0]!.id);
    expect(blockedDiscard.success).toBe(false);

    // revertDrawnDiscard restores card to discard pile and resets phase to DRAW
    const reverted = revertDrawnDiscard(state, "user-2");
    expect(reverted.success).toBe(true);
    expect(reverted.newState!.turnPhase).toBe(TurnPhase.DRAW);
    expect(reverted.newState!.discardPile[reverted.newState!.discardPile.length - 1]!.id).toBe(discardedCard.id);
    expect(reverted.newState!.players[1]!.unopenedDrawnDiscardCard).toBeNull();
  });

  it("allows a closed player to win directly (concealed win) without 41-point opening", () => {
    const game = initGame({
      matchId: "m-concealed",
      roomId: "r1",
      players,
      stake: 100,
      seed: "fixed-seed-8",
    });

    // Build a closed 14-card hand whose 4 melds sum to only 34 pts (< 41 pts) + 1 final discard
    const card = (code: string, id: string): GameCard => ({
      id,
      code,
      isPrintedJoker: code === "JOKER",
    });
    const m1 = [card("2S", "c1"), card("2H", "c2"), card("2D", "c3")]; // 6 pts
    const m2 = [card("3S", "c4"), card("3H", "c5"), card("3D", "c6")]; // 9 pts
    const m3 = [card("2C", "c7"), card("3C", "c8"), card("4C", "c9")]; // 9 pts
    const m4 = [card("AD", "c10"), card("2D", "c11"), card("3D", "c12"), card("4D", "c13")]; // 10 pts
    const finalDiscard = card("5S", "c14");

    const customState = {
      ...game,
      calledJokerCode: null,
      turnPhase: TurnPhase.ACTION,
      players: game.players.map((p, idx) =>
        idx === 0
          ? {
              ...p,
              isOpen: false,
              hand: [...m1, ...m2, ...m3, ...m4, finalDiscard],
            }
          : p
      ),
    };

    const winRes = declareWin(customState, "user-1", {
      finalDiscardId: finalDiscard.id,
      newMeldsToLay: [
        m1.map((c) => c.id),
        m2.map((c) => c.id),
        m3.map((c) => c.id),
        m4.map((c) => c.id),
      ],
    });

    expect(winRes.success).toBe(true);
    expect(winRes.newState!.status).toBe(MatchState.FINISHED);
    expect(winRes.newState!.winnerId).toBe("user-1");
    expect(winRes.newState!.winType).toBe(WinType.NORMAL);
  });

  it("commits cryptographic serverSeedHash that matches revealed serverSeed", () => {
    const game = initGame({
      matchId: "m-seed",
      roomId: "r1",
      players,
      stake: 100,
    });

    expect(game.serverSeed).toBeTruthy();
    expect(game.serverSeedHash).toBeTruthy();
    expect(game.shuffleProof).toBeTruthy();

    const expectedHash = crypto
      .createHash("sha256")
      .update(game.serverSeed)
      .digest("hex");
    expect(game.serverSeedHash).toBe(expectedHash);

    // Consecutive games without explicit seed produce distinct seeds
    const game2 = initGame({
      matchId: "m-seed-2",
      roomId: "r1",
      players,
      stake: 100,
    });
    expect(game2.serverSeed).not.toBe(game.serverSeed);
  });
});
