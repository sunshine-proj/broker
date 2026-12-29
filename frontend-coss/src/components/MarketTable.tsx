import {
  daysAgo,
  type Observation,
  type Performance,
  type RelativePoint,
  useLatest,
  useRelative,
} from "@shared/api/queries";
import { freshnessLabel, providerName } from "@shared/lib/domain";
import { formatAge, formatTime, formatValue, formatVolatility, toNumber } from "@shared/lib/format";
import { useMemo } from "react";
import { dayChange, HORIZONS, horizonValue } from "@/lib/period";
import { Change } from "./Change";
import { type Column, DataTable } from "./DataTable";
import { MeterCell } from "./MeterCell";
import { Sparkline } from "./Sparkline";

type SeriesKey = Pick<Performance, "instrument_id" | "provider"> & { observation_type?: string };
const key = (row: SeriesKey) => `${row.instrument_id} ${row.provider} ${row.observation_type}`;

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
  /** The highest volatility in the table, among series measured in the same way. */
  most: number;
}

const columns: Column<Row>[] = [
  {
    id: "symbol",
    label: "Instrument",
    sort: (row) => row.symbol,
    render: (row) => (
      <div className="max-w-64">
        <div className="font-medium">{row.symbol}</div>
        <div className="truncate text-xs text-muted-foreground">{row.name}</div>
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
        {row.currency && (
          <span className="ms-1.5 text-xs text-muted-foreground">{row.currency}</span>
        )}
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
    render: (row) => <Sparkline values={row.trend} width={80} />,
  },
  {
    id: "volatility",
    label: "Volatility",
    sort: (row) => toNumber(row.volatility_20d),
    render: (row) => (
      <MeterCell
        label={`Volatility of ${row.symbol}`}
        max={row.most}
        text={formatVolatility(row.volatility_20d, row.measured_in)}
        value={toNumber(row.volatility_20d)}
      />
    ),
  },
  {
    id: "source",
    label: "Source",
    sort: (row) => row.provider,
    render: (row) => (
      <div>
        <div>{providerName(row.provider)}</div>
        {row.latest && (
          <div className="text-xs text-muted-foreground" title={formatTime(row.latest.observed_at)}>
            {freshnessLabel(row.latest)}, {formatAge(row.latest.observed_at)}
          </div>
        )}
      </div>
    ),
  },
];

/**
 * Series with their latest value, returns over each horizon and recent trend.
 * The volatility bars compare with the highest in the table.
 */
export function MarketTable({ label, rows }: { label: string; rows: Performance[] }) {
  const latest = useLatest();
  const ids = useMemo(() => [...new Set(rows.map((row) => row.instrument_id))], [rows]);
  const relative = useRelative(ids, daysAgo(30));
  const joined = useMemo(() => {
    const byKey = new Map(latest.data?.map((one) => [key(one), one]));
    const trends = sparklines(relative.data);
    const most = (measured: Performance["measured_in"]) =>
      Math.max(
        0,
        ...rows
          .filter((row) => row.measured_in === measured)
          .map((row) => toNumber(row.volatility_20d) ?? 0),
      );
    const highest = { return: most("return"), points: most("points") };
    return rows.map((row) => ({
      ...row,
      most: highest[row.measured_in],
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
