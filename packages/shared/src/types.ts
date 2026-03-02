import type { z } from "zod";
import type {
  ActionHistoryItemSchema,
  AgentActionSchema,
  AgentDecisionRequestSchema,
  AgentDecisionResponseSchema,
  CardSchema,
  LegalActionSchema,
  ObservationSchema,
  PotSchema,
  PublicEventSchema,
  SidePotSchema,
  StreetSchema
} from "./schemas";

export type Card = z.infer<typeof CardSchema>;
export type Street = z.infer<typeof StreetSchema>;
export type LegalAction = z.infer<typeof LegalActionSchema>;
export type SidePot = z.infer<typeof SidePotSchema>;
export type PotView = z.infer<typeof PotSchema>;
export type ActionHistoryItem = z.infer<typeof ActionHistoryItemSchema>;
export type Observation = z.infer<typeof ObservationSchema>;
export type AgentAction = z.infer<typeof AgentActionSchema>;
export type AgentDecisionRequest = z.infer<typeof AgentDecisionRequestSchema>;
export type AgentDecisionResponse = z.infer<typeof AgentDecisionResponseSchema>;
export type PublicEvent = z.infer<typeof PublicEventSchema>;

export type AgentKind = "MOCK" | "LLM";
export type AgentStyle =
  | "BALANCED"
  | "AGGRESSIVE"
  | "DEFENSIVE"
  | "LOOSE_AGGRESSIVE"
  | "TIGHT_AGGRESSIVE"
  | "TRICKY";

export type AgentProfile = {
  id: string;
  name: string;
  type: AgentKind;
  style?: AgentStyle | null;
  prompt: string;
  model?: string | null;
  seed: string;
};

export type EngineConfig = {
  seatsPerTable: number;
  startingStack: number;
  smallBlind: number;
  bigBlind: number;
  timeoutMs: number;
};
