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

  it("calculates 2x double-win settlement with reserve contribution", () => {
    const pot = 400;
    const res = calculateSettlement(pot, 2);
    expect(res.houseCut).toBe(40);
    expect(res.netPayout).toBe(720); // 360 * 2
    expect(res.multiplier).toBe(2);
    // Platform reserve funds the extra 360
    expect(res.reserveContribution).toBe(360);
  });
});
