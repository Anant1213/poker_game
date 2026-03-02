import {
  DEFAULT_BIG_BLIND,
  DEFAULT_SEATS_PER_TABLE,
  DEFAULT_SMALL_BLIND,
  DEFAULT_STARTING_STACK,
  DEFAULT_TIMEOUT_MS,
  toInt
} from "@poker/shared";

export type EngineServiceConfig = {
  port: number;
  host: string;
  timeoutMs: number;
  seatsPerTable: number;
  startingStack: number;
  smallBlind: number;
  bigBlind: number;
  agentRunnerUrl: string;
  adminToken: string;
};

export const loadConfig = (): EngineServiceConfig => {
  const smallBlind = toInt(process.env.SMALL_BLIND, DEFAULT_SMALL_BLIND);
  const bigBlind = toInt(process.env.BIG_BLIND, DEFAULT_BIG_BLIND);

  if (smallBlind >= bigBlind) {
    throw new Error("SMALL_BLIND must be less than BIG_BLIND");
  }

  return {
    port: toInt(process.env.ENGINE_PORT, 4100),
    host: process.env.ENGINE_HOST ?? "0.0.0.0",
    timeoutMs: toInt(process.env.TIMEOUT_MS, DEFAULT_TIMEOUT_MS),
    seatsPerTable: toInt(process.env.SEATS_PER_TABLE, DEFAULT_SEATS_PER_TABLE),
    startingStack: toInt(process.env.STARTING_STACK, DEFAULT_STARTING_STACK),
    smallBlind,
    bigBlind,
    agentRunnerUrl: process.env.AGENT_RUNNER_URL ?? "http://localhost:4300",
    adminToken: process.env.ADMIN_TOKEN ?? ""
  };
};
