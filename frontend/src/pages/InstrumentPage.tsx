import { Chip, Label, Switch } from "@heroui/react";
import { useMemo, useState } from "react";
import { useParams, useSearchParams } from "react-router";
import {
  daysAgo,
  type Observation,
  type Performance,
  useCandles,
  useDaily,
  useHistory,
  useInstruments,
  useLatest,
  usePerformance,
  useReturns,
} from "../api/queries";
import { Change } from "../components/Change";
import { dayChange, HORIZONS, horizonValue } from "../components/MarketTable";
import { Choice, Empty, Loaded, Page, Panel, Stat } from "../components/Page";
import { type Series, TimeChart } from "../components/TimeChart";
import { seriesColor } from "../lib/colors";
import { assetLabel, freshnessLabel, providerName } from "../lib/domain";
import {
  formatAge,
  formatCompact,
  formatDay,
  formatPeriod,
  formatTime,
  formatValue,
  formatVolatility,
  toNumber,
} from "../lib/format";

const RANGES = [
  { id: "1d", label: "1D", days: 1, bucket: "5min" },
  { id: "1w", label: "1W", days: 7, bucket: "15min" },
  { id: "1m", label: "1M", days: 31, bucket: "1h" },
  { id: "3m", label: "3M", days: 92 },
  { id: "1y", label: "1Y", days: 365 },
  { id: "all", label: "All", days: 3650 },
] as const;
type RangeId = (typeof RANGES)[number]["id"];

/** Ranges worth offering: a value published once a day has no intraday chart. */
export function rangesFor(latest: Pick<Observation, "freshness" | "quote_kind"> | undefined) {
  const daily = latest?.freshness === "end_of_day" || latest?.quote_kind === "reference";
  return RANGES.filter((range) => !daily || !("bucket" in range));
}

const EXTRA_TYPES = ["market_cap", "volume", "circulating_supply", "total_supply", "dominance"];
const EXTRA_LABELS: Record<string, string> = {
  market_cap: "Market cap",
  volume: "Volume, 24 h",
  circulating_supply: "Circulating supply",
  total_supply: "Total supply",
  dominance: "Dominance",
};

function Chart({ row, latest }: { row: Performance; latest?: Observation }) {
  const ranges = rangesFor(latest);
  const [rangeId, setRange] = useState<RangeId>("1y");
  const [style, setStyle] = useState<"line" | "candles">("line");
  const [averages, setAverages] = useState(false);
  const range = ranges.find((one) => one.id === rangeId) ?? ranges.at(-2) ?? RANGES[4];
  const intraday = "bucket" in range;
  const candleView = style === "candles" && !intraday;

  const base = {
    instrument_id: row.instrument_id,
    provider: row.provider,
    // A day's chart starts a day ago; longer ones at the start of a day.
    start: daysAgo(range.days),
  };
  const history = useHistory(
    {
      ...base,
      observation_type: row.observation_type,
      bucket: intraday ? range.bucket : undefined,
    },
    intraday,
  );
  const daily = useDaily({ ...base, observation_type: row.observation_type }, !intraday);
  const candles = useCandles({ ...base, interval: "1day" }, !intraday);
  const hasCandles = !intraday && (candles.data?.length ?? 0) > 0;
  const query = intraday ? history : candleView && hasCandles ? candles : daily;

  const series = useMemo<Series[]>(() => {
    const main = { id: "value", name: row.symbol, color: seriesColor(0) };
    if (intraday) {
      const points = (history.data ?? []).map((one) => ({
        time: one.observed_at,
        value: Number(one.value),
      }));
      return [{ ...main, kind: "area", points }];
    }
    const closes = daily.data ?? [];
    const result: Series[] =
      candleView && hasCandles
        ? [
            {
              ...main,
              kind: "candles",
              points: (candles.data ?? []).map((one) => ({
                time: one.timestamp,
                value: Number(one.close),
                open: Number(one.open),
                high: Number(one.high),
                low: Number(one.low),
              })),
            },
          ]
        : [
            {
              ...main,
              kind: "area",
              points: closes.map((one) => ({ time: one.day, value: Number(one.close) })),
            },
          ];
    if (averages) {
      for (const [slot, days] of [
        [1, 50],
        [2, 200],
      ] as const) {
        const points = closes.flatMap((one) => {
          const value = toNumber(one[`sma_${days}`]);
          return value === null ? [] : [{ time: one.day, value }];
        });
        if (points.length > 0) {
          result.push({
            id: `sma${days}`,
            name: `${days}-day average`,
            color: seriesColor(slot),
            points,
          });
        }
      }
    }
    return result;
  }, [
    row.symbol,
    intraday,
    candleView,
    hasCandles,
    averages,
    history.data,
    daily.data,
    candles.data,
  ]);

  return (
    <Panel>
      <div className="mb-3 flex flex-wrap items-center gap-x-5 gap-y-3">
        <Choice label="Range" options={ranges} value={range.id} onChange={setRange} />
        {hasCandles && (
          <Choice
            label="Chart type"
            options={[
              { id: "line", label: "Line" },
              { id: "candles", label: "Candles" },
            ]}
            value={style}
            onChange={setStyle}
          />
        )}
        {!intraday && (
          <Switch isSelected={averages} size="sm" onChange={setAverages}>
            <Switch.Content>
              <Switch.Control>
                <Switch.Thumb />
              </Switch.Control>
              <Label>Moving averages</Label>
            </Switch.Content>
          </Switch>
        )}
      </div>
      <Loaded height={420} query={query}>
        {series[0]?.points.length ? (
          <TimeChart
            format={(value) => formatValue(String(value), row.unit)}
            height={380}
            intraday={intraday}
            label={`${row.symbol} over time`}
            series={series}
          />
        ) : (
          <Empty title="No values in this range">
            {latest && `The latest value is from ${formatTime(latest.observed_at)}. `}
            Choose a longer range.
          </Empty>
        )}
      </Loaded>
    </Panel>
  );
}

function MonthlyReturns({ row }: { row: Performance }) {
  const returns = useReturns({
    instrument_id: row.instrument_id,
    provider: row.provider,
    observation_type: row.observation_type,
    period: "month",
  });
  const points = row.measured_in === "points";
  const months = (returns.data ?? [])
    .filter((one) => (points ? one.change : one.return) !== null)
    .toReversed()
    .slice(0, 12);
  return (
    <Panel
      description={
        points ? "Change over each month, in percentage points" : "Return over each month"
      }
      title="By month"
    >
      <Loaded query={returns}>
        {months.length === 0 ? (
          <Empty title="Not a full month of data yet" />
        ) : (
          <dl className="grid grid-cols-2 gap-x-8 sm:grid-cols-3">
            {months.map((one) => (
              <div key={one.period_start} className="flex justify-between gap-3 py-1.5 text-sm">
                <dt className="text-muted">{formatPeriod(one.period_start, "monthly")}</dt>
                <dd>
                  <Change measuredIn={row.measured_in} value={points ? one.change : one.return} />
                </dd>
              </div>
            ))}
          </dl>
        )}
      </Loaded>
    </Panel>
  );
}

function Figures({ row, extras }: { row: Performance; extras: Observation[] }) {
  const inUnit = (value: string | null) => formatValue(value, row.unit);
  const volatility = (value: string | null) => formatVolatility(value, row.measured_in);
  return (
    <Panel title="Figures">
      <dl className="grid grid-cols-2 gap-x-6 gap-y-4 sm:grid-cols-3">
        {HORIZONS.map(({ id, label }) => (
          <Stat
            key={id}
            label={label}
            value={<Change measuredIn={row.measured_in} value={horizonValue(row, id)} />}
          />
        ))}
        {([20, 50, 200] as const).map((days) => {
          const value = row[`sma_${days}`];
          return value === null ? null : (
            <Stat key={days} label={`${days}-day average`} value={inUnit(value)} />
          );
        })}
        {row.volatility_20d !== null && (
          <Stat label="Volatility, 20 days" value={volatility(row.volatility_20d)} />
        )}
        {row.volatility_60d !== null && (
          <Stat label="Volatility, 60 days" value={volatility(row.volatility_60d)} />
        )}
        {extras.map((one) => (
          <Stat
            key={one.observation_type}
            label={EXTRA_LABELS[one.observation_type] ?? one.observation_type}
            value={
              one.unit === "percent" ? formatValue(one.value, "percent") : formatCompact(one.value)
            }
          />
        ))}
      </dl>
    </Panel>
  );
}

export default function InstrumentPage() {
  const { id = "" } = useParams();
  const [search, setSearch] = useSearchParams();
  const instruments = useInstruments();
  const performance = usePerformance();

  const instrument = instruments.data?.find((one) => one.id === id);
  const known = instrument !== undefined;
  const latest = useLatest({ instrument_id: id }, known);
  const extra = useLatest({ instrument_id: id, observation_type: EXTRA_TYPES }, known);
  const rows = (performance.data ?? []).filter((row) => row.instrument_id === id);
  const row = rows.find((one) => one.provider === search.get("provider")) ?? rows[0];
  const newest = latest.data?.find(
    (one) => one.provider === row?.provider && one.observation_type === row?.observation_type,
  );
  const extras = (extra.data ?? []).filter((one) => one.provider === row?.provider);

  if (instruments.data && !instrument) {
    return (
      <Page title="Instrument not found">
        <Empty title="No tracked instrument has this address">
          Find one by symbol or name in the search field above.
        </Empty>
      </Page>
    );
  }
  return (
    <Page
      actions={
        rows.length > 1 && (
          <Choice
            label="Provider"
            options={rows.map((one) => ({ id: one.provider, label: providerName(one.provider) }))}
            value={row?.provider ?? ""}
            onChange={(provider) => setSearch({ provider }, { replace: true })}
          />
        )
      }
      description={
        instrument && (
          <span className="flex flex-wrap items-center gap-x-3 gap-y-1">
            {instrument.name}
            <Chip size="sm">{assetLabel(instrument.asset_type)}</Chip>
            {instrument.exchange && <span>{instrument.exchange}</span>}
          </span>
        )
      }
      providers={row ? [row.provider] : []}
      title={instrument?.symbol ?? "Instrument"}
    >
      <Loaded height={600} query={[instruments, performance]}>
        {!row ? (
          <Empty title="No values are stored for this instrument yet">
            They appear after its collection job has run. The System page shows when that is.
          </Empty>
        ) : (
          <>
            <div className="flex flex-wrap items-baseline gap-x-4 gap-y-1">
              <span className="text-3xl font-semibold">
                {formatValue(row.close, row.unit)}
                {row.currency && (
                  <span className="ms-2 text-base font-normal text-muted">{row.currency}</span>
                )}
              </span>
              <span className="text-lg">
                <Change measuredIn={row.measured_in} value={dayChange(row)} />
              </span>
              <span className="text-sm text-muted">
                {newest && Number(newest.value) === Number(row.close)
                  ? `${freshnessLabel(newest)} value from ${providerName(row.provider)}, ${formatTime(newest.observed_at)} (${formatAge(newest.observed_at)})`
                  : `Daily close from ${providerName(row.provider)}, ${formatDay(row.day)}`}
              </span>
              {newest?.quality_status === "suspect" && (
                <Chip color="warning" size="sm">
                  Marked suspect by the quality checks
                </Chip>
              )}
            </div>
            <Chart key={`${row.instrument_id} ${row.provider}`} latest={newest} row={row} />
            <div className="grid gap-4 xl:grid-cols-2">
              <Figures extras={extras} row={row} />
              <MonthlyReturns row={row} />
            </div>
          </>
        )}
      </Loaded>
    </Page>
  );
}
