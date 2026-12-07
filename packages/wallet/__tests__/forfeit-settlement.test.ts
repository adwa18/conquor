import { describe, it, expect } from "vitest";
import { WinType } from "@conquor/shared";
import { SettlementService } from "../src/settlement-service.js";

// buildSettlementBatch is pure; it never touches the wallet service.
const svc = new SettlementService(null as any);

function build(playerCount: number, multiplier: 1 | 2, stake: 50 | 100 | 200 | 500 = 100) {
  const ids = Array.from({ length: playerCount }, (_, i) => `p${i}`);
  return svc.buildSettlementBatch({
    matchId: "m1",
    stake,
    playerCount,
    winnerUserId: "p0",
    winType: WinType.NORMAL,
    multiplier,
    participantUserIds: ids,
  });
}

const total = (items: { delta: number }[]) => items.reduce((s, i) => s + i.delta, 0);

describe("forfeit settlement: a loss is a loss", () => {
  it("2p, 1x win (forfeit, no streak): quitter loses only the stake and gets the deposit back", () => {
    const { items, refundedUserIds, settlement } = build(2, 1);
    expect(settlement.netPayout).toBe(180);
    expect(refundedUserIds).toContain("p1");
    expect(items.find((i) => i.userId === "p1")?.delta).toBe(100);
  });

  it("2p, 2x win (streak forfeit): quitter loses stake AND deposit", () => {
    const { items, refundedUserIds, settlement } = build(2, 2);
    expect(settlement.netPayout).toBe(270);
    expect(settlement.reserveContribution).toBe(0);
    expect(refundedUserIds).toEqual(["p0"]);
    expect(items.some((i) => i.userId === "p1")).toBe(false);
  });

  it("3p, 1x win: every loser, forfeited or not, is refunded the deposit", () => {
    const { refundedUserIds } = build(3, 1);
    expect(refundedUserIds.sort()).toEqual(["p0", "p1", "p2"]);
  });

  it("3p, 2x win (e.g. Dobe after one forfeit): no loser deposit is refunded", () => {
    const { items, settlement } = build(3, 2);
    expect(settlement.netPayout).toBe(450);
    expect(items.filter((i) => i.userId !== "p0")).toHaveLength(0);
  });

  it.each([2, 3, 4])("money is conserved for %i players at 1x and 2x", (n) => {
    for (const mult of [1, 2] as const) {
      const { items, settlement } = build(n, mult);
      // locked per player = 2 x stake; everything locked must be paid out or kept as house cut
      expect(total(items) + settlement.houseCut).toBeCloseTo(2 * 100 * n, 2);
    }
  });

  it.each([50, 200, 500] as const)("conserves money at stake %i", (stake) => {
    const { items, settlement } = build(4, 2, stake);
    expect(total(items) + settlement.houseCut).toBeCloseTo(2 * stake * 4, 2);
  });
});
