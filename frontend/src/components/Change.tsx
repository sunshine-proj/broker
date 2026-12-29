import { formatChange, NONE, toNumber } from "../lib/format";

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
  const number = toNumber(value);
  const flat = number === null || shown === NONE || !/^[+−]/.test(shown);
  return (
    <span className={`tabular-nums ${flat ? "text-muted" : number > 0 ? "text-up" : "text-down"}`}>
      {shown}
    </span>
  );
}
