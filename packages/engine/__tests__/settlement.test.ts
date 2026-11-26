import { describe, it, expect } from "vitest";
import { calculatePot, calculateSettlement } from "../src/settlement.js";

describe("Settlement Module", () => {
  it("calculates pot correctly: stake * playerCount", () => {
    expect(calculatePot(100, 4)).toBe(400);
    expect(calculatePot(50, 2)).toBe(100);
    expect(calculatePot(500, 3)).toBe(1500);
  });

  it("calculates 1x normal settlement with 10% commission", () => {
    const pot = 400;
    const res = calculateSettlement(pot, 1);
    expect(res.houseCut).toBe(40);
    expect(res.netPayout).toBe(360);
    expect(res.multiplier).toBe(1);
    expect(res.reserveContribution).toBe(0);
  });

  it("calculates 2x self-funded double-win settlement for 2, 3, and 4 players", () => {
    // 2 players at 100 ETB -> effective pot = 300, house = 30, winner = 270
    const res2 = calculateSettlement(200, 2, 0.1, 2, 100);
    expect(res2.potAmount).toBe(300);
    expect(res2.houseCut).toBe(30);
    expect(res2.netPayout).toBe(270);
    expect(res2.multiplier).toBe(2);
    expect(res2.reserveContribution).toBe(0);

    // 3 players at 100 ETB -> effective pot = 500, house = 50, winner = 450
    const res3 = calculateSettlement(300, 2, 0.1, 3, 100);
    expect(res3.potAmount).toBe(500);
    expect(res3.houseCut).toBe(50);
    expect(res3.netPayout).toBe(450);
    expect(res3.reserveContribution).toBe(0);

    // 4 players at 100 ETB -> effective pot = 700, house = 70, winner = 630
    const res4 = calculateSettlement(400, 2, 0.1, 4, 100);
    expect(res4.potAmount).toBe(700);
    expect(res4.houseCut).toBe(70);
    expect(res4.netPayout).toBe(630);
    expect(res4.reserveContribution).toBe(0);
  });
});
