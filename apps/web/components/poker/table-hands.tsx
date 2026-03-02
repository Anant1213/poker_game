"use client";

import Link from "next/link";
import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Card, CardContent, CardHeader, CardTitle, Button } from "@poker/ui";
import { apiGet } from "@/lib/api";

type HandListResponse = {
  items: Array<{
    handId: string;
    handNumber: number;
    totalPot: number;
    startedAt: string;
    endedAt: string | null;
    winnerSummary: unknown;
  }>;
  total: number;
  page: number;
  pageSize: number;
};

export const TableHands = ({ tableId }: { tableId: string }) => {
  const [page, setPage] = useState(1);

  const { data, isLoading } = useQuery({
    queryKey: ["table-hands", tableId, page],
    queryFn: () =>
      apiGet<HandListResponse>(`/api/tables/${tableId}/hands?page=${page}&pageSize=20`),
    refetchInterval: 3000
  });

  if (isLoading || !data) {
    return <p className="text-sm text-slate-400">Loading hand history...</p>;
  }

  const totalPages = Math.max(Math.ceil(data.total / data.pageSize), 1);

  return (
    <Card className="border-slate-700 bg-slate-950/70">
      <CardHeader>
        <CardTitle>Table {tableId.slice(0, 12)} Hand History</CardTitle>
      </CardHeader>
      <CardContent className="space-y-3">
        <div className="space-y-2">
          {data.items.map((hand) => (
            <div
              key={hand.handId}
              className="flex flex-col gap-2 rounded-md border border-slate-800 bg-slate-900/70 p-3 text-xs text-slate-300 md:flex-row md:items-center md:justify-between"
            >
              <div className="space-y-1">
                <p className="font-semibold text-slate-100">Hand #{hand.handNumber}</p>
                <p>Pot: {hand.totalPot}</p>
                <p>{new Date(hand.startedAt).toLocaleString()}</p>
              </div>
              <Link href={`/hands/${hand.handId}`}>
                <Button size="sm">Open Replay</Button>
              </Link>
            </div>
          ))}
        </div>
        <div className="flex items-center justify-between">
          <Button
            size="sm"
            variant="outline"
            disabled={page <= 1}
            onClick={() => setPage((prev) => Math.max(prev - 1, 1))}
          >
            Prev
          </Button>
          <p className="text-xs text-slate-400">
            Page {page} / {totalPages}
          </p>
          <Button
            size="sm"
            variant="outline"
            disabled={page >= totalPages}
            onClick={() => setPage((prev) => Math.min(prev + 1, totalPages))}
          >
            Next
          </Button>
        </div>
      </CardContent>
    </Card>
  );
};
