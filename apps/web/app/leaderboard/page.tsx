"use client";

import { useQuery } from "@tanstack/react-query";
import { Card, CardContent, CardHeader, CardTitle } from "@poker/ui";
import { apiGet } from "@/lib/api";

type LeaderRow = {
  agentId: string;
  name: string;
  type: "MOCK" | "LLM";
  handsPlayed: number;
  bbPer100: number;
  winRate: number;
  aggression: number;
  invalidActions: number;
  timeouts: number;
};

export default function LeaderboardPage() {
  const { data, isLoading } = useQuery({
    queryKey: ["leaderboard"],
    queryFn: () => apiGet<LeaderRow[]>("/api/leaderboard"),
    refetchInterval: 5000
  });

  if (isLoading || !data) {
    return <p className="text-sm text-slate-400">Loading leaderboard...</p>;
  }

  return (
    <Card className="border-slate-700 bg-slate-950/70">
      <CardHeader>
        <CardTitle>Agent Leaderboard</CardTitle>
      </CardHeader>
      <CardContent>
        <div className="overflow-x-auto">
          <table className="min-w-full text-left text-xs text-slate-300">
            <thead className="text-slate-400">
              <tr>
                <th className="p-2">Agent</th>
                <th className="p-2">Type</th>
                <th className="p-2">Hands</th>
                <th className="p-2">BB/100</th>
                <th className="p-2">Winrate</th>
                <th className="p-2">Aggression</th>
                <th className="p-2">Invalid</th>
                <th className="p-2">Timeouts</th>
              </tr>
            </thead>
            <tbody>
              {data.map((row) => (
                <tr key={row.agentId} className="border-t border-slate-800">
                  <td className="p-2">{row.name}</td>
                  <td className="p-2">{row.type}</td>
                  <td className="p-2">{row.handsPlayed}</td>
                  <td className="p-2">{row.bbPer100}</td>
                  <td className="p-2">{(row.winRate * 100).toFixed(2)}%</td>
                  <td className="p-2">{row.aggression.toFixed(2)}</td>
                  <td className="p-2">{row.invalidActions}</td>
                  <td className="p-2">{row.timeouts}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </CardContent>
    </Card>
  );
}
