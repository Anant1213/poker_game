import http from "node:http";
import cors from "cors";
import express from "express";
import pinoHttp from "pino-http";
import {
  AGENT_STYLES,
  AgentDecisionRequestSchema,
  AgentDecisionResponseSchema,
  type AgentAction,
  type AgentProfile
} from "@poker/shared";
import { z } from "zod";
import { loadConfig } from "./config";
import { logger } from "./logger";
import { decideWithLlm } from "./agents/llm-agent";
import { decideWithMockAgent } from "./agents/mock-agent";
import { normalizeAgentStyle, stylePromptLine } from "./agents/style";

const RegisterSchema = z
  .object({
    id: z.string().min(1),
    name: z.string().min(1),
    type: z.enum(["MOCK", "LLM"]),
    style: z.enum(AGENT_STYLES).nullable().optional(),
    prompt: z.string().min(1),
    model: z.string().nullable().optional(),
    seed: z.string().min(1)
  })
  .strict();

const toFallback = (legalActions: string[]): AgentAction => {
  if (legalActions.includes("CHECK")) return { action: "CHECK" };
  if (legalActions.includes("CALL")) return { action: "CALL" };
  return { action: "FOLD" };
};

export const createAgentRunnerServer = async () => {
  const config = loadConfig();
  const app = express();
  const server = http.createServer(app);

  const registry = new Map<string, AgentProfile>();

  app.use(cors());
  app.use(express.json({ limit: "1mb" }));
  app.use(
    pinoHttp({
      logger,
      autoLogging: true
    })
  );

  app.get("/health", (_req, res) => {
    res.json({ status: "ok", uptimeSec: Math.floor(process.uptime()) });
  });

  app.get("/health/ollama", async (_req, res) => {
    try {
      const response = await fetch(`${config.ollamaUrl}/api/tags`);
      if (!response.ok) {
        res.status(502).json({
          status: "down",
          ollamaUrl: config.ollamaUrl,
          error: `ollama_http_${response.status}`
        });
        return;
      }
      const body = (await response.json()) as {
        models?: Array<{ name?: string }>;
      };
      const installed = (body.models ?? [])
        .map((model) => model.name)
        .filter((name): name is string => !!name);
      res.json({
        status: "ok",
        ollamaUrl: config.ollamaUrl,
        installedModels: installed,
        configuredPrimary: config.ollamaModel,
        configuredFallbacks: config.ollamaModelFallbacks
      });
    } catch (error) {
      res.status(502).json({
        status: "down",
        ollamaUrl: config.ollamaUrl,
        error: error instanceof Error ? error.message : "ollama_unreachable"
      });
    }
  });

  app.post("/agents/register", (req, res) => {
    const parsed = RegisterSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.flatten() });
      return;
    }

    const profile: AgentProfile = {
      ...parsed.data,
      model: parsed.data.model ?? config.ollamaModel
    };
    registry.set(profile.id, profile);

    res.json({ ok: true, profile });
  });

  app.get("/agents", (_req, res) => {
    res.json([...registry.values()]);
  });

  app.post("/act", async (req, res) => {
    const requestParsed = AgentDecisionRequestSchema.safeParse(req.body);
    if (!requestParsed.success) {
      res.status(400).json({ error: requestParsed.error.flatten() });
      return;
    }

    const started = Date.now();
    const request = requestParsed.data;

    const profile =
      registry.get(request.agentId) ?? {
        id: request.agentId,
        name: request.agentId,
        type: config.defaultAgentType,
        style: "BALANCED",
        prompt: "Play tight-aggressive and return strict JSON only.",
        model: config.ollamaModel,
        seed: `seed-${request.agentId}`
      };

    const style = normalizeAgentStyle(profile.style);
    const systemPrompt = [stylePromptLine(style), profile.prompt].join("\n");

    let action: AgentAction | null = null;
    let reason: string | undefined;
    let invalid = false;
    let timedOut = false;

    if (profile.type === "LLM") {
      const modelOrder = [
        profile.model ?? config.ollamaModel,
        ...config.ollamaModelFallbacks
      ];
      const llm = await decideWithLlm({
        ollamaUrl: config.ollamaUrl,
        models: modelOrder,
        systemPrompt,
        observation: request.observation,
        timeoutMs: request.timeoutMs
      });

      action = llm.action;
      reason = llm.reason;

      if (!action) {
        const infraFailure =
          (reason?.startsWith("ollama_") ?? false) ||
          (reason?.includes("fetch") ?? false) ||
          reason === "llm_error";

        if (infraFailure) {
          action = decideWithMockAgent({
            agentId: profile.id,
            seed: profile.seed,
            style,
            observation: request.observation
          });
          invalid = false;
          reason = "llm_unavailable_mock_fallback";
        } else {
          invalid = true;
          reason = reason ?? "llm_non_json";
        }
      }
    } else {
      action = decideWithMockAgent({
        agentId: profile.id,
        seed: profile.seed,
        style,
        observation: request.observation
      });
    }

    if (Date.now() - started > request.timeoutMs) {
      timedOut = true;
      invalid = true;
      reason = "agent_timeout";
      action = toFallback(request.observation.legalActions);
    }

    const response = AgentDecisionResponseSchema.parse({
      ok: !!action && !invalid,
      action: invalid ? undefined : action,
      reason,
      timedOut,
      invalid,
      latencyMs: Date.now() - started
    });

    res.json(response);
  });

  const start = (): Promise<void> =>
    new Promise((resolve) => {
      server.listen(config.port, config.host, () => {
        logger.info(
          { host: config.host, port: config.port },
          "agent-runner listening"
        );
        resolve();
      });
    });

  const close = async (): Promise<void> => {
    await new Promise<void>((resolve, reject) => {
      server.close((error) => {
        if (error) {
          reject(error);
          return;
        }
        resolve();
      });
    });
  };

  return {
    app,
    server,
    start,
    close
  } as {
    app: express.Express;
    server: http.Server;
    start: () => Promise<void>;
    close: () => Promise<void>;
  };
};
