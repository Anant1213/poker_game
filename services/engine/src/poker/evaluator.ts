import pokerSolver from "pokersolver";
import type { Card } from "@poker/shared";

const { Hand } = pokerSolver as unknown as {
  Hand: {
    solve: (cards: string[]) => {
      descr: string;
      rank: number;
    };
    winners: (hands: unknown[]) => unknown[];
  };
};

export type EvaluatedPlayer = {
  seat: number;
  cards: Card[];
  handName: string;
  rankValue: number;
  solver: unknown;
};

export const solveHand = (cards: Card[]): unknown => {
  return Hand.solve(cards as unknown as string[]);
};

export const evaluatePlayers = (
  players: Array<{ seat: number; holeCards: [Card, Card] }>,
  communityCards: Card[]
): EvaluatedPlayer[] => {
  return players.map((player) => {
    const cards = [...player.holeCards, ...communityCards];
    const solved = Hand.solve(cards as unknown as string[]);
    return {
      seat: player.seat,
      cards,
      handName: solved.descr,
      rankValue: solved.rank,
      solver: solved
    };
  });
};

export const findWinningSeats = (
  evaluated: EvaluatedPlayer[],
  seats: number[]
): number[] => {
  const constrained = evaluated.filter((entry) => seats.includes(entry.seat));
  if (constrained.length === 0) {
    return [];
  }
  const winners = Hand.winners(
    constrained.map((entry) => entry.solver as never)
  ) as unknown[];

  return constrained
    .filter((entry) => winners.includes(entry.solver as never))
    .map((entry) => entry.seat)
    .sort((a, b) => a - b);
};
