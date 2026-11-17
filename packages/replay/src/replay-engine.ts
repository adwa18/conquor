import {
  type GameState,
  drawFromDeck,
  drawFromDiscard,
  drawBottomCard,
  discard,
  layMelds,
  extendMeld,
  replaceJoker,
  declareWin,
  declareDobeWin,
  forfeit,
  autoDiscard,
} from "@conquor/engine";
import { MoveType } from "@conquor/shared";
import type { ReplayPackage, RecordedMoveEntry } from "./types.js";

export class ReplayEngine {
  private package: ReplayPackage;
  private currentStep = 0;
  private currentState: GameState;

  constructor(replayPackage: ReplayPackage) {
    this.package = replayPackage;
    this.currentState = JSON.parse(JSON.stringify(replayPackage.initialState));
  }

  get totalSteps(): number {
    return this.package.moves.length;
  }

  getCurrentStepIndex(): number {
    return this.currentStep;
  }

  getCurrentState(): GameState {
    return this.currentState;
  }

  /**
   * Resets replay to initial state.
   */
  reset(): void {
    this.currentStep = 0;
    this.currentState = JSON.parse(JSON.stringify(this.package.initialState));
  }

  /**
   * Applies the next move in sequence.
   */
  stepForward(): { success: boolean; move?: RecordedMoveEntry; error?: string } {
    if (this.currentStep >= this.package.moves.length) {
      return { success: false, error: "End of replay reached" };
    }

    const move = this.package.moves[this.currentStep]!;
    const res = this.applyMove(this.currentState, move);
    if (!res.success || !res.newState) {
      return { success: false, error: res.error || "Failed to advance move" };
    }

    this.currentState = res.newState;
    this.currentStep++;
    return { success: true, move };
  }

  /**
   * Fast forwards to a target step index.
   */
  jumpToStep(targetIndex: number): void {
    this.reset();
    const target = Math.min(this.package.moves.length, Math.max(0, targetIndex));
    for (let i = 0; i < target; i++) {
      this.stepForward();
    }
  }

  private applyMove(state: GameState, move: RecordedMoveEntry): { success: boolean; newState?: GameState; error?: string } {
    const payload = move.payload || {};

    switch (move.type) {
      case MoveType.DRAW:
        if (payload.targetCard === "DISCARD") {
          return drawFromDiscard(state, move.userId);
        } else if (payload.targetCard === "BOTTOM") {
          return drawBottomCard(state, move.userId);
        }
        return drawFromDeck(state, move.userId);

      case MoveType.DISCARD:
        return discard(state, move.userId, payload.card as string);

      case MoveType.AUTO_DISCARD:
      case MoveType.TIMER_EXPIRE:
        return autoDiscard(state, move.userId);

      case MoveType.MELD:
      case MoveType.DECLARE_OPEN: {
        const melds = (payload.meldsCardIds as string[][]) || [];
        return layMelds(state, move.userId, melds);
      }

      case MoveType.REPLACE_JOKER: {
        return replaceJoker(
          state,
          move.userId,
          payload.meldId as string,
          payload.jokerCardId as string,
          payload.replacementCardId as string
        );
      }

      case MoveType.DECLARE_WIN: {
        return declareWin(state, move.userId, {
          finalDiscardId: payload.finalDiscardId as string,
          newMeldsToLay: payload.newMeldsToLay as string[][],
        });
      }

      case MoveType.FORFEIT:
        return forfeit(state, move.userId);

      default:
        return { success: true, newState: state };
    }
  }
}
