import { describe, it, expect } from "vitest";
import { FraudDetectionService } from "../src/index.js";

describe("Fraud Detection Service", () => {
  const service = new FraudDetectionService();

  it("flags bot timing when moves are sub-250ms", () => {
    const moves = Array.from({ length: 10 }, () => ({
      userId: "bot-1",
      durationMs: 80,
      moveType: "DISCARD",
    }));

    const signals = service.evaluateMoveTimings("bot-1", moves);
    expect(signals.length).toBe(1);
    expect(signals[0]!.category).toBe("BOT_TIMING");

    const assessment = service.computeAssessment("bot-1", 0, signals);
    expect(assessment.fraudScore).toBe(40);
    expect(assessment.action).toBe("REVIEW");
  });

  it("flags chip dumping and recommends suspension when score >= 75", () => {
    const collusionSignals = service.evaluateCollusion({
      player1Id: "p1",
      player2Id: "p2",
      totalGames: 10,
      player1Wins: 10,
      player2Wins: 0,
      quickForfeits: 8,
    });

    expect(collusionSignals.length).toBe(1);
    expect(collusionSignals[0]!.points).toBe(50);

    const assessment = service.computeAssessment("p2", 30, collusionSignals);
    expect(assessment.fraudScore).toBe(80);
    expect(assessment.action).toBe("SUSPEND");
  });
});
