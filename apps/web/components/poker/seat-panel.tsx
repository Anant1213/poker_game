import { motion } from "framer-motion";
import { cn } from "@poker/ui";
import { ChipBadge } from "./chip-badge";
import { CardChip } from "./card-chip";

type SeatProps = {
  seat: number;
  name: string;
  stack: number;
  state: "ACTIVE" | "FOLDED" | "ALL_IN";
  lastAction: string | null;
  active: boolean;
  thinking?: boolean;
  isButton: boolean;
  holeCards?: [string, string];
  handName?: string;
  className?: string;
};

export const SeatPanel = ({
  seat,
  name,
  stack,
  state,
  lastAction,
  active,
  thinking,
  isButton,
  holeCards,
  handName,
  className
}: SeatProps) => {
  const stateClass =
    state === "ALL_IN"
      ? "bg-amber-400/20 text-amber-200"
      : state === "FOLDED"
        ? "bg-slate-700/70 text-slate-300"
        : "bg-emerald-400/20 text-emerald-200";

  return (
    <motion.div
      layout
      initial={{ opacity: 0.7, scale: 0.98 }}
      animate={{
        opacity: 1,
        scale: active ? 1.03 : 1,
        boxShadow: active
          ? "0 0 0 1px rgba(34, 211, 238, .6), 0 0 18px rgba(34, 211, 238, .35)"
          : "0 0 0 1px rgba(71, 85, 105, .25)"
      }}
      transition={{ duration: 0.25 }}
      className={cn(
        "w-40 rounded-xl border border-slate-700 bg-slate-900/85 p-3",
        state === "FOLDED" && "opacity-60",
        state === "ALL_IN" && "border-amber-300/80",
        className
      )}
    >
      <div className="mb-1 flex items-center justify-between gap-2">
        <p className="truncate text-xs font-semibold text-cyan-200">{name}</p>
        <div className="flex items-center gap-1">
          {isButton ? (
            <span className="rounded-full bg-amber-300 px-1.5 py-0.5 text-[9px] font-semibold text-amber-950">
              D
            </span>
          ) : null}
          <span className="text-[10px] text-slate-400">S{seat}</span>
        </div>
      </div>
      {thinking ? (
        <p className="mb-1 rounded bg-cyan-500/20 px-1.5 py-0.5 text-[10px] font-medium text-cyan-200">
          Thinking...
        </p>
      ) : null}
      <div className="flex items-center justify-between">
        <ChipBadge value={stack} />
        <span className={cn("rounded px-1.5 py-0.5 text-[10px] font-medium", stateClass)}>
          {state}
        </span>
      </div>
      <p className="mt-1 truncate text-[10px] text-slate-400">
        Last move: <span className="text-slate-200">{lastAction ?? "Waiting"}</span>
      </p>
      <div className="mt-2 flex gap-1">
        <CardChip card={holeCards?.[0]} concealed={!holeCards?.[0]} />
        <CardChip card={holeCards?.[1]} concealed={!holeCards?.[1]} />
      </div>
      <p className="mt-1 truncate text-[10px] text-cyan-300">{handName ?? "Hidden cards"}</p>
    </motion.div>
  );
};
