import {
  daysAgo,
  type Spread,
  usePerformance,
  useSpreadHistory,
  useSpreads,
  useYieldCurves,
} from "@shared/api/queries";
import { YieldCurveChart, YieldCurveTable } from "@shared/components/YieldCurveChart";
import { seriesColor } from "@shared/lib/colors";
import { providerName } from "@shared/lib/domain";
import { formatDay, formatNumber, formatSigned, toNumber } from "@shared/lib/format";
import { useMemo, useState } from "react";
import { type Bar, BarList } from "../components/charts/BarList";
import { TimeChart } from "../components/charts/TimeChart";
import { type Column, DataTable } from "../components/DataTable";
import { MarketTable } from "../components/MarketTable";
import { Choice, Empty, Loaded, Page, Panel, Pick } from "../components/Page";

const spreadColumns: Column<Spread>[] = [
  { id: "title", label: "Spread", sort: (row) => row.title, render: (row) => row.title },
  {
    id: "bp",
    label: "Basis points",
    numeric: true,
    sort: (row) => toNumber(row.spread_bp),
    render: (row) => formatSigned(row.spread_bp, 0),
  },
  {
    id: "legs",
    label: "Long minus short",
    render: (row) => (
      <span className="text-muted-foreground">
        {row.long.symbol} ({providerName(row.long.provider)}) − {row.short.symbol} (
        {providerName(row.short.provider)})
      </span>
    ),
  },
  { id: "day", label: "Date", sort: (row) => row.day ?? null, render: (row) => formatDay(row.day) },
];

/** Spreads with both yields; one without them has no bar. */
export const spreadBars = (spreads: Spread[]): Bar[] =>
  spreads.flatMap((one) => {
    const value = toNumber(one.spread_bp);
    return value === null
      ? []
      : [{ id: one.name, label: one.title, value, text: formatSigned(one.spread_bp, 0) }];
  });

function SpreadHistory({ spreads }: { spreads: Spread[] }) {
  const [name, setName] = useState(spreads[0]?.name ?? "");
  const history = useSpreadHistory(name, daysAgo(365));
  const chosen = spreads.find((one) => one.name === name);
  const series = useMemo(
    () => [
      {
        id: "spread",
        name: chosen?.title ?? "",
        color: seriesColor(0),
        points: (history.data ?? []).map((one) => ({
          time: one.day,
          value: Number(one.spread_bp),
        })),
      },
    ],
    [history.data, chosen?.title],
  );
  return (
    <>
      <div className="mb-3">
        <Pick
          label="Spread"
          options={spreads.map((one) => ({ id: one.name, label: one.title }))}
          value={name}
          onChange={setName}
        />
      </div>
      <Loaded height={300} query={history}>
        {history.data?.length ? (
          <TimeChart
            format={(value) => `${formatNumber(value, 0)} bp`}
            height={260}
            label={`${chosen?.title} over the last year, in basis points`}
            series={series}
          />
        ) : (
          <Empty title="No day in the last year has both yields" />
        )}
      </Loaded>
    </>
  );
}

export default function Rates() {
  const curves = useYieldCurves();
  const spreads = useSpreads();
  const rates = usePerformance({ asset_type: ["interest_rate"] });
  const yields = usePerformance({ asset_type: ["government_bond_yield"] });
  const byCurve = useMemo(
    () => Map.groupBy(curves.data ?? [], (point) => point.curve),
    [curves.data],
  );
  const [picked, setPicked] = useState("US Treasury");
  const curve = byCurve.has(picked) ? picked : byCurve.keys().next().value;
  const providers = [
    ...(curves.data ?? []),
    ...(rates.data ?? []),
    ...(yields.data ?? []),
    ...(spreads.data ?? []).flatMap((one) => [one.long, one.short]),
  ].map((one) => one.provider);

  return (
    <Page
      description="Government bond yields and money-market rates, in percent. These are yields, not bond prices."
      providers={providers}
      title="Rates"
    >
      <Loaded height={420} query={curves}>
        {curve === undefined ? (
          <Empty title="No yield curve is stored yet" />
        ) : (
          <Panel
            actions={
              <Choice
                label="Curve"
                options={[...byCurve.keys()].map((id) => ({ id, label: id }))}
                value={curve}
                onChange={setPicked}
              />
            }
            title="Yield curve"
          >
            <div className="shared-chart grid items-start gap-x-8 gap-y-4 xl:grid-cols-[3fr_2fr]">
              <YieldCurveChart height={400} points={byCurve.get(curve) ?? []} />
              <YieldCurveTable points={byCurve.get(curve) ?? []} />
            </div>
          </Panel>
        )}
      </Loaded>
      <Panel description="Over the last year, in basis points" title="Yield spreads">
        <Loaded query={spreads}>
          {spreads.data?.length ? (
            <>
              <div className="grid gap-x-8 gap-y-6 xl:grid-cols-[3fr_2fr]">
                <div className="min-w-0">
                  <SpreadHistory spreads={spreads.data} />
                </div>
                <div>
                  <h3 className="mb-2 text-sm text-muted-foreground">Latest, in basis points</h3>
                  <BarList bars={spreadBars(spreads.data)} label="Latest yield spreads" />
                </div>
              </div>
              <div className="mt-4">
                <DataTable
                  columns={spreadColumns}
                  label="Yield spreads"
                  rowKey={(row) => row.name}
                  rows={spreads.data}
                />
              </div>
            </>
          ) : (
            <Empty title="No spread is defined">Spreads are defined in the seed file.</Empty>
          )}
        </Loaded>
      </Panel>
      <Panel title="Policy and money-market rates">
        <Loaded query={rates}>
          <MarketTable label="Policy and money-market rates" rows={rates.data ?? []} />
        </Loaded>
      </Panel>
      <Panel title="Government bond yields">
        <Loaded query={yields}>
          <MarketTable label="Government bond yields" rows={yields.data ?? []} />
        </Loaded>
      </Panel>
    </Page>
  );
}
