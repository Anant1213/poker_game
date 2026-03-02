import { cn } from "@poker/ui";

export const ChipBadge = ({
  value,
  className
}: {
  value: number;
  className?: string;
}) => (
  <span
    className={cn(
      "inline-flex items-center rounded-full bg-amber-400/90 px-2 py-0.5 text-xs font-semibold text-amber-950",
      className
    )}
  >
    {value}
  </span>
);
