import type { ReactNode } from "react";
import { Link } from "react-router";

export interface Bar {
  id: string;
  label: string;
  /** Beside the label, in small type: a name or a provider. */
  note?: string;
  value: number;
  text: ReactNode;
  href?: string;
}

/** Where a bar starts and how long it is, in percent of the plot, zero always included. */
export function barGeometry(values: number[]) {
  const low = Math.min(0, ...values);
  const high = Math.max(0, ...values);
  const span = high - low || 1;
  const zero = ((0 - low) / span) * 100;
  return {
    zero,
    of: (value: number) => {
      const width = (Math.abs(value) / span) * 100;
      return { left: value < 0 ? zero - width : zero, width };
    },
  };
}

/**
 * Horizontal bars from one zero line, each with its label and value, so the
 * list is its own table. With `signed`, colour repeats the side of zero.
 */
export function BarList({ label, bars, signed }: { label: string; bars: Bar[]; signed?: boolean }) {
  const { zero, of } = barGeometry(bars.map((bar) => bar.value));
  return (
    <ul
      aria-label={label}
      className="-mx-2 grid grid-cols-[fit-content(50%)_minmax(3rem,1fr)_auto] gap-x-3"
    >
      {bars.map((bar) => {
        const { left, width } = of(bar.value);
        const color = signed ? (bar.value < 0 ? "bg-down" : "bg-up") : "bg-chart";
        const row = (
          <>
            <span className="truncate" title={bar.note ?? bar.label}>
              {bar.label}
            </span>
            <span aria-hidden className="relative h-7">
              <span className="absolute inset-y-0 w-px bg-input" style={{ left: `${zero}%` }} />
              <span
                className={`absolute inset-y-1.5 ${color} ${bar.value < 0 ? "rounded-s-sm" : "rounded-e-sm"}`}
                style={{ left: `${left}%`, width: `${width}%` }}
              />
            </span>
            <span className="text-end tabular-nums">{bar.text}</span>
          </>
        );
        const layout =
          "col-span-3 grid grid-cols-subgrid items-center rounded-md px-2 text-sm hover:bg-accent";
        return (
          <li key={bar.id} className="col-span-3 grid grid-cols-subgrid">
            {bar.href ? (
              <Link
                className={`${layout} outline-none focus-visible:ring-2 focus-visible:ring-ring`}
                to={bar.href}
              >
                {row}
              </Link>
            ) : (
              <div className={layout}>{row}</div>
            )}
          </li>
        );
      })}
    </ul>
  );
}
