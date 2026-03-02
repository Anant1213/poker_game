import { AgentActionSchema, type AgentAction, type Observation } from "@poker/shared";

const extractJson = (content: string): string | null => {
  const trimmed = content.trim();
  if (trimmed.startsWith("{") && trimmed.endsWith("}")) {
    return trimmed;
  }

  const match = trimmed.match(/\{[\s\S]*\}/);
  return match ? match[0] : null;
};

const parseAction = (raw: string): AgentAction | null => {
  const extracted = extractJson(raw);
  if (!extracted) return null;
  try {
    const json = JSON.parse(extracted);
    const parsed = AgentActionSchema.safeParse(json);
    return parsed.success ? parsed.data : null;
  } catch {
    return null;
  }
};

const buildPrompt = (observation: Observation): string => {
  return [
    "Return strict JSON with no extra keys.",
    "Valid outputs:",
    '{"action":"FOLD"}',
    '{"action":"CHECK"}',
    '{"action":"CALL"}',
    '{"action":"RAISE_TO","amount":number}',
    "Never include commentary.",
    `Observation: ${JSON.stringify(observation)}`
  ].join("\n");
};

const callOllamaChat = async (
  ollamaUrl: string,
  model: string,
  systemPrompt: string,
  userPrompt: string,
  signal: AbortSignal
): Promise<string> => {
  const response = await fetch(`${ollamaUrl}/api/chat`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json"
    },
    body: JSON.stringify({
      model,
      format: "json",
      stream: false,
      messages: [
        {
          role: "system",
          content: systemPrompt
        },
        {
          role: "user",
          content: userPrompt
        }
      ]
    }),
    signal
  });

  if (!response.ok) {
    throw new Error(`ollama_http_${response.status}`);
  }

  const body = (await response.json()) as {
    message?: { content?: string };
    response?: string;
  };

  const content = body.message?.content ?? body.response;
  if (!content) {
    throw new Error("ollama_empty_response");
  }

  return content;
};

const runSingleModel = async (input: {
  ollamaUrl: string;
  model: string;
  systemPrompt: string;
  observation: Observation;
  withRemaining: () => AbortSignal;
}): Promise<{ action: AgentAction | null; reason?: string }> => {
  const first = await callOllamaChat(
    input.ollamaUrl,
    input.model,
    input.systemPrompt,
    buildPrompt(input.observation),
    input.withRemaining()
  );

  const parsed = parseAction(first);
  if (parsed) {
    return { action: parsed };
  }

  const repairPrompt = [
    "Repair to valid JSON only. No comments.",
    "Allowed schemas:",
    '{"action":"FOLD"}',
    '{"action":"CHECK"}',
    '{"action":"CALL"}',
    '{"action":"RAISE_TO","amount":number}',
    `Input: ${first}`
  ].join("\n");

  const repaired = await callOllamaChat(
    input.ollamaUrl,
    input.model,
    input.systemPrompt,
    repairPrompt,
    input.withRemaining()
  );

  const repairedParsed = parseAction(repaired);
  if (repairedParsed) {
    return { action: repairedParsed };
  }

  return { action: null, reason: "llm_non_json" };
};

export const decideWithLlm = async (input: {
  ollamaUrl: string;
  models: string[];
  systemPrompt: string;
  observation: Observation;
  timeoutMs: number;
}): Promise<{ action: AgentAction | null; reason?: string }> => {
  const started = Date.now();
  const deadline = started + input.timeoutMs;

  const withRemaining = (): AbortSignal => {
    const remaining = Math.max(10, deadline - Date.now());
    return AbortSignal.timeout(remaining);
  };

  const models = [...new Set(input.models.filter(Boolean))];
  let lastReason = "llm_error";

  for (const model of models) {
    try {
      const result = await runSingleModel({
        ollamaUrl: input.ollamaUrl,
        model,
        systemPrompt: input.systemPrompt,
        observation: input.observation,
        withRemaining
      });

      if (result.action) {
        return { action: result.action, reason: `model:${model}` };
      }
      lastReason = result.reason ?? "llm_non_json";
    } catch (error) {
      lastReason = error instanceof Error ? error.message : "llm_error";
    }
  }

  return {
    action: null,
    reason: lastReason
  };
};
