import { describe, it, expect } from "vitest";
import { FraudDetectionService } from "../src/index.js";

const f = new FraudDetectionService();
const h2h = (totalGames: number, wins: number, quickForfeits: number) => ({
  player1Id: "a", player2Id: "b", totalGames, player1Wins: totalGames - wins, player2Wins: wins, quickForfeits,
});

describe("fraud thresholds", () => {
  it("collusion needs at least 5 games", () => {
    expect(f.evaluateCollusion(h2h(4, 4, 4))).toHaveLength(0);
  });
  it("flags one-sided head-to-head with mostly quick forfeits", () => {
    expect(f.evaluateCollusion(h2h(10, 10, 8))[0]?.category).toBe("COLLUSION_FORFEIT");
  });
  it("does not flag one-sided results without quick forfeits", () => {
    expect(f.evaluateCollusion(h2h(10, 10, 1))).toHaveLength(0);
  });
  it("bot timing needs 5+ moves and mostly sub-250ms", () => {
    const mk = (ms: number, n: number) => Array.from({ length: n }, () => ({ userId: "u", moveType: "DRAW", durationMs: ms }));
    expect(f.evaluateMoveTimings("u", mk(100, 4))).toHaveLength(0);
    expect(f.evaluateMoveTimings("u", mk(100, 10))[0]?.points).toBe(40);
    expect(f.evaluateMoveTimings("u", mk(3000, 10))).toHaveLength(0);
  });
  it("score maps to action: <40 allow, 40-74 review, 75+ suspend (and withdrawal hold)", () => {
    const sig = (p: number) => [{ category: "BOT_TIMING" as const, points: p, description: "x" }];
    expect(f.computeAssessment("u", 0, sig(39)).action).toBe("ALLOW");
    expect(f.computeAssessment("u", 0, sig(40)).action).toBe("REVIEW");
    expect(f.computeAssessment("u", 0, sig(75)).action).toBe("SUSPEND");
    expect(f.computeAssessment("u", 90, sig(50)).fraudScore).toBe(100);
  });
});
