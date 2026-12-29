/** The period a dashboard looks back over: in the address, so a reload keeps it. */

import { daysAgo, type Performance } from "@shared/api/queries";
import { useSearchParams } from "react-router";

export type Horizon = Performance["returns"][number]["horizon"];

export const HORIZONS: { id: Horizon; label: string; name: string }[] = [
  { id: "1w", label: "1W", name: "one week" },
  { id: "1m", label: "1M", name: "one month" },
  { id: "3m", label: "3M", name: "three months" },
  { id: "ytd", label: "YTD", name: "the year to date" },
  { id: "1y", label: "1Y", name: "one year" },
];

const DAYS: Record<Exclude<Horizon, "ytd">, number> = { "1w": 7, "1m": 31, "3m": 92, "1y": 365 };

/** The first day of a period, as the start of a query. */
export function periodStart(horizon: Horizon, now = Date.now()): string {
  if (horizon === "ytd") {
    return new Date(Date.UTC(new Date(now).getUTCFullYear(), 0, 1)).toISOString();
  }
  return daysAgo(DAYS[horizon], now);
}

export function usePeriod(initial: Horizon = "1m") {
  const [search, setSearch] = useSearchParams();
  const period =
    HORIZONS.find((one) => one.id === search.get("period")) ??
    HORIZONS.find((one) => one.id === initial);
  const setPeriod = (id: Horizon) =>
    setSearch(
      (now) => {
        now.set("period", id);
        return now;
      },
      { replace: true },
    );
  // Both searches cannot fail: `initial` is one of the horizons.
  return { period: period as (typeof HORIZONS)[number], setPeriod };
}

export const horizonValue = (row: Performance, horizon: Horizon) =>
  row.returns.find((one) => one.horizon === horizon)?.value ?? null;

/** The change over one day: a return, or points for yields and rates. */
export const dayChange = (row: Performance) =>
  row.measured_in === "points" ? row.daily_change : row.daily_return;
