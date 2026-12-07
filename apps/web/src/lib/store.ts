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

export interface ChatMessage {
  id: string;
  userId: string;
  username: string;
  text: string;
  isSpectator?: boolean;
  timestamp: number;
}

export interface TableReaction {
  id: string;
  emoji: string;
  username: string;
}

interface GameStore {
  user: UserProfile | null;
  token: string | null;
  balance: number;
  setUser: (user: UserProfile | null, token: string | null) => void;
  setBalance: (balance: number) => void;

  isSpectator: boolean;
  setIsSpectator: (isSpectator: boolean) => void;
  spectatorsCount: number;
  setSpectatorsCount: (count: number) => void;

  chatMessages: ChatMessage[];
  addChatMessage: (msg: ChatMessage) => void;
  clearChat: () => void;

  floatingReactions: TableReaction[];
  addReaction: (rx: TableReaction) => void;

  selectedStake: StakeAmount;
  setSelectedStake: (stake: StakeAmount) => void;

  activeRoom: RoomInfo | null;
  setActiveRoom: (room: RoomInfo | null) => void;

  matchState: MatchPublicState | null;
  setMatchState: (state: MatchPublicState | null) => void;

  privateHand: Array<{ id: string; code: string; isPrintedJoker?: boolean }> | null;
  setPrivateHand: (hand: Array<{ id: string; code: string; isPrintedJoker?: boolean }> | null) => void;
  reorderHand: (newHand: Array<{ id: string; code: string; isPrintedJoker?: boolean }>) => void;
  moveCard: (cardId: string, direction: "left" | "right") => void;
  sortHand: (by: "suit" | "rank", calledJokerCode?: string | null) => void;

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
  setUser: (user, token) => {
    try { token ? sessionStorage.setItem("cq_token", token) : sessionStorage.removeItem("cq_token"); } catch {}
    set({ user, token });
  },
  setBalance: (balance) => set({ balance }),

  isSpectator: false,
  setIsSpectator: (isSpectator) => set({ isSpectator }),
  spectatorsCount: 0,
  setSpectatorsCount: (spectatorsCount) => set({ spectatorsCount }),

  chatMessages: [],
  addChatMessage: (msg) =>
    set((state) => ({
      chatMessages: [...state.chatMessages.slice(-49), msg],
    })),
  clearChat: () => set({ chatMessages: [] }),

  floatingReactions: [],
  addReaction: (rx) =>
    set((state) => ({
      floatingReactions: [...state.floatingReactions.slice(-9), rx],
    })),

  selectedStake: 100,
  setSelectedStake: (stake) => set({ selectedStake: stake }),

  activeRoom: null,
  setActiveRoom: (activeRoom) => set({ activeRoom }),

  matchState: null,
  setMatchState: (matchState) => set({ matchState }),

  privateHand: null,
  setPrivateHand: (privateHand) => set({ privateHand }),
  reorderHand: (reordered) => set({ privateHand: reordered }),
  moveCard: (cardId, direction) =>
    set((state) => {
      if (!state.privateHand) return state;
      const idx = state.privateHand.findIndex((c) => c.id === cardId);
      if (idx === -1) return state;

      const targetIdx = direction === "left" ? idx - 1 : idx + 1;
      if (targetIdx < 0 || targetIdx >= state.privateHand.length) return state;

      const copy = [...state.privateHand];
      const temp = copy[idx]!;
      copy[idx] = copy[targetIdx]!;
      copy[targetIdx] = temp;
      return { privateHand: copy };
    }),
  sortHand: (by, calledJokerCode) =>
    set((state) => {
      if (!state.privateHand) return state;
      const rankOrder: Record<string, number> = {
        "2": 2, "3": 3, "4": 4, "5": 5, "6": 6, "7": 7, "8": 8, "9": 9, "10": 10,
        J: 11, Q: 12, K: 13, A: 14, JOKER: 99,
      };
      const suitOrder: Record<string, number> = { S: 1, H: 2, C: 3, D: 4, JOKER: 99 };

      const parseCard = (c: { code: string; isPrintedJoker?: boolean }) => {
        if (c.isPrintedJoker || c.code === "JOKER") {
          return { rank: "JOKER", rankVal: 99, suit: "JOKER", suitVal: 99, isWild: true };
        }
        const isCalled = calledJokerCode === c.code;
        const suit = c.code.slice(-1);
        const rank = c.code.slice(0, -1);
        return {
          rank,
          rankVal: rankOrder[rank] || 0,
          suit,
          suitVal: suitOrder[suit] || 0,
          isWild: isCalled,
        };
      };

      const sorted = [...state.privateHand].sort((a, b) => {
        const pa = parseCard(a);
        const pb = parseCard(b);

        // Put wildcards / jokers at the very right
        if (pa.isWild && !pb.isWild) return 1;
        if (!pa.isWild && pb.isWild) return -1;

        if (by === "suit") {
          if (pa.suitVal !== pb.suitVal) return pa.suitVal - pb.suitVal;
          return pa.rankVal - pb.rankVal;
        } else {
          // by rank
          if (pa.rankVal !== pb.rankVal) return pa.rankVal - pb.rankVal;
          return pa.suitVal - pb.suitVal;
        }
      });

      return { privateHand: sorted };
    }),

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
