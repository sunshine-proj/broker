import { type Indicator, useIndicators, useIndicatorValues } from "@shared/api/queries";
import { seriesColor } from "@shared/lib/colors";
import { providerName } from "@shared/lib/domain";
import {
  formatDay,
  formatNumber,
  formatPeriod,
  formatValue,
  humanize,
  NONE,
} from "@shared/lib/format";
import { useMemo } from "react";
import { useSearchParams } from "react-router";
import { TimeChart } from "../components/charts/TimeChart";
import { type Column, DataTable } from "../components/DataTable";
import { Empty, Loaded, Page, Panel } from "../components/Page";

const UNITS: Record<string, string> = {
  percent: "percent",
  percent_of_gdp: "percent of GDP",
  usd_billions: "billion USD",
  thousands_of_persons: "thousand persons",
};

/** `index_2021_100` as `index, 2021 = 100`. */
export function unitLabel(unit: string): string {
  const index = /^index_(.+)_100$/.exec(unit);
  if (index?.[1]) return `index, ${index[1].replaceAll("_", "–")} = 100`;
  return UNITS[unit] ?? humanize(unit).toLowerCase();
}

/** Few values that start from zero read best as columns; an index has no zero to start from. */
export const columnar = (one: Pick<Indicator, "unit" | "frequency">) =>
  one.unit.startsWith("percent") && (one.frequency === "quarterly" || one.frequency === "annual");

const columns: Column<Indicator>[] = [
  {
    id: "name",
    label: "Indicator",
    sort: (row) => row.name,
    render: (row) => <span className="whitespace-normal">{row.name}</span>,
    className: "min-w-64",
  },
  {
    id: "value",
    label: "Latest",
    numeric: true,
    render: (row) => formatValue(row.latest?.value, row.unit),
  },
  {
    id: "unit",
    label: "Unit",
    render: (row) => <span className="text-muted-foreground">{unitLabel(row.unit)}</span>,
  },
  {
    id: "period",
    label: "Period",
    sort: (row) => row.latest?.observed_at ?? null,
    render: (row) => formatPeriod(row.latest?.observed_at, row.frequency),
  },
  {
    id: "source",
    label: "Source",
    sort: (row) => row.provider,
    render: (row) => providerName(row.provider),
  },
];

function History({ indicator }: { indicator: Indicator }) {
  const values = useIndicatorValues(indicator.code);
  const series = useMemo(
    () => [
      {
        id: "value",
        name: unitLabel(indicator.unit),
        color: seriesColor(0),
        kind: columnar(indicator) ? ("bars" as const) : ("line" as const),
        points: (values.data ?? []).map((one) => ({
          time: one.observed_at,
          value: Number(one.value),
        })),
      },
    ],
    [values.data, indicator],
  );
  const revised = indicator.latest?.ingested_at;
  return (
    <Panel
      description={`${humanize(indicator.frequency)} values, collected ${revised ? formatDay(revised) : NONE}. Later revisions replace earlier values here.`}
      title={indicator.name}
    >
      <Loaded height={320} query={values}>
        {values.data?.length ? (
          <TimeChart
            format={(value) =>
              indicator.unit.startsWith("percent")
                ? formatValue(String(value), "percent")
                : formatNumber(value, 1)
            }
            formatPoint={(time) => formatPeriod(time, indicator.frequency)}
            height={280}
            label={indicator.name}
            series={series}
          />
        ) : (
          <Empty title="No values in the last ten years" />
        )}
      </Loaded>
    </Panel>
  );
}

export default function Economy() {
  const indicators = useIndicators();
  const [search] = useSearchParams();
  const stored = (indicators.data ?? []).filter((one) => one.latest !== null);
  const empty = (indicators.data ?? []).filter((one) => one.latest === null);
  const chosen = stored.find((one) => one.code === search.get("indicator")) ?? stored[0];

  return (
    <Page
      description="Statistics published for a period, and sometimes revised later."
      providers={stored.map((one) => one.provider)}
      title="Economy"
    >
      <Loaded height={600} query={indicators}>
        {chosen ? (
          <>
            <History key={chosen.code} indicator={chosen} />
            <Panel description="Choose one to see its history" title="Indicators">
              <DataTable
                columns={columns}
                href={(row) => `/economy?indicator=${row.code}`}
                label="Economic indicators"
                rowKey={(row) => row.code}
                rows={stored}
              />
              {empty.length > 0 && (
                <p className="mt-3 text-sm text-muted-foreground">
                  Tracked, but without values yet: {empty.map((one) => one.name).join("; ")}. Their
                  collection job may be switched off; see the System page.
                </p>
              )}
            </Panel>
          </>
        ) : (
          <Empty title="No economic values are stored yet" />
        )}
      </Loaded>
    </Page>
  );
}
