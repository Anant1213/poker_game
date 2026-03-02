import { describe, expect, it } from "vitest";
import {
  computeLegalActionContext,
  deterministicFallbackAction,
  isActionLegal
} from "../src/poker/legal";

describe("min-raise and legal actions", () => {
  it("uses BB as minimum open bet when no current bet", () => {
    const legal = computeLegalActionContext(
      { stack: 100, roundContribution: 0 },
      0,
      2,
      2
    );

    expect(legal.minRaiseTo).toBe(2);
    expect(legal.maxRaiseTo).toBe(100);
    expect(legal.legalActions).toEqual(["FOLD", "CHECK", "RAISE"]);
  });

  it("uses last full raise size to compute min raise to", () => {
    const legal = computeLegalActionContext(
      { stack: 180, roundContribution: 6 },
      10,
      4,
      2
    );

    expect(legal.toCall).toBe(4);
    expect(legal.minRaiseTo).toBe(14);
    expect(legal.maxRaiseTo).toBe(186);
  });

  it("disables raise when max raise is below min raise", () => {
    const legal = computeLegalActionContext(
      { stack: 3, roundContribution: 4 },
      10,
      4,
      2
    );

    expect(legal.minRaiseTo).toBeNull();
    expect(legal.maxRaiseTo).toBeNull();
    expect(legal.legalActions).toEqual(["FOLD", "CALL"]);
  });

  it("validates raise bounds strictly", () => {
    const legal = computeLegalActionContext(
      { stack: 50, roundContribution: 0 },
      6,
      4,
      2
    );

    expect(isActionLegal({ action: "RAISE_TO", amount: 10 }, legal)).toBe(true);
    expect(isActionLegal({ action: "RAISE_TO", amount: 9 }, legal)).toBe(false);
    expect(isActionLegal({ action: "RAISE_TO", amount: 51 }, legal)).toBe(false);
  });

  it("fallback prefers check then call then fold", () => {
    const checkFirst = deterministicFallbackAction({
      toCall: 0,
      currentBet: 0,
      minRaiseTo: null,
      maxRaiseTo: null,
      legalActions: ["FOLD", "CHECK"]
    });

    const callSecond = deterministicFallbackAction({
      toCall: 4,
      currentBet: 8,
      minRaiseTo: null,
      maxRaiseTo: null,
      legalActions: ["FOLD", "CALL"]
    });

    const foldOnly = deterministicFallbackAction({
      toCall: 4,
      currentBet: 8,
      minRaiseTo: null,
      maxRaiseTo: null,
      legalActions: ["FOLD"]
    });

    expect(checkFirst).toEqual({ action: "CHECK" });
    expect(callSecond).toEqual({ action: "CALL" });
    expect(foldOnly).toEqual({ action: "FOLD" });
  });
});
