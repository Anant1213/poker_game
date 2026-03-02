"use client";

import Link from "next/link";
import { motion } from "framer-motion";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Card, CardContent, CardHeader, CardTitle, Button } from "@poker/ui";
import { apiBase, apiGet } from "@/lib/api";

type LobbyTable = {
  tableId: string;
  name: string;
  status: string;
  handCount: number;
  players: number;
  avgPot: number;
  handsPerMin: number;
  smallBlind: number;
  bigBlind: number;
};

export default function LobbyPage() {
  const queryClient = useQueryClient();
  const { data, isLoading, error } = useQuery({
    queryKey: ["tables"],
    queryFn: () => apiGet<LobbyTable[]>("/api/tables"),
    refetchInterval: 2000
  });

  const startTable = useMutation({
    mutationFn: async (tableId: string) => {
      const response = await fetch(`${apiBase}/api/tables/${tableId}/start-hand`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({})
      });
      if (!response.ok) {
        throw new Error(`start table failed: ${response.status}`);
      }
      return response.json();
    },
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: ["tables"] });
    }
  });

  if (isLoading) {
    return <p className="text-sm text-slate-400">Loading tables...</p>;
  }

  if (error) {
    return <p className="text-sm text-rose-300">Failed to load lobby.</p>;
  }

  return (
    <div className="space-y-4">
      <Card className="border-slate-700 bg-slate-950/70">
        <CardContent className="flex flex-col gap-2 pt-5 text-sm text-slate-300 md:flex-row md:items-center md:justify-between">
          <div>
            <p className="text-xs uppercase tracking-[0.14em] text-slate-400">Control Center</p>
            <p className="font-medium text-slate-100">
              Select a table and click Start to begin a new hand.
            </p>
          </div>
          <p className="text-xs text-slate-400">
            Hands run autonomously until completion once started.
          </p>
        </CardContent>
      </Card>
      <div className="grid gap-4 md:grid-cols-2">
        {(data ?? []).map((table, idx) => (
          <motion.div
            key={table.tableId}
            initial={{ opacity: 0, y: 8 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ delay: idx * 0.04 }}
          >
            <Card className="border-slate-700 bg-slate-950/70 shadow-[0_0_0_1px_rgba(15,23,42,0.8),0_8px_24px_rgba(2,6,23,0.45)]">
              <CardHeader>
                <CardTitle className="flex items-center justify-between text-base">
                  <span>{table.name}</span>
                  <span className="text-xs font-normal uppercase text-cyan-300">
                    {table.status}
                  </span>
                </CardTitle>
              </CardHeader>
              <CardContent className="space-y-3 text-sm text-slate-300">
                <div className="grid grid-cols-2 gap-2 text-xs">
                  <p className="rounded border border-slate-800 bg-slate-900/70 px-2 py-1">
                    Table: {table.tableId.slice(0, 12)}
                  </p>
                  <p className="rounded border border-slate-800 bg-slate-900/70 px-2 py-1">
                    Players: {table.players}
                  </p>
                  <p className="rounded border border-slate-800 bg-slate-900/70 px-2 py-1">
                    Hands: {table.handCount}
                  </p>
                  <p className="rounded border border-slate-800 bg-slate-900/70 px-2 py-1">
                    Blinds: {table.smallBlind}/{table.bigBlind}
                  </p>
                  <p className="rounded border border-slate-800 bg-slate-900/70 px-2 py-1">
                    Avg Pot: {table.avgPot.toFixed(1)}
                  </p>
                  <p className="rounded border border-slate-800 bg-slate-900/70 px-2 py-1">
                    Hands/min: {table.handsPerMin.toFixed(2)}
                  </p>
                </div>
                <div className="flex gap-2">
                  <Button
                    size="sm"
                    onClick={() => startTable.mutate(table.tableId)}
                    disabled={
                      table.status === "IN_HAND" ||
                      (startTable.isPending && startTable.variables === table.tableId)
                    }
                  >
                    {table.status === "IN_HAND" ? "Running" : "Start"}
                  </Button>
                  <Link href={`/table/${table.tableId}`}>
                    <Button size="sm">Watch Live</Button>
                  </Link>
                  <Link href={`/table/${table.tableId}/hands`}>
                    <Button size="sm" variant="outline">
                      Hand History
                    </Button>
                  </Link>
                </div>
              </CardContent>
            </Card>
          </motion.div>
        ))}
      </div>
    </div>
  );
}
