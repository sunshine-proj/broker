import { useMemo } from "react";
import { Link } from "react-router";
import {
  daysAgo,
  type Group,
  type Performance,
  useGroups,
  useIssues,
  useJobs,
  useLatest,
  usePerformance,
  useProviders,
  useRelative,
  useYieldCurves,
} from "../api/queries";
import { Change } from "../components/Change";
import { type Column, DataTable } from "../components/DataTable";
import { dayChange, HORIZONS, sparklines } from "../components/MarketTable";
import { Loaded, Page, Panel } from "../components/Page";
import { Sparkline } from "../components/Sparkline";
import { YieldCurveChart } from "../components/YieldCurveChart";
import { formatAge, formatTime, formatValue, toNumber } from "../lib/format";

/** The markets shown first, one per asset class, where they are tracked. */
const HEADLINES = ["SPY", "QQQ", "BTC/USD", "EUR/USD", "XAU/USD", "US10Y"];
const TRADED = ["stock", "etf", "crypto", "commodity"];

/** The first series of each headline instrument, in the order above. */
export function headlines(rows: Performance[]): Performance[] {
  return HEADLINES.flatMap((symbol) => {
    const series = rows.filter((row) => row.symbol === symbol);
    // Two providers may quote it: the one with the newest day, then by name.
    return series.toSorted((a, b) => b.day.localeCompare(a.day)).slice(0, 1);
  });
}

export function movers(
  rows: Performance[],
  count: number,
): { up: Performance[]; down: Performance[] } {
  const moved = new Map<string, Performance>();
  for (const row of rows) {
    if (!TRADED.includes(row.asset_type) || toNumber(row.daily_return) === null) continue;
    // SOL/USD and SOL/USDT are one market here.
    const market = row.symbol.replace(/USDT$/, "USD");
    if (!moved.has(market)) moved.set(market, row);
  }
  const ranked = [...moved.values()].sort(
    (a, b) => Number(b.daily_return) - Number(a.daily_return),
  );
  return {
    up: ranked.filter((row) => Number(row.daily_return) > 0).slice(0, count),
    down: ranked
      .filter((row) => Number(row.daily_return) < 0)
      .slice(-count)
      .reverse(),
  };
}

function Tile({ row, values }: { row: Performance; values: number[] }) {
  return (
    <Link
      className="flex min-w-0 flex-col gap-1 rounded-(--panel-radius) border border-separator bg-surface p-4 outline-none hover:bg-surface-secondary focus-visible:ring-2 focus-visible:ring-focus"
      to={`/instruments/${row.instrument_id}?provider=${row.provider}`}
    >
      <span className="truncate text-sm text-muted">{row.name}</span>
      <span className="text-xl font-semibold">
        {formatValue(row.close, row.unit)}
        {row.currency && (
          <span className="ms-1.5 text-xs font-normal text-muted">{row.currency}</span>
        )}
      </span>
      <span className="flex items-center justify-between gap-2 text-sm">
        <Change measuredIn={row.measured_in} value={dayChange(row)} />
        <Sparkline values={values} width={72} />
      </span>
    </Link>
  );
}

function MoverList({ title, rows }: { title: string; rows: Performance[] }) {
  return (
    <section>
      <h3 className="mb-1 text-sm text-muted">{title}</h3>
      {rows.length === 0 && <p className="py-1.5 text-sm">None</p>}
      <ul>
        {rows.map((row) => (
          <li key={row.instrument_id}>
            <Link
              className="-mx-2 flex items-baseline gap-3 rounded-md px-2 py-1.5 text-sm outline-none hover:bg-surface-secondary focus-visible:ring-2 focus-visible:ring-focus"
              to={`/instruments/${row.instrument_id}?provider=${row.provider}`}
            >
              <span className="w-20 shrink-0 font-medium">{row.symbol}</span>
              <span className="min-w-0 flex-1 truncate text-muted">{row.name}</span>
              <Change value={row.daily_return} />
            </Link>
          </li>
        ))}
      </ul>
    </section>
  );
}

const groupColumns: Column<Group>[] = [
  { id: "title", label: "Group", sort: (row) => row.title, render: (row) => row.title },
  ...HORIZONS.map(({ id, label }): Column<Group> => {
    const value = (row: Group) => row.performance.find((one) => one.horizon === id)?.value ?? null;
    return {
      id,
      label,
      numeric: true,
      sort: (row) => toNumber(value(row)),
      render: (row) => <Change value={value(row)} />,
    };
  }),
];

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
    <Link className="underline-offset-2 hover:underline" to="/system" title={formatTime(newest)}>
      Newest value {formatAge(newest)}. {healthy} of {used.length} providers healthy,{" "}
      {stale.data.length === 0 ? "no stale series" : `${stale.data.length} stale series`}.
    </Link>
  );
}

export default function Overview() {
  const performance = usePerformance();
  const groups = useGroups();
  const curves = useYieldCurves();
  const rows = performance.data ?? [];
  const top = useMemo(() => headlines(performance.data ?? []), [performance.data]);
  const ranked = useMemo(() => movers(performance.data ?? [], 5), [performance.data]);
  const relative = useRelative(
    top.map((row) => row.instrument_id),
    daysAgo(30),
  );
  const trends = useMemo(() => sparklines(relative.data), [relative.data]);
  const treasury = useMemo(() => {
    const points = curves.data ?? [];
    const name = points.find((point) => point.curve === "US Treasury")?.curve ?? points[0]?.curve;
    return points.filter((point) => point.curve === name);
  }, [curves.data]);

  return (
    <Page
      description={<DataHealth />}
      providers={[...rows, ...treasury].map((row) => row.provider)}
      title="Overview"
    >
      <Loaded height={120} query={performance}>
        <div className="grid grid-cols-2 gap-3 md:grid-cols-3 2xl:grid-cols-6">
          {top.map((row) => (
            <Tile
              key={row.instrument_id}
              row={row}
              values={trends.get(`${row.instrument_id} ${row.provider}`) ?? []}
            />
          ))}
        </div>
      </Loaded>
      <div className="grid gap-4 xl:grid-cols-2">
        <Panel description="Latest daily close against the one before" title="Largest moves">
          <Loaded height={360} query={performance}>
            <div className="grid gap-x-8 gap-y-4 md:grid-cols-2 xl:grid-cols-1 2xl:grid-cols-2">
              <MoverList rows={ranked.up} title="Up" />
              <MoverList rows={ranked.down} title="Down" />
            </div>
          </Loaded>
        </Panel>
        <Panel
          actions={
            <Link className="text-sm text-muted underline-offset-2 hover:underline" to="/rates">
              All rates
            </Link>
          }
          title={treasury[0] ? `${treasury[0].curve} yield curve` : "Yield curve"}
        >
          <Loaded height={300} query={curves}>
            <YieldCurveChart height={340} points={treasury} />
          </Loaded>
        </Panel>
      </div>
      <Panel description="Average return of each group's members, equally weighted" title="Groups">
        <Loaded query={groups}>
          <DataTable
            columns={groupColumns}
            href={(row) => `/lists?list=${row.name}`}
            label="Group performance"
            rowKey={(row) => row.name}
            rows={groups.data ?? []}
          />
        </Loaded>
      </Panel>
    </Page>
  );
}
