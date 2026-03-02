import {
  AGENT_STYLES,
  DEFAULT_SEATS_PER_TABLE,
  DEFAULT_STARTING_STACK,
  DEFAULT_TIMEOUT_MS,
  type AgentStyle,
  toBool,
  toInt
} from "@poker/shared";

export type OrchestratorConfig = {
  port: number;
  host: string;
  engineUrl: string;
  tableCount: number;
  seatsPerTable: number;
  startingStack: number;
  tickMs: number;
  reserveAgentCount: number;
  timeoutThreshold: number;
  defaultAgentType: "MOCK" | "LLM";
  agentStyleRotation: AgentStyle[];
  decisionTimeoutMs: number;
  autoStart: boolean;
};

const parseStyles = (raw: string | undefined): AgentStyle[] => {
  if (!raw) return ["TIGHT_AGGRESSIVE", "BALANCED", "AGGRESSIVE", "DEFENSIVE", "LOOSE_AGGRESSIVE", "TRICKY"];

  const allowed = new Set<string>(AGENT_STYLES);
  const parsed = raw
    .split(",")
    .map((entry) => entry.trim().toUpperCase())
    .filter((entry): entry is AgentStyle => allowed.has(entry));

  return parsed.length > 0
    ? parsed
    : ["TIGHT_AGGRESSIVE", "BALANCED", "AGGRESSIVE", "DEFENSIVE", "LOOSE_AGGRESSIVE", "TRICKY"];
};

export const loadConfig = (): OrchestratorConfig => ({
  port: toInt(process.env.ORCHESTRATOR_PORT, 4200),
  host: process.env.ORCHESTRATOR_HOST ?? "0.0.0.0",
  engineUrl: process.env.ENGINE_URL ?? "http://localhost:4100",
  tableCount: toInt(process.env.TABLE_COUNT, 1),
  seatsPerTable: toInt(process.env.SEATS_PER_TABLE, DEFAULT_SEATS_PER_TABLE),
  startingStack: toInt(process.env.STARTING_STACK, DEFAULT_STARTING_STACK),
  tickMs: toInt(process.env.ORCHESTRATOR_TICK_MS, 800),
  reserveAgentCount: toInt(process.env.RESERVE_AGENT_COUNT, 2),
  timeoutThreshold: toInt(process.env.AGENT_TIMEOUT_THRESHOLD, 40),
  defaultAgentType:
    process.env.DEFAULT_AGENT_TYPE === "MOCK" ? "MOCK" : "LLM",
  agentStyleRotation: parseStyles(process.env.AGENT_STYLE_ROTATION),
  decisionTimeoutMs: toInt(process.env.TIMEOUT_MS, DEFAULT_TIMEOUT_MS),
  autoStart: toBool(process.env.AUTO_START, false)
});
