import {
  daysAgo,
  type Group,
  type Observation,
  type Performance,
  useCandles,
  useGroups,
  useInstruments,
  useIssues,
  useJobs,
  useLatest,
  usePerformance,
  useProviders,
  useRelative,
  useYieldCurves,
} from "@shared/api/queries";
import { YieldCurveChart } from "@shared/components/YieldCurveChart";
import { seriesColor } from "@shared/lib/colors";
import {
  formatAge,
  formatCompact,
  formatNumber,
  formatTime,
  formatValue,
  toNumber,
} from "@shared/lib/format";
import { useMemo } from "react";
import { Link } from "react-router";
import { Card } from "@/components/ui/card";
import {
  dayChange,
  HORIZONS,
  type Horizon,
  horizonValue,
  periodStart,
  usePeriod,
} from "@/lib/period";
import { Change } from "../components/Change";
import { type Bar, BarList } from "../components/charts/BarList";
import { Donut, toSlices } from "../components/charts/Donut";
import { type Series, TimeChart } from "../components/charts/TimeChart";
import { type Column, DataTable } from "../components/DataTable";
import { sparklines } from "../components/MarketTable";
import { MeterCell } from "../components/MeterCell";
import { Choice, Empty, Loaded, Page, Panel } from "../components/Page";
import { returnBars } from "../components/ReturnBars";
import { Sparkline } from "../components/Sparkline";

/** The markets shown first, one per asset class, where they are tracked. */
const HEADLINES = ["SPY", "QQQ", "BTC/USD", "EUR/USD", "XAU/USD", "US10Y"];
/** One line per kind of asset. Binance's Bitcoin, because CoinGecko's history is short. */
const COMPARED = ["SPY", "BTC/USDT", "XAU/USD", "EUR/USD"];
const TRADED = ["stock", "etf", "crypto", "commodity"];
const COIN_TYPES = ["market_cap", "volume", "dominance", "circulating_supply", "total_supply"];
const VOLUME_OF = "BTC/USDT";

/** The first series of each named instrument, in the order given. */
export function pick(rows: Performance[], symbols: string[]): Performance[] {
  return symbols.flatMap((symbol) => {
    const series = rows.filter((row) => row.symbol === symbol);
    // Two providers may quote it: the one with the newest day, then by name.
    return series.toSorted((a, b) => b.day.localeCompare(a.day)).slice(0, 1);
  });
}

/** The largest gains and losses of a period, each market once, without yields. */
export function movers(rows: Performance[], horizon: Horizon, count: number): Performance[] {
  const moved = new Map<string, Performance>();
  for (const row of rows) {
    if (!TRADED.includes(row.asset_type) || horizonValue(row, horizon) === null) continue;
    // SOL/USD and SOL/USDT are one market here.
    const market = row.symbol.replace(/USDT$/, "USD");
    if (!moved.has(market)) moved.set(market, row);
  }
  const ranked = [...moved.values()].sort(
    (a, b) => Number(horizonValue(b, horizon)) - Number(horizonValue(a, horizon)),
  );
  return ranked.length <= 2 * count ? ranked : [...ranked.slice(0, count), ...ranked.slice(-count)];
}

export interface Coin {
  id: string;
  symbol: string;
  name: string;
  close: string | null;
  day: string | null;
  marketCap: string | null;
  volume: string | null;
  dominance: string | null;
  circulating: string | null;
  total: string | null;
}

/** One row per coin from the values its provider sends beside the price. */
export function coins(values: Observation[], rows: Performance[]): Coin[] {
  return [...Map.groupBy(values, (one) => `${one.instrument_id} ${one.provider}`)].map(
    ([key, own]) => {
      const row = rows.find((one) => `${one.instrument_id} ${one.provider}` === key);
      const value = (type: string) =>
        own.find((one) => one.observation_type === type)?.value ?? null;
      return {
        id: key,
        symbol: own[0]?.symbol ?? "",
        name: row?.name ?? "",
        close: row?.close ?? null,
        day: row?.daily_return ?? null,
        marketCap: value("market_cap"),
        volume: value("volume"),
        dominance: value("dominance"),
        circulating: value("circulating_supply"),
        total: value("total_supply"),
      };
    },
  );
}

export const groupBars = (groups: Group[], horizon: Horizon): Bar[] =>
  groups
    .flatMap((group) => {
      const text = group.performance.find((one) => one.horizon === horizon)?.value;
      const value = toNumber(text);
      return value === null
        ? []
        : [
            {
              id: group.name,
              label: group.title,
              value,
              text: <Change value={text} />,
              href: `/lists?list=${group.name}&period=${horizon}`,
            },
          ];
    })
    .sort((a, b) => b.value - a.value);

const coinColumns = (coinsShown: Coin[]): Column<Coin>[] => {
  const largest = Math.max(0, ...coinsShown.map((row) => toNumber(row.marketCap) ?? 0));
  return [
    {
      id: "symbol",
      label: "Coin",
      sort: (row) => row.symbol,
      render: (row) => (
        <div>
          <div className="font-medium">{row.symbol}</div>
          <div className="text-xs text-muted-foreground">{row.name}</div>
        </div>
      ),
    },
    {
      id: "price",
      label: "Price, USD",
      numeric: true,
      sort: (row) => toNumber(row.close),
      render: (row) => formatValue(row.close),
    },
    {
      id: "day",
      label: "1D",
      numeric: true,
      sort: (row) => toNumber(row.day),
      render: (row) => <Change value={row.day} />,
    },
    {
      id: "cap",
      label: "Market cap, USD",
      sort: (row) => toNumber(row.marketCap),
      render: (row) => (
        <MeterCell
          label={`Market cap of ${row.symbol}`}
          max={largest}
          text={formatCompact(row.marketCap)}
          value={toNumber(row.marketCap)}
        />
      ),
    },
    {
      id: "volume",
      label: "Volume 24 h, USD",
      numeric: true,
      sort: (row) => toNumber(row.volume),
      render: (row) => formatCompact(row.volume),
    },
    {
      id: "supply",
      label: "In circulation",
      sort: (row) => toNumber(row.circulating),
      render: (row) => (
        <MeterCell
          label={`Circulating supply of ${row.symbol}`}
          max={toNumber(row.total) ?? 0}
          text={formatCompact(row.circulating)}
          value={toNumber(row.circulating)}
        />
      ),
    },
    {
      id: "total",
      label: "Total supply",
      numeric: true,
      sort: (row) => toNumber(row.total),
      render: (row) => formatCompact(row.total),
    },
  ];
};

/** Whether the numbers on the page can be trusted right now. */
function DataHealth() {
  const providers = useProviders();
  const jobs = useJobs();
  const latest = useLatest();
  const stale = useIssues({ kind: "stale", status: "open" });
  if (!providers.data || !jobs.data || !latest.data || !stale.data) return null;
  // In use: with a job that is switched on, as for the alerts (PRD FR-013).
  const collecting = new Set(jobs.data.filter((job) => job.enabled).map((job) => job.provider));
  const used = providers.data.filter((one) => one.enabled && collecting.has(one.name));
  const healthy = used.filter((one) => one.health === "healthy").length;
  const newest = latest.data
    .map((one) => one.observed_at)
    .sort()
    .at(-1);
  return (
    <Link className="underline-offset-4 hover:underline" to="/system" title={formatTime(newest)}>
      Newest value {formatAge(newest)}. {healthy} of {used.length} providers healthy,{" "}
      {stale.data.length === 0 ? "no stale series" : `${stale.data.length} stale series`}.
    </Link>
  );
}

function Tile({ row, values }: { row: Performance; values: number[] }) {
  return (
    <Card
      className="min-w-0 gap-1 overflow-hidden outline-none hover:bg-accent focus-visible:ring-2 focus-visible:ring-ring"
      render={<Link to={`/instruments/${row.instrument_id}?provider=${row.provider}`} />}
    >
      <span className="truncate px-4 pt-4 text-sm text-muted-foreground">{row.name}</span>
      <span className="px-4 text-xl font-semibold">
        {formatValue(row.close, row.unit)}
        {row.currency && (
          <span className="ms-1.5 text-xs font-normal text-muted-foreground">{row.currency}</span>
        )}
      </span>
      <span className="px-4 text-sm">
        <Change measuredIn={row.measured_in} value={dayChange(row)} />{" "}
        <span className="text-muted-foreground">1D</span>
      </span>
      <Sparkline height={36} values={values} />
    </Card>
  );
}

function RelativePerformance({
  rows,
  period,
}: {
  rows: Performance[];
  period: (typeof HORIZONS)[number];
}) {
  const relative = useRelative(
    rows.map((row) => row.instrument_id),
    periodStart(period.id),
  );
  const series = useMemo<Series[]>(
    () =>
      rows.map((row, slot) => ({
        id: row.instrument_id,
        name: row.symbol,
        color: seriesColor(slot),
        points: relative.data.flatMap((point) =>
          point.instrument_id === row.instrument_id &&
          point.provider === row.provider &&
          point.rebased !== null
            ? [{ time: point.day, value: Number(point.rebased) }]
            : [],
        ),
      })),
    [rows, relative.data],
  );
  return (
    <Panel
      className="xl:col-span-2"
      description={`Daily closes over ${period.name}, each series' first one set to 100`}
      title="Relative performance"
    >
      <Loaded height={360} query={relative}>
        {series.some((one) => one.points.length > 0) ? (
          <TimeChart
            format={(value) => formatNumber(value, 1)}
            height={310}
            label="Relative performance, rebased to 100"
            series={series}
          />
        ) : (
          <Empty title="No daily closes in this period">Choose a longer period.</Empty>
        )}
      </Loaded>
    </Panel>
  );
}

function Volume({ period }: { period: (typeof HORIZONS)[number] }) {
  const instruments = useInstruments();
  const instrument = instruments.data?.find((one) => one.symbol === VOLUME_OF);
  const candles = useCandles(
    {
      instrument_id: instrument?.id,
      provider: "binance",
      interval: "1day",
      start: periodStart(period.id),
    },
    instrument !== undefined,
  );
  const series = useMemo<Series[]>(
    () => [
      {
        id: "volume",
        name: "BTC a day",
        color: seriesColor(0),
        kind: "bars",
        points: (candles.data ?? []).flatMap((one) => {
          const value = toNumber(one.volume);
          return value === null ? [] : [{ time: one.timestamp, value }];
        }),
      },
    ],
    [candles.data],
  );
  return (
    <Panel
      description={`${VOLUME_OF} on Binance over ${period.name}`}
      title="Bitcoin traded each day"
    >
      <Loaded height={320} query={instrument || !instruments.data ? candles : instruments}>
        {series[0]?.points.length ? (
          <TimeChart
            format={(value) => formatCompact(String(value))}
            height={270}
            label="Bitcoin traded on Binance each day"
            series={series}
          />
        ) : (
          <Empty title="No volume is stored for this period" />
        )}
      </Loaded>
    </Panel>
  );
}

export default function Overview() {
  const { period, setPeriod } = usePeriod();
  const performance = usePerformance();
  const groups = useGroups();
  const curves = useYieldCurves();
  const coinValues = useLatest({ observation_type: COIN_TYPES });
  const rows = useMemo(() => performance.data ?? [], [performance.data]);
  const top = useMemo(() => pick(rows, HEADLINES), [rows]);
  const compared = useMemo(() => pick(rows, COMPARED), [rows]);
  const recent = useRelative(
    top.map((row) => row.instrument_id),
    daysAgo(30),
  );
  const trends = useMemo(() => sparklines(recent.data), [recent.data]);
  const moved = useMemo(() => returnBars(movers(rows, period.id, 5), period.id), [rows, period.id]);
  const grouped = useMemo(() => groupBars(groups.data ?? [], period.id), [groups.data, period.id]);
  const coinRows = useMemo(() => coins(coinValues.data ?? [], rows), [coinValues.data, rows]);
  const columns = useMemo(() => coinColumns(coinRows), [coinRows]);
  const dominance = useMemo(
    () =>
      toSlices(
        coinRows.flatMap((row) => {
          const share = toNumber(row.dominance);
          return share === null
            ? []
            : [{ id: row.id, label: row.symbol.split("/")[0] ?? "", share }];
        }),
        "All other coins",
      ),
    [coinRows],
  );
  const treasury = useMemo(() => {
    const points = curves.data ?? [];
    const name = points.find((point) => point.curve === "US Treasury")?.curve ?? points[0]?.curve;
    return points.filter((point) => point.curve === name);
  }, [curves.data]);

  return (
    <Page
      actions={<Choice label="Period" options={HORIZONS} value={period.id} onChange={setPeriod} />}
      description={<DataHealth />}
      providers={[...rows, ...treasury, ...(coinValues.data ?? [])].map((row) => row.provider)}
      title="Overview"
    >
      <Loaded height={150} query={performance}>
        <div className="grid grid-cols-2 gap-4 md:grid-cols-3 2xl:grid-cols-6">
          {top.map((row) => (
            <Tile
              key={row.instrument_id}
              row={row}
              values={trends.get(`${row.instrument_id} ${row.provider}`) ?? []}
            />
          ))}
        </div>
      </Loaded>

      <div className="grid gap-4 xl:grid-cols-3">
        <RelativePerformance period={period} rows={compared} />
        <Panel description="Share of the value of all coins" title="Crypto market">
          <Loaded height={360} query={coinValues}>
            {dominance.length > 0 ? (
              <Donut label="Share of the crypto market by coin" slices={dominance} />
            ) : (
              <Empty title="No market shares are stored yet" />
            )}
          </Loaded>
        </Panel>
      </div>

      <div className="grid gap-4 lg:grid-cols-2">
        <Panel description={`Best and worst return over ${period.name}`} title="Largest moves">
          <Loaded height={320} query={performance}>
            {moved.length > 0 ? (
              <BarList signed bars={moved} label={`Largest moves over ${period.name}`} />
            ) : (
              <Empty title="No instrument reaches back this far" />
            )}
          </Loaded>
        </Panel>
        <Panel description={`Average return of the members over ${period.name}`} title="Groups">
          <Loaded height={320} query={groups}>
            {grouped.length > 0 ? (
              <BarList signed bars={grouped} label={`Group returns over ${period.name}`} />
            ) : (
              <Empty title="No group reaches back this far" />
            )}
          </Loaded>
        </Panel>
        <Volume period={period} />
        <Panel
          actions={
            <Link
              className="text-sm text-muted-foreground underline-offset-4 hover:underline"
              to="/rates"
            >
              All rates
            </Link>
          }
          title={treasury[0] ? `${treasury[0].curve} yield curve` : "Yield curve"}
        >
          <Loaded height={320} query={curves}>
            <div className="shared-chart">
              <YieldCurveChart height={270} points={treasury} />
            </div>
          </Loaded>
        </Panel>
      </div>

      <Panel
        description="Bars compare market caps with the largest, and supply with the coin's own total"
        title="Coins"
      >
        <Loaded height={420} query={[coinValues, performance]}>
          <DataTable
            columns={columns}
            empty="No coin is stored yet."
            href={(row) => `/instruments/${row.id.replace(" ", "?provider=")}`}
            initialSort={{ column: "cap", direction: "descending" }}
            label="Coins"
            rowKey={(row) => row.id}
            rows={coinRows}
          />
        </Loaded>
      </Panel>
    </Page>
  );
}
