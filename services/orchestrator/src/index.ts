import path from "node:path";
import dotenv from "dotenv";
import express from "express";
import { sleep, type AgentStyle } from "@poker/shared";
import { loadConfig } from "./config";
import { logger } from "./logger";

dotenv.config({ path: path.resolve(process.cwd(), "../../.env") });
dotenv.config();

type TableListItem = {
  tableId: string;
  status: "IDLE" | "IN_HAND" | "ERROR" | string;
  handCount: number;
  players: number;
};

type TableSnapshot = {
  tableId: string;
  players: Array<{ seat: number; agentId: string }>;
};

type LeaderboardRow = {
  agentId: string;
  timeouts: number;
  invalidActions: number;
};

const styleLabel = (style: AgentStyle): string => {
  if (style === "LOOSE_AGGRESSIVE") return "Loose Aggressive";
  if (style === "TIGHT_AGGRESSIVE") return "Tight Aggressive";
  return `${style.slice(0, 1)}${style.slice(1).toLowerCase()}`;
};

const styleDirective = (style: AgentStyle): string => {
  if (style === "AGGRESSIVE") {
    return "Play aggressive: pressure with frequent raises when legal.";
  }
  if (style === "DEFENSIVE") {
    return "Play defensive: tighter calls, stronger fold discipline, fewer marginal raises.";
  }
  if (style === "LOOSE_AGGRESSIVE") {
    return "Play loose-aggressive: enter more pots and drive action with raises.";
  }
  if (style === "TIGHT_AGGRESSIVE") {
    return "Play tight-aggressive: selective hand entry, assertive betting with strength.";
  }
  if (style === "TRICKY") {
    return "Play tricky: mix lines, occasional traps, and selective bluffs.";
  }
  return "Play balanced: solid fundamentals with controlled risk.";
};

const promptForStyle = (style: AgentStyle, reserve: boolean): string =>
  reserve
    ? `You are a backup poker agent. ${styleDirective(style)} Return strict JSON action output only.`
    : `You are an autonomous poker agent. ${styleDirective(style)} Return strict JSON action output only.`;

const jsonHeaders = { "Content-Type": "application/json" };

const run = async () => {
  const config = loadConfig();

  const app = express();
  app.get("/health", (_req, res) => {
    res.json({
      status: "ok",
      uptimeSec: Math.floor(process.uptime()),
      autoStart: config.autoStart,
      tableCount: config.tableCount
    });
  });
  app.listen(config.port, config.host, () => {
    logger.info({ host: config.host, port: config.port }, "orchestrator health server listening");
  });

  const request = async <T>(path: string, init?: RequestInit): Promise<T> => {
    const response = await fetch(`${config.engineUrl}${path}`, init);
    if (!response.ok) {
      const text = await response.text();
      throw new Error(`engine request failed: ${path} ${response.status} ${text}`);
    }
    return (await response.json()) as T;
  };

  const registerAgents = async () => {
    const totalPrimary = config.tableCount * config.seatsPerTable;
    const total = totalPrimary + config.reserveAgentCount;

    for (let i = 0; i < total; i += 1) {
      const isReserve = i >= totalPrimary;
      const id = isReserve ? `reserve-${i - totalPrimary + 1}` : `agent-${i + 1}`;
      const style: AgentStyle = isReserve
        ? "BALANCED"
        : config.agentStyleRotation[i % config.agentStyleRotation.length]!;
      await request("/agents/register", {
        method: "POST",
        headers: jsonHeaders,
        body: JSON.stringify({
          id,
          name: isReserve
            ? `Reserve ${i - totalPrimary + 1} (${styleLabel(style)})`
            : `Agent ${i + 1} (${styleLabel(style)})`,
          type: config.defaultAgentType,
          style,
          prompt: promptForStyle(style, isReserve),
          model: process.env.OLLAMA_MODEL ?? null,
          seed: `seed-${id}`
        })
      });
    }

    logger.info({ total }, "agents registered");
  };

  const ensureTablesAndSeating = async (): Promise<string[]> => {
    const existing = await request<TableListItem[]>("/tables");
    const tableIds = existing.map((table) => table.tableId).slice(0, config.tableCount);

    for (let i = existing.length; i < config.tableCount; i += 1) {
      const created = await request<{ id: string }>("/tables", {
        method: "POST",
        headers: jsonHeaders,
        body: JSON.stringify({
          name: `Arena ${i + 1}`,
          seatsPerTable: config.seatsPerTable
        })
      });
      tableIds.push(created.id);
    }

    let agentCursor = 1;
    for (const tableId of tableIds) {
      for (let seat = 0; seat < config.seatsPerTable; seat += 1) {
        await request(`/tables/${tableId}/seat`, {
          method: "POST",
          headers: jsonHeaders,
          body: JSON.stringify({
            seat,
            agentId: `agent-${agentCursor}`
          })
        });
        agentCursor += 1;
      }
    }

    logger.info({ tableCount: tableIds.length }, "tables ensured and seated");
    return tableIds;
  };

  const reservePool = Array.from(
    { length: config.reserveAgentCount },
    (_, i) => `reserve-${i + 1}`
  );
  const recentlySwapped = new Map<string, number>();

  const maybeSwapUnresponsive = async (tableIds: string[]) => {
    if (reservePool.length === 0) return;

    const leaderboard = await request<LeaderboardRow[]>("/leaderboard");
    const trouble = leaderboard.filter((row) => row.timeouts >= config.timeoutThreshold);
    if (trouble.length === 0) return;

    for (const issue of trouble) {
      const last = recentlySwapped.get(issue.agentId) ?? 0;
      if (Date.now() - last < 60_000) {
        continue;
      }

      const reserveId = reservePool.shift();
      if (!reserveId) return;

      let swapped = false;
      for (const tableId of tableIds) {
        const snapshot = await request<TableSnapshot>(`/tables/${tableId}`);
        const seat = snapshot.players.find((entry) => entry.agentId === issue.agentId);
        if (!seat) continue;

        await request(`/tables/${tableId}/swap-seat`, {
          method: "POST",
          headers: jsonHeaders,
          body: JSON.stringify({
            seat: seat.seat,
            newAgentId: reserveId
          })
        });

        reservePool.push(issue.agentId);
        recentlySwapped.set(issue.agentId, Date.now());
        swapped = true;

        logger.warn(
          {
            tableId,
            seat: seat.seat,
            oldAgent: issue.agentId,
            newAgent: reserveId,
            timeouts: issue.timeouts,
            invalidActions: issue.invalidActions
          },
          "swapped unresponsive agent"
        );
        break;
      }

      if (!swapped) {
        reservePool.push(reserveId);
      }
    }
  };

  await registerAgents();
  const tableIds = await ensureTablesAndSeating();

  while (true) {
    try {
      const tables = await request<TableListItem[]>("/tables");

      if (config.autoStart) {
        for (const table of tables) {
          if (table.status === "IDLE" || table.status === "ERROR") {
            await request(`/tables/${table.tableId}/start-hand`, {
              method: "POST",
              headers: jsonHeaders,
              body: JSON.stringify({})
            });
          }
        }
      }

      await maybeSwapUnresponsive(tableIds);
    } catch (error) {
      logger.error(
        { err: error instanceof Error ? error.message : String(error) },
        "orchestrator tick failed"
      );
    }

    await sleep(config.tickMs);
  }
};

run().catch((error) => {
  logger.error({ err: error }, "orchestrator failed to start");
  process.exit(1);
});
