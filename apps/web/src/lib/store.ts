import { create } from "zustand";
import type {
  MatchPublicState,
  StakeAmount,
  Meld,
} from "@conquor/shared";

export interface UserProfile {
  id: string;
  telegramId: string;
  username: string | null;
  firstName?: string;
  lastName?: string;
  isAdmin?: boolean;
}

export interface RoomInfo {
  roomId: string;
  status: string;
  players: Array<{ userId: string; username: string | null }>;
  countdownEndsAt: number | null;
}

export interface MatchResult {
  winnerId: string;
  winType: string;
  multiplier: number;
  payout: number;
  houseCut: number;
  reserveContribution: number;
}

interface GameStore {
  user: UserProfile | null;
  token: string | null;
  balance: number;
  setUser: (user: UserProfile | null, token: string | null) => void;
  setBalance: (balance: number) => void;

  selectedStake: StakeAmount;
  setSelectedStake: (stake: StakeAmount) => void;

  activeRoom: RoomInfo | null;
  setActiveRoom: (room: RoomInfo | null) => void;

  matchState: MatchPublicState | null;
  setMatchState: (state: MatchPublicState | null) => void;

  privateHand: Array<{ id: string; code: string; isPrintedJoker?: boolean }> | null;
  setPrivateHand: (hand: Array<{ id: string; code: string; isPrintedJoker?: boolean }> | null) => void;

  tableMelds: Meld[];
  setTableMelds: (melds: Meld[]) => void;

  selectedCardIds: string[];
  toggleCardSelection: (cardId: string) => void;
  clearCardSelection: () => void;

  turnTimer: { endsAt: string; durationSeconds: number } | null;
  setTurnTimer: (timer: { endsAt: string; durationSeconds: number } | null) => void;

  matchResult: MatchResult | null;
  setMatchResult: (result: MatchResult | null) => void;

  errorMessage: string | null;
  setErrorMessage: (msg: string | null) => void;
}

export const useGameStore = create<GameStore>((set) => ({
  user: null,
  token: null,
  balance: 1000, // Default preview balance
  setUser: (user, token) => set({ user, token }),
  setBalance: (balance) => set({ balance }),

  selectedStake: 100,
  setSelectedStake: (stake) => set({ selectedStake: stake }),

  activeRoom: null,
  setActiveRoom: (activeRoom) => set({ activeRoom }),

  matchState: null,
  setMatchState: (matchState) => set({ matchState }),

  privateHand: null,
  setPrivateHand: (privateHand) => set({ privateHand }),

  tableMelds: [],
  setTableMelds: (tableMelds) => set({ tableMelds }),

  selectedCardIds: [],
  toggleCardSelection: (cardId: string) =>
    set((state) => {
      const exists = state.selectedCardIds.includes(cardId);
      return {
        selectedCardIds: exists
          ? state.selectedCardIds.filter((id) => id !== cardId)
          : [...state.selectedCardIds, cardId],
      };
    }),
  clearCardSelection: () => set({ selectedCardIds: [] }),

  turnTimer: null,
  setTurnTimer: (turnTimer) => set({ turnTimer }),

  matchResult: null,
  setMatchResult: (matchResult) => set({ matchResult }),

  errorMessage: null,
  setErrorMessage: (errorMessage) => set({ errorMessage }),
}));
