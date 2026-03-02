import type { Card, PublicEvent, Street } from "@poker/shared";

export type ReplaySeatState = {
  seat: number;
  stack: number;
  status: "ACTIVE" | "FOLDED" | "ALL_IN";
  lastAction?: string;
};

export type ReplayState = {
  tableId: string;
  handId: string;
  street: Street;
  communityCards: Card[];
  pot: number;
  buttonSeat: number;
  activeSeat: number | null;
  seats: ReplaySeatState[];
  actionLog: Array<{ seat: number; action: string; amount?: number }>;
  winners: Array<{ seat: number; amount: number }>;
  ended: boolean;
};

const defaultStreet: Street = "PREFLOP";

export const replayHand = (
  events: PublicEvent[],
  eventIndex?: number
): ReplayState | null => {
  if (events.length === 0) {
    return null;
  }

  const maxIndex =
    eventIndex === undefined
      ? Number.POSITIVE_INFINITY
      : Math.max(0, Math.floor(eventIndex));

  let state: ReplayState | null = null;

  for (const event of events) {
    if (event.eventIndex > maxIndex) {
      break;
    }

    if (event.type === "HAND_STARTED") {
      const seats =
        (event.payload.seats as Array<{ seat: number; stack: number }> | undefined) ?? [];
      state = {
        tableId: event.tableId,
        handId: event.handId,
        street: defaultStreet,
        communityCards: [],
        pot: 0,
        buttonSeat: (event.payload.buttonSeat as number) ?? 0,
        activeSeat: null,
        seats: seats.map((entry) => ({
          seat: entry.seat,
          stack: entry.stack,
          status: "ACTIVE"
        })),
        actionLog: [],
        winners: [],
        ended: false
      };
      continue;
    }

    if (!state) {
      continue;
    }

    switch (event.type) {
      case "BLINDS_POSTED": {
        const posts =
          (event.payload.posts as Array<{ seat: number; amount: number }> | undefined) ?? [];
        for (const post of posts) {
          const seatState = state.seats.find((entry) => entry.seat === post.seat);
          if (!seatState) continue;
          seatState.stack = Math.max(0, seatState.stack - post.amount);
        }
        state.pot += posts.reduce((sum, post) => sum + post.amount, 0);
        break;
      }
      case "ACTION_REQUESTED": {
        state.activeSeat = (event.payload.seat as number) ?? null;
        break;
      }
      case "ACTION_TAKEN": {
        const seat = event.payload.seat as number;
        const action = event.payload.action as string;
        const amount = event.payload.amount as number | undefined;
        const paid = event.payload.paid as number | undefined;
        const seatState = state.seats.find((entry) => entry.seat === seat);
        if (!seatState) break;

        seatState.lastAction = action;
        if (action === "FOLD") {
          seatState.status = "FOLDED";
        }
        if (action === "CALL" || action === "RAISE_TO") {
          const chips = paid ?? amount ?? 0;
          seatState.stack = Math.max(0, seatState.stack - chips);
          state.pot += chips;
          if (seatState.stack === 0) {
            seatState.status = "ALL_IN";
          }
        }
        state.actionLog.push({ seat, action, amount });
        break;
      }
      case "STREET_DEALT": {
        state.street = (event.payload.street as Street) ?? state.street;
        const cards = (event.payload.cards as Card[] | undefined) ?? [];
        state.communityCards.push(...cards);
        break;
      }
      case "POT_AWARDED": {
        const awards =
          (event.payload.awards as Array<{ seat: number; amount: number }> | undefined) ?? [];
        for (const award of awards) {
          const seatState = state.seats.find((entry) => entry.seat === award.seat);
          if (!seatState) continue;
          seatState.stack += award.amount;
          state.winners.push({ seat: award.seat, amount: award.amount });
        }
        break;
      }
      case "HAND_ENDED": {
        state.ended = true;
        state.activeSeat = null;
        break;
      }
      default:
        break;
    }
  }

  return state;
};
