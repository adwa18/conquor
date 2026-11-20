// packages/shared/src/types.ts
// Conquor Platform - Final Shared Enums & Types
// Frozen version - ready for implementation

// ======================
// ENUMS
// ======================

export enum RoomState {
  WAITING = "WAITING",
  COUNTDOWN = "COUNTDOWN",
  LOCKED = "LOCKED",
  PLAYING = "PLAYING",
  RESULTS = "RESULTS",
}

export enum RoomVisibility {
  PUBLIC = "PUBLIC",
  PRIVATE = "PRIVATE",
}

export enum MatchState {
  DEALING = "DEALING",
  IN_PROGRESS = "IN_PROGRESS",
  FINISHED = "FINISHED",
  CANCELLED = "CANCELLED",
}

export enum PlayerStatus {
  ACTIVE = "ACTIVE",
  DISCONNECTED = "DISCONNECTED",
  FORFEITED = "FORFEITED",
}

export enum TransactionType {
  DEPOSIT = "DEPOSIT",
  WITHDRAWAL = "WITHDRAWAL",
  STAKE = "STAKE",
  REFUND = "REFUND",
  PAYOUT = "PAYOUT",
  COMMISSION = "COMMISSION",
  ADJUSTMENT = "ADJUSTMENT",
  RESERVE_CONTRIBUTION = "RESERVE_CONTRIBUTION",
}

export enum TransactionStatus {
  PENDING = "PENDING",
  COMPLETED = "COMPLETED",
  FAILED = "FAILED",
  CANCELLED = "CANCELLED",
}

export enum MoveType {
  DRAW = "DRAW",
  DISCARD = "DISCARD",
  MELD = "MELD",
  CALL_JOKER = "CALL_JOKER",
  REPLACE_JOKER = "REPLACE_JOKER",
  EXTEND_MELD = "EXTEND_MELD",
  CLAIM_BOTTOM = "CLAIM_BOTTOM",
  DECLARE_OPEN = "DECLARE_OPEN",
  DECLARE_WIN = "DECLARE_WIN",
  DECLARE_DOBE_WIN = "DECLARE_DOBE_WIN",
  FORFEIT = "FORFEIT",
  AUTO_DISCARD = "AUTO_DISCARD",
  TIMER_EXPIRE = "TIMER_EXPIRE",
}

export enum CalledJokerRule {
  SAME = "SAME",
  ONE_UP = "ONE_UP",
  TWO_UP = "TWO_UP",
  ONE_DOWN = "ONE_DOWN",
  TWO_DOWN = "TWO_DOWN",
  SAME_OPPOSITE = "SAME_OPPOSITE",
  ONE_UP_OPPOSITE = "ONE_UP_OPPOSITE",
  TWO_UP_OPPOSITE = "TWO_UP_OPPOSITE",
  ONE_DOWN_OPPOSITE = "ONE_DOWN_OPPOSITE",
  TWO_DOWN_OPPOSITE = "TWO_DOWN_OPPOSITE",
}

export enum WinType {
  NORMAL = "NORMAL",
  JOKER_FINISH = "JOKER_FINISH",
  CALLED_JOKER_FINISH = "CALLED_JOKER_FINISH",
  DOBE = "DOBE",
  STREAK_BONUS = "STREAK_BONUS",
}

export enum MeldType {
  THRICE = "THRICE",
  QUATRICE = "QUATRICE",
  SEQUENCE = "SEQUENCE",
  DOBE_COMPONENT = "DOBE_COMPONENT",
  OTHER = "OTHER",
}

export enum TurnPhase {
  DRAW = "DRAW",
  ACTION = "ACTION",
  DISCARD = "DISCARD",
  VALIDATION = "VALIDATION",
}

export enum CardSuit {
  SPADES = "S",
  HEARTS = "H",
  DIAMONDS = "D",
  CLUBS = "C",
}

export enum CardRank {
  A = "A",
  K = "K",
  Q = "Q",
  J = "J",
  TEN = "10",
  NINE = "9",
  EIGHT = "8",
  SEVEN = "7",
  SIX = "6",
  FIVE = "5",
  FOUR = "4",
  THREE = "3",
  TWO = "2",
  JOKER = "JOKER",
}

// ======================
// BASIC TYPES
// ======================

export type StakeAmount = 50 | 100 | 200 | 500;
export type CardCode = string; // e.g. "AS", "KH", "10D", "JC", "JOKER"

// ======================
// CORE INTERFACES
// ======================

export interface Card {
  id: string;
  code: CardCode;
  rank: CardRank;
  suit: CardSuit | null;
  isPrintedJoker: boolean;
  isCalledJoker: boolean;
}

export interface JokerMapping {
  jokerCard: CardCode;
  represents: CardCode;
}

export interface Meld {
  id: string;
  type: MeldType;
  cards: CardCode[];
  jokerMappings?: JokerMapping[];
  ownerUserId?: string;
  isHidden?: boolean;
}

export interface PublicPlayerView {
  userId: string;
  seat: number;
  username: string | null;
  isOpen: boolean;
  status: PlayerStatus;
  cardCount: number;
  rating?: number;
}

export interface PrivateHandView {
  userId: string;
  hand: CardCode[];
}

export interface WinnerSummary {
  winnerUserId: string;
  winType: WinType;
  multiplier: number;
  payout: number;
  finalDiscard: CardCode;
}

export interface MatchPublicState {
  matchId: string;
  roomId: string;
  status: MatchState;
  stake: StakeAmount;
  bottomCard: CardCode | null;
  calledJoker: CardCode | null;
  calledJokerRule: CalledJokerRule | null;
  currentTurnUserId: string | null;
  turnPhase: TurnPhase;
  pot: number;
  houseCommission: number;
  multiplier: number;
  players: PublicPlayerView[];
  discardPileTop: CardCode | null;
  drawPileCount: number;
  timerEndsAt: string | null; // ISO string
}

export interface GameActionPayload {
  card?: CardCode;
  cards?: CardCode[];
  rule?: CalledJokerRule;
  targetCard?: CardCode;
  meldType?: MeldType;
  [key: string]: unknown;
}
