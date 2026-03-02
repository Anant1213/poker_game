import seedrandom from "seedrandom";
import type { Card } from "@poker/shared";

const RANKS = ["2", "3", "4", "5", "6", "7", "8", "9", "T", "J", "Q", "K", "A"];
const SUITS = ["c", "d", "h", "s"];

export const createDeck = (): Card[] => {
  const cards: Card[] = [];
  for (const rank of RANKS) {
    for (const suit of SUITS) {
      cards.push(`${rank}${suit}` as Card);
    }
  }
  return cards;
};

export const shuffleDeck = (seed: string): Card[] => {
  const rng = seedrandom(seed);
  const deck = createDeck();

  for (let i = deck.length - 1; i > 0; i -= 1) {
    const j = Math.floor(rng() * (i + 1));
    const tmp = deck[i];
    deck[i] = deck[j]!;
    deck[j] = tmp!;
  }

  return deck;
};

export const drawCards = (deck: Card[], count: number): Card[] => {
  if (deck.length < count) {
    throw new Error(`Deck underflow. wanted=${count} remaining=${deck.length}`);
  }
  return deck.splice(0, count);
};

export const nextSeat = (occupiedSeats: number[], fromSeat: number): number => {
  if (occupiedSeats.length === 0) {
    throw new Error("No occupied seats");
  }
  const sorted = [...occupiedSeats].sort((a, b) => a - b);
  for (const seat of sorted) {
    if (seat > fromSeat) {
      return seat;
    }
  }
  return sorted[0]!;
};

export const seatDistanceFromButton = (
  buttonSeat: number,
  targetSeat: number,
  seatsPerTable: number
): number => {
  return (targetSeat - buttonSeat + seatsPerTable) % seatsPerTable;
};
