import type {
  FraudAssessment,
  FraudSignal,
  HeadToHeadStats,
  MoveTimingRecord,
  PlayerStatsSummary,
} from "./types.js";

export class FraudDetectionService {
  /**
   * Analyzes move durations. Sub-200ms human decision times consistently across turns indicate botting.
   */
  evaluateMoveTimings(userId: string, moves: MoveTimingRecord[]): FraudSignal[] {
    const signals: FraudSignal[] = [];
    if (moves.length < 5) return signals;

    const fastMoves = moves.filter((m) => m.durationMs < 250);
    const fastRatio = fastMoves.length / moves.length;

    if (fastRatio > 0.8) {
      signals.push({
        category: "BOT_TIMING",
        points: 40,
        description: `High proportion (${Math.round(fastRatio * 100)}%) of inhumanly fast moves (<250ms)`,
      });
    } else if (fastRatio > 0.5) {
      signals.push({
        category: "BOT_TIMING",
        points: 20,
        description: `Suspiciously fast move rate (${Math.round(fastRatio * 100)}%)`,
      });
    }

    return signals;
  }

  /**
   * Evaluates abnormal win rates.
   */
  evaluateWinRate(stats: PlayerStatsSummary): FraudSignal[] {
    const signals: FraudSignal[] = [];
    if (stats.totalGames < 15) return signals;

    const winRate = stats.wins / stats.totalGames;
    if (winRate > 0.9) {
      signals.push({
        category: "EXTREME_WIN_RATE",
        points: 35,
        description: `Unrealistic win rate (${Math.round(winRate * 100)}% over ${stats.totalGames} games)`,
      });
    }

    return signals;
  }

  /**
   * Detects chip dumping / win trading between two players
   */
  evaluateCollusion(stats: HeadToHeadStats): FraudSignal[] {
    const signals: FraudSignal[] = [];
    if (stats.totalGames < 5) return signals;

    const oneSidedRatio = Math.max(stats.player1Wins, stats.player2Wins) / stats.totalGames;
    const forfeitRatio = stats.quickForfeits / stats.totalGames;

    if (oneSidedRatio > 0.9 && forfeitRatio > 0.5) {
      signals.push({
        category: "COLLUSION_FORFEIT",
        points: 50,
        description: `Strong indication of chip dumping: ${Math.round(forfeitRatio * 100)}% quick forfeits in head-to-head matches`,
      });
    }

    return signals;
  }

  /**
   * Combines signals into a holistic score and recommended action.
   */
  computeAssessment(userId: string, initialScore: number, newSignals: FraudSignal[]): FraudAssessment {
    let score = initialScore;
    for (const s of newSignals) {
      score += s.points;
    }
    score = Math.min(100, Math.max(0, score));

    let action: "ALLOW" | "REVIEW" | "SUSPEND" = "ALLOW";
    if (score >= 75) {
      action = "SUSPEND";
    } else if (score >= 40) {
      action = "REVIEW";
    }

    return {
      userId,
      fraudScore: score,
      signals: newSignals,
      action,
    };
  }
}
