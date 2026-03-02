"use client";

import Link from "next/link";
import { motion } from "framer-motion";
import { useEffect, useMemo } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Card, CardContent, CardHeader, CardTitle, Button } from "@poker/ui";
import type { PublicEvent } from "@poker/shared";
import { apiBase, apiGet } from "@/lib/api";
import { getSocket } from "@/lib/socket";
import { useTableStore, type TableSnapshot } from "@/stores/table-store";
import { CardChip } from "./card-chip";
import { SeatPanel } from "./seat-panel";
import { ChipBadge } from "./chip-badge";

type EventTone = "info" | "action" | "result";

type EventExplanation = {
  title: string;
  detail: string;
  tone: EventTone;
};

type ShowdownSeat = {
  holeCards: [string, string];
  handName: string;
};

const seatPosition = (seat: number): string => {
  const positions = [
    "left-1/2 top-28 -translate-x-1/2",
    "right-2 top-[34%]",
    "right-2 bottom-[22%]",
    "left-1/2 bottom-3 -translate-x-1/2",
    "left-2 bottom-[22%]",
    "left-2 top-[34%]"
  ];
  return positions[seat] ?? "left-1/2 top-1/2";
};

const streetLabel = (street: string | null | undefined): string => {
  if (street === "FLOP") return "Flop";
  if (street === "TURN") return "Turn";
  if (street === "RIVER") return "River";
  return "Preflop";
};

const prettyAction = (action: string, amount?: number): string => {
  if (action === "FOLD") return "Folded";
  if (action === "CHECK") return "Checked";
  if (action === "CALL") return amount !== undefined ? `Called ${amount}` : "Called";
  if (action === "RAISE_TO") return amount !== undefined ? `Raised to ${amount}` : "Raised";
  if (action === "POST_SB") {
    return amount !== undefined ? `Posted small blind ${amount}` : "Posted small blind";
  }
  if (action === "POST_BB") {
    return amount !== undefined ? `Posted big blind ${amount}` : "Posted big blind";
  }
  return action;
};

const getEventAmount = (event: PublicEvent): number | undefined => {
  const amount = event.payload.amount;
  return typeof amount === "number" ? amount : undefined;
};

const readableOptions = (legalActions: string[] | undefined): string => {
  if (!legalActions || legalActions.length === 0) return "none";
  return legalActions
    .map((action) => {
      if (action === "FOLD") return "Fold";
      if (action === "CHECK") return "Check";
      if (action === "CALL") return "Call";
      if (action === "RAISE") return "Raise";
      return action;
    })
    .join(" / ");
};

const eventToneClass = (tone: EventTone): string => {
  if (tone === "action") return "border-cyan-400/40 bg-cyan-500/10";
  if (tone === "result") return "border-emerald-400/40 bg-emerald-500/10";
  return "border-slate-700 bg-slate-900";
};

const explainEvent = (
  event: PublicEvent,
  getSeatLabel: (seat: number) => string
): EventExplanation => {
  if (event.type === "HAND_STARTED") {
    return {
      title: `Hand #${String(event.payload.handNumber)} started`,
      detail: "Cards are dealt and betting opens after blinds.",
      tone: "info"
    };
  }

  if (event.type === "BLINDS_POSTED") {
    const posts = event.payload.posts as Array<{ seat: number; amount: number }> | undefined;
    if (!posts || posts.length === 0) {
      return {
        title: "Blinds posted",
        detail: "Forced opening bets were placed.",
        tone: "info"
      };
    }

    return {
      title: "Blinds posted",
      detail: posts
        .map((post) => `${getSeatLabel(post.seat)} posted ${post.amount}`)
        .join(" | "),
      tone: "info"
    };
  }

  if (event.type === "ACTION_REQUESTED") {
    const seat = Number(event.payload.seat);
    const toCall = Number(event.payload.toCall ?? 0);
    const legalActions = event.payload.legalActions as string[] | undefined;

    if (toCall === 0) {
      return {
        title: `${getSeatLabel(seat)} to act`,
        detail: `No chips needed to continue. Available moves: ${readableOptions(legalActions)}.`,
        tone: "action"
      };
    }

    return {
      title: `${getSeatLabel(seat)} to act`,
      detail: `Needs ${toCall} chips to continue. Available moves: ${readableOptions(legalActions)}.`,
      tone: "action"
    };
  }

  if (event.type === "ACTION_TAKEN") {
    const seat = Number(event.payload.seat);
    const action = String(event.payload.action);
    const amount = getEventAmount(event);

    let detail = "Move applied.";
    if (action === "FOLD") detail = "Agent left this hand and cannot win this pot.";
    if (action === "CHECK") detail = "Agent stayed in hand without adding chips.";
    if (action === "CALL") detail = "Agent matched the current bet to continue.";
    if (action === "RAISE_TO") {
      detail =
        amount !== undefined
          ? `Agent increased total bet to ${amount} chips.`
          : "Agent increased the betting pressure.";
    }

    return {
      title: `${getSeatLabel(seat)} ${prettyAction(action, amount).toLowerCase()}`,
      detail,
      tone: "action"
    };
  }

  if (event.type === "STREET_DEALT") {
    const street = String(event.payload.street);
    const cards = (event.payload.cards as string[] | undefined)?.join(" ") ?? "-";

    return {
      title: `${streetLabel(street)} dealt: ${cards}`,
      detail:
        street === "FLOP"
          ? "Three community cards are now shared by all players."
          : "One more community card is now shared by all players.",
      tone: "info"
    };
  }

  if (event.type === "SHOWDOWN") {
    const players = event.payload.players as
      | Array<{ seat: number; handName: string }>
      | undefined;

    return {
      title: "Showdown",
      detail:
        players && players.length > 0
          ? players
              .map((player) => `${getSeatLabel(player.seat)}: ${player.handName}`)
              .join(" | ")
          : "Remaining players revealed cards and compared best five-card hands.",
      tone: "result"
    };
  }

  if (event.type === "POT_AWARDED") {
    const awards = event.payload.awards as Array<{ seat: number; amount: number }> | undefined;

    return {
      title: "Pot awarded",
      detail:
        awards && awards.length > 0
          ? awards
              .map((award) => `${getSeatLabel(award.seat)} won ${award.amount} chips`)
              .join(" | ")
          : "Pot was distributed.",
      tone: "result"
    };
  }

  if (event.type === "HAND_ENDED") {
    return {
      title: "Hand ended",
      detail: "Stacks updated. Start the next hand when ready.",
      tone: "result"
    };
  }

  return {
    title: event.type,
    detail: "Event recorded.",
    tone: "info"
  };
};

export const LiveTable = ({ tableId }: { tableId: string }) => {
  const { data } = useQuery({
    queryKey: ["table", tableId],
    queryFn: () => apiGet<TableSnapshot>(`/api/tables/${tableId}`),
    refetchInterval: 3000
  });

  const queryClient = useQueryClient();
  const snapshot = useTableStore((state) => state.snapshots[tableId]);
  const events = useTableStore((state) => state.events[tableId]);
  const setSnapshot = useTableStore((state) => state.setSnapshot);
  const pushEvent = useTableStore((state) => state.pushEvent);

  const startHand = useMutation({
    mutationFn: async () => {
      const response = await fetch(`${apiBase}/api/tables/${tableId}/start-hand`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({})
      });
      if (!response.ok) {
        throw new Error(`start hand failed: ${response.status}`);
      }
      return response.json();
    },
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: ["table", tableId] });
      await queryClient.invalidateQueries({ queryKey: ["tables"] });
    }
  });

  useEffect(() => {
    if (data) {
      setSnapshot(tableId, data);
    }
  }, [data, setSnapshot, tableId]);

  useEffect(() => {
    const socket = getSocket();
    const onSnapshot = (incoming: TableSnapshot) => {
      if (incoming.tableId !== tableId) return;
      setSnapshot(tableId, incoming);
    };
    const onEvent = (event: PublicEvent) => {
      if (event.tableId !== tableId) return;
      pushEvent(tableId, event);
    };

    socket.emit("subscribe_table", tableId);
    socket.on("table_snapshot", onSnapshot);
    socket.on("table_event", onEvent);

    return () => {
      socket.emit("unsubscribe_table", tableId);
      socket.off("table_snapshot", onSnapshot);
      socket.off("table_event", onEvent);
    };
  }, [pushEvent, setSnapshot, tableId]);

  const view = snapshot ?? data;

  const handFocusId = useMemo(() => {
    if (view?.handId) return view.handId;
    const latest = events?.[events.length - 1];
    return latest?.handId ?? null;
  }, [events, view?.handId]);

  const getSeatLabel = (seat: number): string => {
    const player = view?.players.find((entry) => entry.seat === seat);
    if (!player) return `Seat ${seat}`;
    return `Seat ${seat} (${player.agentName})`;
  };

  const timelineEvents = useMemo(() => {
    const source = events ?? [];
    const relevant = handFocusId
      ? source.filter((event) => event.handId === handFocusId)
      : source;
    return relevant.slice(-80);
  }, [events, handFocusId]);

  const showdownBySeat = useMemo(() => {
    const bySeat = new Map<number, ShowdownSeat>();
    if (!events || !handFocusId) return bySeat;

    for (let i = events.length - 1; i >= 0; i -= 1) {
      const event = events[i]!;
      if (event.handId !== handFocusId) continue;
      if (event.type !== "SHOWDOWN") continue;

      const players = event.payload.players as
        | Array<{ seat: number; holeCards: [string, string]; handName: string }>
        | undefined;
      for (const player of players ?? []) {
        bySeat.set(player.seat, {
          holeCards: player.holeCards,
          handName: player.handName
        });
      }
      break;
    }

    return bySeat;
  }, [events, handFocusId]);

  const activePlayer = useMemo(
    () => view?.players.find((player) => player.seat === view.activeSeat),
    [view]
  );

  const latestHandEvent = useMemo(() => {
    if (!events || !handFocusId) return null;
    for (let i = events.length - 1; i >= 0; i -= 1) {
      const event = events[i]!;
      if (event.handId === handFocusId) {
        return event;
      }
    }
    return null;
  }, [events, handFocusId]);

  const currentDecisionEvent =
    latestHandEvent && latestHandEvent.type === "ACTION_REQUESTED"
      ? latestHandEvent
      : null;

  const currentDecision = useMemo(() => {
    if (!currentDecisionEvent) return null;
    return {
      seat: Number(currentDecisionEvent.payload.seat),
      toCall: Number(currentDecisionEvent.payload.toCall ?? 0),
      legalActions: (currentDecisionEvent.payload.legalActions as string[] | undefined) ?? []
    };
  }, [currentDecisionEvent]);

  const latestImportantEvent = useMemo(() => {
    if (!events || !handFocusId) return null;
    for (let i = events.length - 1; i >= 0; i -= 1) {
      const event = events[i]!;
      if (event.handId !== handFocusId) continue;
      if (event.type !== "ACTION_REQUESTED") return event;
    }
    return null;
  }, [events, handFocusId]);

  const latestExplanation = latestImportantEvent
    ? explainEvent(latestImportantEvent, getSeatLabel)
    : null;

  if (!view) {
    return <p className="text-sm text-slate-400">Loading table...</p>;
  }

  return (
    <div className="grid gap-4 xl:grid-cols-[minmax(0,1fr)_390px]">
      <Card className="relative overflow-hidden border-slate-700 bg-slate-950/75">
        <CardContent className="relative h-[680px] p-4 sm:h-[760px]">
          <div className="absolute inset-4 rounded-3xl border border-slate-800 bg-slate-950/65" />
          <div className="absolute inset-6 rounded-[45%] border border-emerald-400/25 bg-gradient-to-br from-emerald-700/30 to-emerald-950/70" />

          <div className="absolute left-1/2 top-4 z-30 w-[95%] -translate-x-1/2 rounded-2xl border border-slate-700 bg-slate-950/90 p-3 text-xs text-slate-200 backdrop-blur">
            <div className="grid gap-2 sm:grid-cols-4">
              <div className="rounded-lg border border-slate-700 bg-slate-900/70 px-2 py-1.5">
                <p className="text-[10px] uppercase tracking-[0.12em] text-slate-400">Status</p>
                <p className="mt-0.5 font-semibold text-cyan-300">
                  {view.status === "IN_HAND"
                    ? `${streetLabel(view.street)} in progress`
                    : "Waiting for start"}
                </p>
              </div>
              <div className="rounded-lg border border-slate-700 bg-slate-900/70 px-2 py-1.5">
                <p className="text-[10px] uppercase tracking-[0.12em] text-slate-400">Pot</p>
                <p className="mt-0.5"><ChipBadge value={view.pot} className="text-sm" /></p>
              </div>
              <div className="rounded-lg border border-slate-700 bg-slate-900/70 px-2 py-1.5">
                <p className="text-[10px] uppercase tracking-[0.12em] text-slate-400">Hand</p>
                <p className="mt-0.5 font-semibold text-slate-100">#{view.handCount}</p>
              </div>
              <div className="rounded-lg border border-slate-700 bg-slate-900/70 px-2 py-1.5">
                <p className="text-[10px] uppercase tracking-[0.12em] text-slate-400">Blinds</p>
                <p className="mt-0.5 font-semibold text-slate-100">
                  {view.smallBlind}/{view.bigBlind}
                </p>
              </div>
            </div>
            <p className="mt-2 text-slate-300">
              {activePlayer
                ? `${getSeatLabel(activePlayer.seat)} is acting now.`
                : "No player is currently acting."}
            </p>
            <p className="mt-1 text-slate-400">
              {latestExplanation
                ? `${latestExplanation.title}: ${latestExplanation.detail}`
                : "Waiting for hand events."}
            </p>
          </div>

          {view.players.map((player) => {
            const showdown = showdownBySeat.get(player.seat);
            return (
              <div key={player.seat} className={`absolute ${seatPosition(player.seat)} z-20`}>
                <SeatPanel
                  seat={player.seat}
                  name={player.agentName}
                  stack={player.stack}
                  state={player.state}
                  lastAction={player.lastAction ? prettyAction(player.lastAction) : null}
                  active={view.activeSeat === player.seat}
                  thinking={view.activeSeat === player.seat}
                  isButton={view.buttonSeat === player.seat}
                  holeCards={showdown?.holeCards}
                  handName={showdown?.handName}
                />
              </div>
            );
          })}

          <motion.div
            key={view.communityCards.join("-")}
            initial={{ opacity: 0, y: 8 }}
            animate={{ opacity: 1, y: 0 }}
            className="absolute left-1/2 top-1/2 z-20 flex w-full -translate-x-1/2 -translate-y-1/2 flex-col items-center gap-3"
          >
            <p className="rounded-full border border-slate-700 bg-slate-900/90 px-3 py-1 text-xs font-medium text-slate-200">
              {streetLabel(view.street)} board
            </p>
            <div className="flex gap-2">
              {[0, 1, 2, 3, 4].map((index) => (
                <CardChip
                  key={index}
                  card={view.communityCards[index]}
                  concealed={!view.communityCards[index]}
                />
              ))}
            </div>
          </motion.div>
        </CardContent>
      </Card>

      <Card className="border-slate-700 bg-slate-950/75">
        <CardHeader>
          <CardTitle>Action Command Feed</CardTitle>
          <p className="text-xs text-slate-400">
            Table {tableId.slice(0, 8)} | Hand {view.handCount}
          </p>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="rounded-lg border border-slate-800 bg-slate-900/75 p-3 text-xs text-slate-300">
            <p className="text-[11px] font-semibold uppercase tracking-[0.12em] text-slate-400">
              Current decision
            </p>
            {currentDecision ? (
              <>
                <p className="mt-1 text-slate-100">
                  {getSeatLabel(currentDecision.seat)} is choosing a move.
                </p>
                <p className="mt-1 text-slate-300">
                  To continue: {currentDecision.toCall} chips. Options: {readableOptions(currentDecision.legalActions)}.
                </p>
              </>
            ) : (
              <p className="mt-1 text-slate-400">No active decision right now.</p>
            )}
          </div>

          <div className="rounded-lg border border-slate-800 bg-slate-900/75 p-3 text-xs text-slate-300">
            <p className="text-[11px] font-semibold uppercase tracking-[0.12em] text-slate-400">
              Simple move guide
            </p>
            <p className="mt-1"><span className="font-semibold text-slate-100">Check:</span> continue without betting when to-call is 0.</p>
            <p><span className="font-semibold text-slate-100">Call:</span> match the current highest bet.</p>
            <p><span className="font-semibold text-slate-100">Raise:</span> increase the total bet to pressure other players.</p>
            <p><span className="font-semibold text-slate-100">Fold:</span> give up this hand and stop contesting this pot.</p>
          </div>

          <div className="max-h-[335px] space-y-2 overflow-y-auto rounded-md border border-slate-800 bg-slate-900/60 p-3">
            {timelineEvents.length === 0 ? (
              <p className="text-xs text-slate-500">Waiting for events...</p>
            ) : (
              timelineEvents.map((event) => {
                const explanation = explainEvent(event, getSeatLabel);
                return (
                  <div
                    key={`${event.handId}-${event.eventIndex}`}
                    className={`rounded-md border px-2 py-2 text-xs ${eventToneClass(explanation.tone)}`}
                  >
                    <p className="text-[10px] text-slate-400">#{event.eventIndex}</p>
                    <p className="font-medium text-slate-100">{explanation.title}</p>
                    <p className="mt-0.5 text-slate-300">{explanation.detail}</p>
                  </div>
                );
              })
            )}
          </div>

          <div className="grid gap-2 sm:grid-cols-3 xl:grid-cols-1">
            <Button
              variant="default"
              size="sm"
              onClick={() => startHand.mutate()}
              disabled={startHand.isPending || view.status === "IN_HAND"}
            >
              {view.status === "IN_HAND" ? "Running" : "Start Hand"}
            </Button>
            <Link href={`/table/${tableId}/hands`}>
              <Button variant="outline" size="sm" className="w-full">
                Open Hand History
              </Button>
            </Link>
            <Link href="/">
              <Button variant="ghost" size="sm" className="w-full">
                Back to Lobby
              </Button>
            </Link>
          </div>
        </CardContent>
      </Card>
    </div>
  );
};
