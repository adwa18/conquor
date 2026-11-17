import { describe, it, expect } from "vitest";
import { initGame } from "@conquor/engine";
import { MoveType } from "@conquor/shared";
import { ReplayEngine } from "../src/index.js";

describe("Replay Engine", () => {
  it("initializes and steps forward through moves", () => {
    const initialState = initGame({
      matchId: "m-replay",
      roomId: "r-replay",
      players: [
        { userId: "u1", username: "U1" },
        { userId: "u2", username: "U2" },
      ],
      stake: 100,
      seed: "replay-seed",
    });

    const firstPlayer = initialState.players[0]!;
    const cardToDiscard = firstPlayer.hand[0]!;

    const moves = [
      {
        stepIndex: 0,
        userId: firstPlayer.userId,
        type: MoveType.DISCARD,
        payload: { card: cardToDiscard.id },
        timestamp: new Date().toISOString(),
      },
    ];

    const engine = new ReplayEngine({
      matchId: "m-replay",
      roomId: "r-replay",
      initialState,
      moves,
    });

    expect(engine.totalSteps).toBe(1);
    expect(engine.getCurrentStepIndex()).toBe(0);

    const stepRes = engine.stepForward();
    expect(stepRes.success).toBe(true);
    expect(engine.getCurrentStepIndex()).toBe(1);
    expect(engine.getCurrentState().discardPile.length).toBe(1);
  });
});
