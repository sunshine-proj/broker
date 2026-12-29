import { seriesColor } from "@shared/lib/colors";
import { useState } from "react";

export interface Slice {
  id: string;
  label: string;
  /** In percent of the whole. */
  share: number;
  color: string;
}

const REST = "#6b6b6b";
const SHOWN = 5;

/**
 * The largest parts of a whole, and one grey slice for the rest of the 100%.
 * Colours go round in the order of SERIES, because only neighbours in that
 * order are told apart by colour-blind readers.
 */
export function toSlices(parts: { id: string; label: string; share: number }[], rest: string) {
  const shown = parts
    .filter((part) => part.share > 0)
    .sort((a, b) => b.share - a.share)
    .slice(0, SHOWN);
  const slices: Slice[] = shown.map((part, slot) => ({ ...part, color: seriesColor(slot) }));
  const left = 100 - shown.reduce((sum, part) => sum + part.share, 0);
  // Below a twentieth of a percent it is rounding, not a part.
  if (shown.length > 0 && left > 0.05) {
    slices.push({ id: "rest", label: rest, share: left, color: REST });
  }
  return slices;
}

const RADIUS = 66;
const AROUND = 2 * Math.PI * RADIUS;
const GAP = 2;

const percent = (share: number) => `${share.toFixed(1)}%`;

/** Parts of a whole. The legend lists every value; pointing at a part shows it in the middle. */
export function Donut({ label, slices }: { label: string; slices: Slice[] }) {
  const [pointed, setPointed] = useState<string | null>(null);
  const middle = slices.find((slice) => slice.id === pointed) ?? slices[0];
  if (!middle) return null;
  let start = 0;
  return (
    <div className="flex flex-wrap items-center justify-center gap-x-8 gap-y-5">
      <div className="relative size-44 shrink-0">
        <svg aria-label={label} className="size-full -rotate-90" role="img" viewBox="0 0 160 160">
          {slices.map((slice) => {
            const length = (slice.share / 100) * AROUND;
            const offset = start;
            start += length;
            return (
              <circle
                key={slice.id}
                className="transition-opacity duration-150"
                cx="80"
                cy="80"
                fill="none"
                opacity={pointed === null || pointed === slice.id ? 1 : 0.35}
                r={RADIUS}
                stroke={slice.color}
                strokeDasharray={`${Math.max(length - GAP, 0.5)} ${AROUND}`}
                strokeDashoffset={-offset}
                strokeWidth="20"
                onPointerEnter={() => setPointed(slice.id)}
                onPointerLeave={() => setPointed(null)}
              />
            );
          })}
        </svg>
        <div
          aria-hidden
          className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center text-center"
        >
          <span className="text-2xl font-semibold">{percent(middle.share)}</span>
          <span className="max-w-24 truncate text-xs text-muted-foreground">{middle.label}</span>
        </div>
      </div>
      <ul className="min-w-40 flex-1 text-sm">
        {slices.map((slice) => (
          <li
            key={slice.id}
            className="flex items-center gap-2.5 rounded-md px-2 py-1 hover:bg-accent"
            onPointerEnter={() => setPointed(slice.id)}
            onPointerLeave={() => setPointed(null)}
          >
            <span
              aria-hidden
              className="size-2.5 shrink-0 rounded-[3px]"
              style={{ backgroundColor: slice.color }}
            />
            <span className="min-w-0 flex-1 truncate">{slice.label}</span>
            <span className="tabular-nums">{percent(slice.share)}</span>
          </li>
        ))}
      </ul>
    </div>
  );
}
