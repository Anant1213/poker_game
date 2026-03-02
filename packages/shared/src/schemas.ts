import { z } from "zod";
import { AGENT_ACTIONS, LEGAL_ACTIONS, STREETS } from "./constants";

export const CardSchema = z
  .string()
  .regex(/^(?:[2-9TJQKA][cdhs])$/, "Card must be like As, Td, 7h")
  .brand<"Card">();

export const StreetSchema = z.enum(STREETS);
export const LegalActionSchema = z.enum(LEGAL_ACTIONS);
export const AgentActionTypeSchema = z.enum(AGENT_ACTIONS);

export const SeatStackSchema = z
  .object({
    seat: z.number().int().min(0),
    stack: z.number().int().min(0)
  })
  .strict();

export const SidePotSchema = z
  .object({
    amount: z.number().int().min(0),
    eligibleSeats: z.array(z.number().int().min(0))
  })
  .strict();

export const PotSchema = z
  .object({
    main: z.number().int().min(0),
    sidePots: z.array(SidePotSchema)
  })
  .strict();

export const ActionHistoryItemSchema = z
  .object({
    seat: z.number().int().min(0),
    action: z.string(),
    amount: z.number().int().min(0).optional()
  })
  .strict();

export const HandMetaSchema = z
  .object({
    handNumber: z.number().int().min(1),
    timestamp: z.string().datetime()
  })
  .strict();

// Must match user-provided contract exactly.
export const ObservationSchema = z
  .object({
    handId: z.string().min(1),
    tableId: z.string().min(1),
    seat: z.number().int().min(0),
    street: StreetSchema,
    buttonSeat: z.number().int().min(0),
    smallBlind: z.number().int().min(1),
    bigBlind: z.number().int().min(1),
    holeCards: z.tuple([CardSchema, CardSchema]),
    communityCards: z.array(CardSchema).min(0).max(5),
    stacks: z.array(SeatStackSchema),
    pot: PotSchema,
    toCall: z.number().int().min(0),
    currentBet: z.number().int().min(0),
    minRaiseTo: z.number().int().min(0).nullable(),
    maxRaiseTo: z.number().int().min(0).nullable(),
    legalActions: z.array(LegalActionSchema),
    actionHistory: z.array(ActionHistoryItemSchema),
    handMeta: HandMetaSchema
  })
  .strict();

const FoldSchema = z.object({ action: z.literal("FOLD") }).strict();
const CheckSchema = z.object({ action: z.literal("CHECK") }).strict();
const CallSchema = z.object({ action: z.literal("CALL") }).strict();
const RaiseToSchema = z
  .object({ action: z.literal("RAISE_TO"), amount: z.number().int().min(1) })
  .strict();

export const AgentActionSchema = z.union([
  FoldSchema,
  CheckSchema,
  CallSchema,
  RaiseToSchema
]);

export const AgentDecisionRequestSchema = z
  .object({
    agentId: z.string().min(1),
    observation: ObservationSchema,
    timeoutMs: z.number().int().min(100).max(10000)
  })
  .strict();

export const AgentDecisionResponseSchema = z
  .object({
    ok: z.boolean(),
    action: AgentActionSchema.optional(),
    reason: z.string().optional(),
    timedOut: z.boolean().default(false),
    invalid: z.boolean().default(false),
    latencyMs: z.number().int().min(0).optional()
  })
  .strict();

export const PublicEventSchema = z
  .object({
    handId: z.string(),
    tableId: z.string(),
    eventIndex: z.number().int().min(0),
    type: z.string(),
    ts: z.string().datetime(),
    payload: z.record(z.string(), z.unknown())
  })
  .strict();
