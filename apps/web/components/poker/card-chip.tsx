import { cn } from "@poker/ui";

const suitMeta = (suit: string) => {
  if (suit === "h") return { glyph: "♥", color: "text-rose-600" };
  if (suit === "d") return { glyph: "♦", color: "text-rose-600" };
  if (suit === "s") return { glyph: "♠", color: "text-slate-900" };
  return { glyph: "♣", color: "text-slate-900" };
};

const rankLabel = (rank: string) => {
  if (rank === "T") return "10";
  return rank;
};

export const CardChip = ({
  card,
  concealed = false,
  className
}: {
  card?: string;
  concealed?: boolean;
  className?: string;
}) => {
  if (concealed || !card) {
    return (
      <div
        className={cn(
          "flex h-14 w-10 items-center justify-center rounded-md border border-cyan-400/40 bg-gradient-to-b from-slate-700 to-slate-900 text-xs font-semibold text-cyan-200",
          className
        )}
      >
        <span className="tracking-widest">•••</span>
      </div>
    );
  }

  const rank = card[0]!;
  const suit = card[1]!;
  const meta = suitMeta(suit);

  return (
    <div
      className={cn(
        "flex h-14 w-10 flex-col items-center justify-center rounded-md border border-slate-300 bg-white text-xs font-semibold shadow-sm",
        meta.color,
        className
      )}
    >
      <span>{rankLabel(rank)}</span>
      <span className="text-sm leading-none">{meta.glyph}</span>
    </div>
  );
};
