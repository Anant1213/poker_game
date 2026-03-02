"use client";

import { useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Card, CardContent, CardHeader, CardTitle, Button } from "@poker/ui";
import { apiGet } from "@/lib/api";

type HandDetail = {
  handId: string;
  tableId: string;
  handNumber: number;
  events: Array<{ eventIndex: number; type: string }>;
};

type ReplayState = {
  street: string;
  pot: number;
  communityCards: string[];
  seats: Array<{ seat: number; stack: number; status: string; lastAction?: string }>;
  winners: Array<{ seat: number; amount: number }>;
  ended: boolean;
};

export const HandReplay = ({ handId }: { handId: string }) => {
  const [eventIndex, setEventIndex] = useState<number | null>(null);

  const { data: hand } = useQuery({
    queryKey: ["hand", handId],
    queryFn: () => apiGet<HandDetail>(`/api/hands/${handId}`)
  });

  const maxEvent = hand?.events.length ? hand.events.length - 1 : 0;
  const currentIndex = useMemo(() => {
    if (eventIndex === null) return maxEvent;
    return eventIndex;
  }, [eventIndex, maxEvent]);

  const { data: replay, isLoading } = useQuery({
    queryKey: ["replay", handId, currentIndex],
    queryFn: () => apiGet<ReplayState>(`/api/hands/${handId}/replay?eventIndex=${currentIndex}`),
    enabled: hand !== undefined
  });

  if (!hand || isLoading || !replay) {
    return <p className="text-sm text-slate-400">Loading replay...</p>;
  }

  return (
    <div className="space-y-4">
      <Card className="border-slate-700 bg-slate-950/70">
        <CardHeader>
          <CardTitle>
            Hand #{hand.handNumber} Replay ({hand.handId.slice(0, 12)})
          </CardTitle>
        </CardHeader>
        <CardContent className="space-y-4 text-sm text-slate-300">
          <div className="space-y-1">
            <p>Street: {replay.street}</p>
            <p>Pot: {replay.pot}</p>
            <p>Community: {replay.communityCards.join(" ") || "-"}</p>
            <p>Ended: {String(replay.ended)}</p>
          </div>

          <input
            type="range"
            min={0}
            max={maxEvent}
            value={currentIndex}
            onChange={(event) => setEventIndex(Number(event.target.value))}
            className="w-full"
          />
          <p className="text-xs text-slate-500">Event index: {currentIndex}</p>
          <div className="flex gap-2">
            <Button
              size="sm"
              variant="outline"
              disabled={currentIndex <= 0}
              onClick={() => setEventIndex(Math.max(0, currentIndex - 1))}
            >
              Step Back
            </Button>
            <Button
              size="sm"
              variant="outline"
              disabled={currentIndex >= maxEvent}
              onClick={() => setEventIndex(Math.min(maxEvent, currentIndex + 1))}
            >
              Step Forward
            </Button>
          </div>

          <div className="grid gap-2 md:grid-cols-2">
            {replay.seats.map((seat) => (
              <div
                key={seat.seat}
                className="rounded-md border border-slate-800 bg-slate-900 p-2 text-xs"
              >
                <p>Seat {seat.seat}</p>
                <p>Stack: {seat.stack}</p>
                <p>Status: {seat.status}</p>
                <p>Last action: {seat.lastAction ?? "-"}</p>
              </div>
            ))}
          </div>

          <div className="rounded-md border border-slate-800 bg-slate-900 p-3 text-xs">
            Winners: {replay.winners.length ? JSON.stringify(replay.winners) : "-"}
          </div>
        </CardContent>
      </Card>
    </div>
  );
};
