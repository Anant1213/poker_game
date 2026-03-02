import { AGENT_STYLES, type AgentStyle } from "@poker/shared";

const STYLE_SET = new Set<string>(AGENT_STYLES);

export const normalizeAgentStyle = (raw: string | null | undefined): AgentStyle => {
  const normalized = (raw ?? "").trim().toUpperCase();
  if (STYLE_SET.has(normalized)) {
    return normalized as AgentStyle;
  }
  return "BALANCED";
};

export const stylePromptLine = (style: AgentStyle): string => {
  if (style === "AGGRESSIVE") {
    return "Style: Aggressive. Apply frequent pressure with raises when ranges permit.";
  }
  if (style === "DEFENSIVE") {
    return "Style: Defensive. Prefer pot control, tighter calls, and fewer marginal raises.";
  }
  if (style === "LOOSE_AGGRESSIVE") {
    return "Style: Loose-aggressive. Enter more pots and apply high raise frequency.";
  }
  if (style === "TIGHT_AGGRESSIVE") {
    return "Style: Tight-aggressive. Enter selective ranges, then bet/raise assertively.";
  }
  if (style === "TRICKY") {
    return "Style: Tricky. Mix timing and lines with occasional traps and selective bluffs.";
  }
  return "Style: Balanced. Stay fundamentally sound and exploit clear opportunities.";
};
