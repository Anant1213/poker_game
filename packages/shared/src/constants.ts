export const DEFAULT_SMALL_BLIND = 1;
export const DEFAULT_BIG_BLIND = 2;
export const DEFAULT_STARTING_STACK = 200;
export const DEFAULT_SEATS_PER_TABLE = 6;
export const DEFAULT_TIMEOUT_MS = 1500;

export const STREETS = ["PREFLOP", "FLOP", "TURN", "RIVER"] as const;
export const LEGAL_ACTIONS = ["FOLD", "CHECK", "CALL", "RAISE"] as const;
export const AGENT_ACTIONS = ["FOLD", "CHECK", "CALL", "RAISE_TO"] as const;
export const AGENT_STYLES = [
  "BALANCED",
  "AGGRESSIVE",
  "DEFENSIVE",
  "LOOSE_AGGRESSIVE",
  "TIGHT_AGGRESSIVE",
  "TRICKY"
] as const;
