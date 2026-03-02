import { DEFAULT_TIMEOUT_MS, toInt } from "@poker/shared";

export type AgentRunnerConfig = {
  port: number;
  host: string;
  ollamaUrl: string;
  ollamaModel: string;
  ollamaModelFallbacks: string[];
  defaultAgentType: "MOCK" | "LLM";
  defaultTimeoutMs: number;
};

const parseModels = (raw: string | undefined, fallback: string[]): string[] => {
  if (!raw) return fallback;
  const models = raw
    .split(",")
    .map((model) => model.trim())
    .filter(Boolean);
  return models.length > 0 ? models : fallback;
};

export const loadConfig = (): AgentRunnerConfig => ({
  port: toInt(process.env.AGENT_RUNNER_PORT, 4300),
  host: process.env.AGENT_RUNNER_HOST ?? "0.0.0.0",
  ollamaUrl: process.env.OLLAMA_URL ?? "http://localhost:11434",
  ollamaModel: process.env.OLLAMA_MODEL ?? "llama3:latest",
  ollamaModelFallbacks: parseModels(process.env.OLLAMA_MODEL_FALLBACKS, [
    "deepseek-r1:8b",
    "openhermes:latest",
    "codeqwen:latest",
    "deepseek-v3.1:671b-cloud"
  ]),
  defaultAgentType:
    process.env.DEFAULT_AGENT_TYPE === "MOCK" ? "MOCK" : "LLM",
  defaultTimeoutMs: toInt(process.env.TIMEOUT_MS, DEFAULT_TIMEOUT_MS)
});
