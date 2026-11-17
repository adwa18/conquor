import type { MoveType, GameActionPayload, WinType } from "@conquor/shared";
import type { GameState } from "@conquor/engine";

export interface RecordedMoveEntry {
  stepIndex: number;
  userId: string;
  type: MoveType;
  payload: GameActionPayload;
  timestamp: string; // ISO date
}

export interface ReplayPackage {
  matchId: string;
  roomId: string;
  initialState: GameState;
  moves: RecordedMoveEntry[];
  finalResult?: {
    winnerUserId: string;
    winType: WinType;
    multiplier: number;
    payout: number;
  };
}
