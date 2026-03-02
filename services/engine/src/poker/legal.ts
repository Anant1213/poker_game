import type { LegalAction } from "@poker/shared";

export type LegalActionContext = {
  toCall: number;
  currentBet: number;
  minRaiseTo: number | null;
  maxRaiseTo: number | null;
  legalActions: LegalAction[];
};

export type PlayerRoundContext = {
  stack: number;
  roundContribution: number;
};

export const computeLegalActionContext = (
  player: PlayerRoundContext,
  currentBet: number,
  lastFullRaiseSize: number,
  bigBlind: number
): LegalActionContext => {
  const toCall = Math.max(0, currentBet - player.roundContribution);
  const maxRaiseTo = player.roundContribution + player.stack;

  let minRaiseTo: number | null = null;
  if (player.stack > toCall) {
    const baseMin =
      currentBet === 0 ? Math.max(bigBlind, 1) : currentBet + lastFullRaiseSize;
    if (maxRaiseTo >= baseMin) {
      minRaiseTo = baseMin;
    }
  }

  const legalActions: LegalAction[] = ["FOLD"];
  if (toCall === 0) {
    legalActions.push("CHECK");
  } else {
    legalActions.push("CALL");
  }
  if (minRaiseTo !== null) {
    legalActions.push("RAISE");
  }

  return {
    toCall,
    currentBet,
    minRaiseTo,
    maxRaiseTo: minRaiseTo === null ? null : maxRaiseTo,
    legalActions
  };
};

export const isActionLegal = (
  action:
    | { action: "FOLD" }
    | { action: "CHECK" }
    | { action: "CALL" }
    | { action: "RAISE_TO"; amount: number },
  legalContext: LegalActionContext
): boolean => {
  if (action.action === "RAISE_TO") {
    return (
      legalContext.minRaiseTo !== null &&
      legalContext.maxRaiseTo !== null &&
      action.amount >= legalContext.minRaiseTo &&
      action.amount <= legalContext.maxRaiseTo
    );
  }

  if (action.action === "CHECK") {
    return legalContext.legalActions.includes("CHECK");
  }

  if (action.action === "CALL") {
    return legalContext.legalActions.includes("CALL");
  }

  return legalContext.legalActions.includes("FOLD");
};

export const deterministicFallbackAction = (
  legalContext: LegalActionContext
): { action: "CHECK" | "CALL" | "FOLD" } => {
  if (legalContext.legalActions.includes("CHECK")) {
    return { action: "CHECK" };
  }
  if (legalContext.legalActions.includes("CALL")) {
    return { action: "CALL" };
  }
  return { action: "FOLD" };
};
