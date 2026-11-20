import type {
  CardCode,
  CalledJokerRule,
  MeldType,
  PlayerStatus,
  MatchState,
  TurnPhase,
  StakeAmount,
  WinType,
} from "@conquor/shared";

export interface GameCard {
  id: string; // e.g. "d1_AS", "d2_KH", "d1_JOKER1"
  code: CardCode; // e.g. "AS", "10D", "JOKER"
  isPrintedJoker: boolean;
}

export interface JokerMappingInternal {
  jokerId: string;
  representsCode: CardCode;
}

export interface GameMeld {
  id: string;
  cards: GameCard[];
  type: MeldType;
  ownerUserId: string;
  jokerMappings: JokerMappingInternal[];
  isHidden?: boolean;
}

export interface PlayerState {
  userId: string;
  seat: number;
  username: string | null;
  hand: GameCard[];
  isOpen: boolean;
  isDobe: boolean;
  status: PlayerStatus;
  hasOpenedThisTurn: boolean;
  hasDrawnThisTurn: boolean;
  hasDiscardedThisTurn: boolean;
  unopenedDrawnDiscardCard: GameCard | null; // Track discard pickup for closed player (Rule 17)
  consecutiveTimeouts: number; // 2 consecutive timeouts = automatic forfeit
}

export interface GameState {
  matchId: string;
  roomId: string;
  status: MatchState;
  playerCount: number;
  stake: StakeAmount;
  pot: number;
  houseCommission: number;
  multiplier: number;

  drawPile: GameCard[];
  discardPile: GameCard[];
  bottomCard: GameCard | null;
  calledJokerCode: CardCode | null;
  calledJokerRule: CalledJokerRule | null;

  players: PlayerState[];
  melds: GameMeld[];

  currentTurnUserId: string | null;
  turnPhase: TurnPhase;
  turnNumber: number;

  previousWinnerUserId: string | null;
  drawnCardThisTurn: GameCard | null;
  drawnSourceThisTurn: "DECK" | "DISCARD" | "BOTTOM" | null;

  winnerId: string | null;
  winType: WinType | null;

  deckSeed?: string;
  serverSeed?: string;
  serverSeedHash?: string;
  shuffleProof?: string;
}

export interface ActionResult {
  success: boolean;
  error?: string;
  newState?: GameState;
  events?: GameEvent[];
}

export type GameEvent =
  | { type: "CARD_DRAWN"; userId: string; source: "DECK" | "DISCARD" | "BOTTOM"; card?: CardCode }
  | { type: "CARD_DISCARDED"; userId: string; card: CardCode }
  | { type: "MELD_LAID"; userId: string; meld: GameMeld }
  | { type: "PLAYER_OPENED"; userId: string }
  | { type: "JOKER_REPLACED"; userId: string; meldId: string; jokerCode: CardCode; replacedWith: CardCode }
  | { type: "WIN_DECLARED"; userId: string; winType: WinType; multiplier: number; finalDiscard: CardCode }
  | { type: "AUTO_DISCARDED"; userId: string; card: CardCode }
  | { type: "DECK_RESHUFFLED" }
  | { type: "PLAYER_FORFEITED"; userId: string }
  | { type: "TURN_ADVANCED"; nextUserId: string };
