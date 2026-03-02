declare module "pokersolver" {
  const pokerSolver: {
    Hand: typeof Hand;
  };

  export class Hand {
    static solve(cards: string[]): Hand;
    static winners(hands: Hand[]): Hand[];
    descr: string;
    rank: number;
  }

  export default pokerSolver;
}
