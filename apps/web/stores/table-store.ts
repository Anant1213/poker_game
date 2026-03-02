import { create } from "zustand";
import type { PublicEvent } from "@poker/shared";

type PlayerView = {
  seat: number;
  agentId: string;
  agentName: string;
  stack: number;
  state: "ACTIVE" | "FOLDED" | "ALL_IN";
  lastAction: string | null;
};

export type TableSnapshot = {
  tableId: string;
  status: "IDLE" | "IN_HAND" | "ERROR";
  handCount: number;
  smallBlind: number;
  bigBlind: number;
  buttonSeat: number | null;
  activeSeat: number | null;
  handId: string | null;
  street: "PREFLOP" | "FLOP" | "TURN" | "RIVER" | null;
  pot: number;
  communityCards: string[];
  players: PlayerView[];
  actionLog: Array<{ seat: number; action: string; amount?: number }>;
};

type TableStore = {
  snapshots: Record<string, TableSnapshot | undefined>;
  events: Record<string, PublicEvent[]>;
  setSnapshot: (tableId: string, snapshot: TableSnapshot) => void;
  pushEvent: (tableId: string, event: PublicEvent) => void;
  clearTable: (tableId: string) => void;
};

export const useTableStore = create<TableStore>((set) => ({
  snapshots: {},
  events: {},
  setSnapshot: (tableId, snapshot) =>
    set((state) => ({
      snapshots: {
        ...state.snapshots,
        [tableId]: snapshot
      }
    })),
  pushEvent: (tableId, event) =>
    set((state) => {
      const current = state.events[tableId] ?? [];
      const next = [...current, event].slice(-300);
      return {
        events: {
          ...state.events,
          [tableId]: next
        }
      };
    }),
  clearTable: (tableId) =>
    set((state) => ({
      snapshots: {
        ...state.snapshots,
        [tableId]: undefined
      },
      events: {
        ...state.events,
        [tableId]: []
      }
    }))
}));
