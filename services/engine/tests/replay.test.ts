import { describe, expect, it } from "vitest";
import { replayHand } from "../src/poker/replay";
import type { PublicEvent } from "@poker/shared";

const baseEvents: PublicEvent[] = [
  {
    handId: "h1",
    tableId: "t1",
    eventIndex: 0,
    type: "HAND_STARTED",
    ts: "2026-03-02T00:00:00.000Z",
    payload: {
      buttonSeat: 0,
      seats: [
        { seat: 0, stack: 200 },
        { seat: 1, stack: 200 }
      ]
    }
  },
  {
    handId: "h1",
    tableId: "t1",
    eventIndex: 1,
    type: "BLINDS_POSTED",
    ts: "2026-03-02T00:00:00.001Z",
    payload: {
      posts: [
        { seat: 0, amount: 1 },
        { seat: 1, amount: 2 }
      ]
    }
  },
  {
    handId: "h1",
    tableId: "t1",
    eventIndex: 2,
    type: "ACTION_TAKEN",
    ts: "2026-03-02T00:00:00.002Z",
    payload: {
      seat: 0,
      action: "CALL",
      amount: 2,
      paid: 1
    }
  },
  {
    handId: "h1",
    tableId: "t1",
    eventIndex: 3,
    type: "STREET_DEALT",
    ts: "2026-03-02T00:00:00.003Z",
    payload: {
      street: "FLOP",
      cards: ["Ah", "Kd", "7c"]
    }
  },
  {
    handId: "h1",
    tableId: "t1",
    eventIndex: 4,
    type: "POT_AWARDED",
    ts: "2026-03-02T00:00:00.004Z",
    payload: {
      awards: [{ seat: 0, amount: 4 }]
    }
  },
  {
    handId: "h1",
    tableId: "t1",
    eventIndex: 5,
    type: "HAND_ENDED",
    ts: "2026-03-02T00:00:00.005Z",
    payload: {}
  }
];

describe("event replay", () => {
  it("rebuilds deterministic final state", () => {
    const a = replayHand(baseEvents);
    const b = replayHand(baseEvents);
    expect(a).toEqual(b);
  });

  it("supports replay at an intermediate event index", () => {
    const state = replayHand(baseEvents, 2);
    expect(state?.street).toBe("PREFLOP");
    expect(state?.communityCards).toEqual([]);
    expect(state?.actionLog.length).toBe(1);
    expect(state?.ended).toBe(false);
  });

  it("applies street and payout transitions", () => {
    const state = replayHand(baseEvents);
    expect(state?.street).toBe("FLOP");
    expect(state?.communityCards).toEqual(["Ah", "Kd", "7c"]);
    expect(state?.winners).toEqual([{ seat: 0, amount: 4 }]);
    expect(state?.ended).toBe(true);
  });
});
