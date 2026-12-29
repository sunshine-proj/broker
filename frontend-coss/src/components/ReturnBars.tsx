import type { Performance } from "@shared/api/queries";
import { providerName } from "@shared/lib/domain";
import { toNumber } from "@shared/lib/format";
import { type HORIZONS, type Horizon, horizonValue } from "@/lib/period";
import { Change } from "./Change";
import { type Bar, BarList } from "./charts/BarList";
import { Empty, Panel } from "./Page";

/** Changes over a period, the largest first. Series without a value for it have no bar. */
export function returnBars(rows: Performance[], horizon: Horizon): Bar[] {
  const quoted = Map.groupBy(rows, (row) => row.symbol);
  return rows
    .flatMap((row) => {
      const text = horizonValue(row, horizon);
      const value = toNumber(text);
      if (value === null) return [];
      return [
        {
          id: `${row.instrument_id} ${row.provider}`,
          // Two providers of one instrument are two bars, so they need their names.
          label:
            (quoted.get(row.symbol)?.length ?? 0) > 1
              ? `${row.symbol}, ${providerName(row.provider)}`
              : row.symbol,
          note: `${row.name}, ${providerName(row.provider)}`,
          value,
          text: <Change measuredIn={row.measured_in} value={text} />,
          href: `/instruments/${row.instrument_id}?provider=${row.provider}`,
        },
      ];
    })
    .sort((a, b) => b.value - a.value);
}

/** Returns, and the changes of yields and rates: in two charts, since their units differ. */
export function ReturnBars({
  title,
  rows,
  period,
}: {
  title: string;
  rows: Performance[];
  period: (typeof HORIZONS)[number];
}) {
  const charts = [
    { id: "return", heading: "Return", rows: rows.filter((row) => row.measured_in === "return") },
    {
      id: "points",
      heading: "Change in percentage points",
      rows: rows.filter((row) => row.measured_in === "points"),
    },
  ]
    .map((chart) => ({ ...chart, bars: returnBars(chart.rows, period.id) }))
    .filter((chart) => chart.bars.length > 0);
  return (
    <Panel description={`Change over ${period.name}, to the latest daily close`} title={title}>
      {charts.length === 0 && (
        <Empty title={`No series reaches back ${period.name}`}>Choose a shorter period.</Empty>
      )}
      <div className="flex flex-col gap-5">
        {charts.map((chart) => (
          <section key={chart.id}>
            {charts.length > 1 && (
              <h3 className="mb-1 text-sm text-muted-foreground">{chart.heading}</h3>
            )}
            <BarList signed bars={chart.bars} label={`${chart.heading} over ${period.name}`} />
          </section>
        ))}
      </div>
    </Panel>
  );
}
