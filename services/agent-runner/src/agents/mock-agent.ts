import seedrandom from "seedrandom";
import type { AgentAction, Observation } from "@poker/shared";

type MockAgentInput = {
  agentId: string;
  seed: string;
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
  observation
}: MockAgentInput): AgentAction => {
  const rng = seedrandom(
    `${agentId}:${seed}:${observation.handId}:${observation.street}:${observation.actionHistory.length}`
  );

  const strength = preflopStrength(observation.holeCards);
  const toCall = observation.toCall;
  const stack = observation.stacks.find((entry) => entry.seat === observation.seat)?.stack ?? 0;
  const canRaise =
    observation.legalActions.includes("RAISE") &&
    observation.minRaiseTo !== null &&
    observation.maxRaiseTo !== null;

  const strong = strength >= 23;
  const playable = strength >= 17;
  const pressure = stack > 0 ? toCall / stack : 1;

  if (toCall === 0) {
    if (canRaise && (strong || (playable && rng() < 0.3))) {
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

  if (!playable && pressure > 0.25) {
    return { action: "FOLD" };
  }

  if (canRaise && (strong || (playable && rng() < 0.2))) {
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
