import { describe, expect, it } from "vitest";
import { evaluatePlayers, findWinningSeats } from "../src/poker/evaluator";

describe("showdown evaluator", () => {
  it("detects higher pair winner", () => {
    const community = ["2h", "7d", "Jc", "9s", "3c"] as const;
    const evaluated = evaluatePlayers(
      [
        { seat: 0, holeCards: ["As", "Ad"] },
        { seat: 1, holeCards: ["Ks", "Kd"] }
      ],
      [...community]
    );

    const winners = findWinningSeats(evaluated, [0, 1]);
    expect(winners).toEqual([0]);
  });

  it("detects split pot on identical board straight", () => {
    const community = ["Ah", "Kh", "Qd", "Jc", "Ts"] as const;
    const evaluated = evaluatePlayers(
      [
        { seat: 0, holeCards: ["2c", "2d"] },
        { seat: 1, holeCards: ["3c", "3d"] }
      ],
      [...community]
    );

    const winners = findWinningSeats(evaluated, [0, 1]);
    expect(winners).toEqual([0, 1]);
  });
});
