import { formatChange, toNumber } from "@shared/lib/format";

/** A signed change. The sign carries the direction; the colour repeats it. */
export function Change({
  value,
  measuredIn = "return",
  text,
}: {
  value: string | null | undefined;
  measuredIn?: "return" | "points";
  /** Overrides how the change is written, not how it is coloured. */
  text?: string;
}) {
  const shown = text ?? formatChange(value, measuredIn);
  const flat = !/^[+−]/.test(shown);
  const color = flat
    ? "text-muted-foreground"
    : Number(toNumber(value)) > 0
      ? "text-up"
      : "text-down";
  return <span className={`tabular-nums ${color}`}>{shown}</span>;
}
