import type { PotView, SidePot } from "@poker/shared";

export type PotSegment = {
  amount: number;
  eligibleSeats: number[];
};

const normalizeContributions = (
  contributions: Map<number, number> | Record<number, number>
): Map<number, number> => {
  if (contributions instanceof Map) {
    return new Map(contributions.entries());
  }
  const map = new Map<number, number>();
  for (const [seat, amount] of Object.entries(contributions)) {
    map.set(Number(seat), amount);
  }
  return map;
};

export const buildPotSegments = (
  contributions: Map<number, number> | Record<number, number>,
  eligible: Set<number> | number[]
): PotSegment[] => {
  const contrib = normalizeContributions(contributions);
  const eligibleSet = eligible instanceof Set ? eligible : new Set(eligible);
  const levels = [...new Set([...contrib.values()].filter((v) => v > 0))].sort(
    (a, b) => a - b
  );

  const pots: PotSegment[] = [];
  let prev = 0;

  for (const level of levels) {
    const inLayer = [...contrib.entries()].filter(([, value]) => value >= level);
    const amount = (level - prev) * inLayer.length;
    const eligibleSeats = inLayer
      .map(([seat]) => seat)
      .filter((seat) => eligibleSet.has(seat))
      .sort((a, b) => a - b);

    if (amount > 0) {
      pots.push({ amount, eligibleSeats });
    }

    prev = level;
  }

  return pots;
};

export const toPotView = (segments: PotSegment[]): PotView => {
  if (segments.length === 0) {
    return { main: 0, sidePots: [] };
  }
  const main = segments[0]!;
  const side = segments.slice(1);
  return {
    main: main.amount,
    sidePots: side.map(
      (segment): SidePot => ({
        amount: segment.amount,
        eligibleSeats: segment.eligibleSeats
      })
    )
  };
};

export const totalPot = (
  contributions: Map<number, number> | Record<number, number>
): number => {
  const contrib = normalizeContributions(contributions);
  return [...contrib.values()].reduce((sum, value) => sum + value, 0);
};
