export interface MoveTimingRecord {
  userId: string;
  durationMs: number;
  moveType: string;
}

export interface PlayerStatsSummary {
  userId: string;
  totalGames: number;
  wins: number;
  forfeits: number;
}

export interface HeadToHeadStats {
  player1Id: string;
  player2Id: string;
  totalGames: number;
  player1Wins: number;
  player2Wins: number;
  quickForfeits: number;
}

export interface FraudSignal {
  category: "BOT_TIMING" | "EXTREME_WIN_RATE" | "COLLUSION_FORFEIT" | "DEVICE_SPOOFING";
  points: number;
  description: string;
}

export interface FraudAssessment {
  userId: string;
  fraudScore: number; // 0 - 100
  signals: FraudSignal[];
  action: "ALLOW" | "REVIEW" | "SUSPEND";
}
