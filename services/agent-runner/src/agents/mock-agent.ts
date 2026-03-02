import seedrandom from "seedrandom";
import type { AgentAction, AgentStyle, Observation } from "@poker/shared";
import { normalizeAgentStyle } from "./style";

type MockAgentInput = {
  agentId: string;
  seed: string;
  style?: AgentStyle | null;
  observation: Observation;
};

const rankWeight = (rank: string): number => {
  const order = "23456789TJQKA";
  return order.indexOf(rank) + 2;
};

const preflopStrength = (holeCards: [string, string]): number => {
  const [a, b] = holeCards;
  const aRank = rankWeight(a[0]!);
  const bRank = rankWeight(b[0]!);
  const suited = a[1] === b[1];
  const pair = a[0] === b[0];
  const high = Math.max(aRank, bRank);
  const low = Math.min(aRank, bRank);

  let score = high + low;
  if (pair) score += 12;
  if (suited) score += 2;
  if (Math.abs(aRank - bRank) <= 2) score += 1;
  if (high >= 12) score += 2;

  return score;
};

const pickRaiseAmount = (
  minRaiseTo: number,
  maxRaiseTo: number,
  rng: () => number
): number => {
  if (minRaiseTo >= maxRaiseTo) return minRaiseTo;
  const span = maxRaiseTo - minRaiseTo;
  const bump = Math.floor(span * (0.1 + 0.4 * rng()));
  return Math.min(maxRaiseTo, minRaiseTo + bump);
};

export const decideWithMockAgent = ({
  agentId,
  seed,
  style,
  observation
}: MockAgentInput): AgentAction => {
  const rng = seedrandom(
    `${agentId}:${seed}:${observation.handId}:${observation.street}:${observation.actionHistory.length}`
  );
  const profileStyle = normalizeAgentStyle(style);

  const strength = preflopStrength(observation.holeCards);
  const toCall = observation.toCall;
  const stack = observation.stacks.find((entry) => entry.seat === observation.seat)?.stack ?? 0;
  const canRaise =
    observation.legalActions.includes("RAISE") &&
    observation.minRaiseTo !== null &&
    observation.maxRaiseTo !== null;

  const strongThreshold =
    profileStyle === "AGGRESSIVE" || profileStyle === "LOOSE_AGGRESSIVE"
      ? 21
      : profileStyle === "DEFENSIVE"
        ? 25
        : profileStyle === "TIGHT_AGGRESSIVE"
          ? 24
          : 23;
  const playableThreshold =
    profileStyle === "LOOSE_AGGRESSIVE"
      ? 14
      : profileStyle === "DEFENSIVE"
        ? 19
        : profileStyle === "TIGHT_AGGRESSIVE"
          ? 18
          : 17;
  const openRaiseChance =
    profileStyle === "LOOSE_AGGRESSIVE"
      ? 0.75
      : profileStyle === "AGGRESSIVE"
        ? 0.55
        : profileStyle === "DEFENSIVE"
          ? 0.12
          : profileStyle === "TRICKY"
            ? 0.4
            : 0.3;
  const raiseChanceVsBet =
    profileStyle === "LOOSE_AGGRESSIVE"
      ? 0.42
      : profileStyle === "AGGRESSIVE"
        ? 0.32
        : profileStyle === "DEFENSIVE"
          ? 0.05
          : profileStyle === "TRICKY"
            ? 0.28
            : 0.2;
  const foldPressureThreshold =
    profileStyle === "DEFENSIVE"
      ? 0.18
      : profileStyle === "LOOSE_AGGRESSIVE"
        ? 0.36
        : 0.25;

  const strong = strength >= strongThreshold;
  const playable = strength >= playableThreshold;
  const pressure = stack > 0 ? toCall / stack : 1;

  if (toCall === 0) {
    if (canRaise && (strong || (playable && rng() < openRaiseChance))) {
      return {
        action: "RAISE_TO",
        amount: pickRaiseAmount(
          observation.minRaiseTo!,
          observation.maxRaiseTo!,
          rng
        )
      };
    }
    return { action: "CHECK" };
  }

  if (!playable && pressure > foldPressureThreshold) {
    return { action: "FOLD" };
  }

  if (canRaise && (strong || (playable && rng() < raiseChanceVsBet))) {
    return {
      action: "RAISE_TO",
      amount: pickRaiseAmount(observation.minRaiseTo!, observation.maxRaiseTo!, rng)
    };
  }

  if (observation.legalActions.includes("CALL")) {
    return { action: "CALL" };
  }

  if (observation.legalActions.includes("CHECK")) {
    return { action: "CHECK" };
  }

  return { action: "FOLD" };
};
