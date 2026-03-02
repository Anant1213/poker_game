import { describe, expect, it } from "vitest";
import { buildPotSegments, toPotView } from "../src/poker/sidepots";

describe("side pot calculations", () => {
  it("builds only main pot when stacks are equal", () => {
    const segments = buildPotSegments(
      new Map([
        [0, 50],
        [1, 50],
        [2, 50]
      ]),
      new Set([0, 1, 2])
    );

    expect(segments).toEqual([{ amount: 150, eligibleSeats: [0, 1, 2] }]);
    expect(toPotView(segments)).toEqual({ main: 150, sidePots: [] });
  });

  it("creates one side pot for single short stack", () => {
    const segments = buildPotSegments(
      new Map([
        [0, 20],
        [1, 80],
        [2, 80]
      ]),
      new Set([0, 1, 2])
    );

    expect(segments).toEqual([
      { amount: 60, eligibleSeats: [0, 1, 2] },
      { amount: 120, eligibleSeats: [1, 2] }
    ]);
  });

  it("excludes folded players from eligibility while keeping their chips", () => {
    const segments = buildPotSegments(
      new Map([
        [0, 40],
        [1, 90],
        [2, 90],
        [3, 90]
      ]),
      new Set([1, 2, 3])
    );

    expect(segments[0]).toEqual({ amount: 160, eligibleSeats: [1, 2, 3] });
    expect(segments[1]).toEqual({ amount: 150, eligibleSeats: [1, 2, 3] });
  });
});
