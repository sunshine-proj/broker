import {
  daysAgo,
  type Observation,
  type Performance,
  type RelativePoint,
  useLatest,
  useRelative,
} from "@shared/api/queries";
import { Change } from "@shared/components/Change";
import { Sparkline } from "@shared/components/Sparkline";
import { freshnessLabel, providerName } from "@shared/lib/domain";
import { formatAge, formatTime, formatValue, formatVolatility, toNumber } from "@shared/lib/format";
import { useMemo } from "react";
import { type Column, DataTable } from "./DataTable";

export type Horizon = Performance["returns"][number]["horizon"];

export const HORIZONS: { id: Horizon; label: string }[] = [
  { id: "1w", label: "1W" },
  { id: "1m", label: "1M" },
  { id: "3m", label: "3M" },
  { id: "ytd", label: "YTD" },
  { id: "1y", label: "1Y" },
];

type SeriesKey = Pick<Performance, "instrument_id" | "provider"> & { observation_type?: string };
const key = (row: SeriesKey) => `${row.instrument_id} ${row.provider} ${row.observation_type}`;

/** The change over one day: a return, or points for yields and rates. */
export const dayChange = (row: Performance) =>
  row.measured_in === "points" ? row.daily_change : row.daily_return;

export const horizonValue = (row: Performance, horizon: Horizon) =>
  row.returns.find((one) => one.horizon === horizon)?.value ?? null;

/** Recent daily closes per instrument and provider, for sparklines. */
export function sparklines(points: RelativePoint[]): Map<string, number[]> {
  const result = new Map<string, number[]>();
  for (const point of points) {
    const id = `${point.instrument_id} ${point.provider}`;
    const values = result.get(id) ?? [];
    values.push(Number(point.close));
    result.set(id, values);
  }
  return result;
}

interface Row extends Performance {
  latest?: Observation;
  trend: number[];
}

const columns: Column<Row>[] = [
  {
    id: "symbol",
    label: "Instrument",
    sort: (row) => row.symbol,
    render: (row) => (
      <div className="max-w-64">
        <div className="font-medium">{row.symbol}</div>
        <div className="truncate text-xs text-muted">{row.name}</div>
      </div>
    ),
  },
  {
    id: "value",
    label: "Last",
    numeric: true,
    sort: (row) => toNumber(row.close),
    render: (row) => (
      <>
        {formatValue(row.close, row.unit)}
        {row.currency && <span className="ms-1.5 text-xs text-muted">{row.currency}</span>}
      </>
    ),
  },
  {
    id: "day",
    label: "1D",
    numeric: true,
    sort: (row) => toNumber(dayChange(row)),
    render: (row) => <Change measuredIn={row.measured_in} value={dayChange(row)} />,
  },
  ...HORIZONS.map(
    ({ id, label }): Column<Row> => ({
      id,
      label,
      numeric: true,
      sort: (row) => toNumber(horizonValue(row, id)),
      render: (row) => <Change measuredIn={row.measured_in} value={horizonValue(row, id)} />,
    }),
  ),
  {
    id: "trend",
    label: "30 days",
    render: (row) => <Sparkline values={row.trend} />,
  },
  {
    id: "volatility",
    label: "Volatility",
    numeric: true,
    sort: (row) => toNumber(row.volatility_20d),
    render: (row) => formatVolatility(row.volatility_20d, row.measured_in),
  },
  {
    id: "source",
    label: "Source",
    sort: (row) => row.provider,
    render: (row) => (
      <div>
        <div>{providerName(row.provider)}</div>
        {row.latest && (
          <div className="text-xs text-muted" title={formatTime(row.latest.observed_at)}>
            {freshnessLabel(row.latest)}, {formatAge(row.latest.observed_at)}
          </div>
        )}
      </div>
    ),
  },
];

/** Series with their latest value, returns over each horizon and recent trend. */
export function MarketTable({ label, rows }: { label: string; rows: Performance[] }) {
  const latest = useLatest();
  const ids = useMemo(() => [...new Set(rows.map((row) => row.instrument_id))], [rows]);
  const relative = useRelative(ids, daysAgo(30));
  const joined = useMemo(() => {
    const byKey = new Map(latest.data?.map((one) => [key(one), one]));
    const trends = sparklines(relative.data);
    return rows.map((row) => ({
      ...row,
      latest: byKey.get(key(row)),
      trend: trends.get(`${row.instrument_id} ${row.provider}`) ?? [],
    }));
  }, [rows, latest.data, relative.data]);

  return (
    <DataTable
      columns={columns}
      empty="No instrument matches."
      href={(row) => `/instruments/${row.instrument_id}?provider=${row.provider}`}
      label={label}
      rowKey={key}
      rows={joined}
    />
  );
}
