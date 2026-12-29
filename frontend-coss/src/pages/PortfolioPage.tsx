import {
  daysAgo,
  type Portfolio,
  type PortfolioValue,
  usePortfolio,
  usePortfolioHistory,
  usePortfolios,
} from "@shared/api/queries";
import { seriesColor } from "@shared/lib/colors";
import { providerName } from "@shared/lib/domain";
import {
  formatDay,
  formatNumber,
  formatShare,
  formatSigned,
  formatTime,
  formatValue,
  toNumber,
} from "@shared/lib/format";
import { useMemo, useState } from "react";
import { Change } from "../components/Change";
import { type Bar, BarList } from "../components/charts/BarList";
import { Donut, toSlices } from "../components/charts/Donut";
import { type Series, TimeChart } from "../components/charts/TimeChart";
import { type Column, DataTable } from "../components/DataTable";
import { MeterCell } from "../components/MeterCell";
import { Choice, Empty, Loaded, Notice, Page, Panel, Stat } from "../components/Page";

type Position = Portfolio["positions"][number];

const money = (value: string | null) => {
  const number = toNumber(value);
  return number === null ? "–" : formatNumber(number, 2);
};

const columns: Column<Position>[] = [
  {
    id: "symbol",
    label: "Holding",
    sort: (row) => row.symbol,
    render: (row) => (
      <div>
        <div className="font-medium">{row.symbol}</div>
        <div className="text-xs text-muted-foreground">{row.name}</div>
      </div>
    ),
  },
  {
    id: "quantity",
    label: "Quantity",
    numeric: true,
    render: (row) => formatNumber(Number(row.quantity), 6),
  },
  {
    id: "price",
    label: "Price",
    numeric: true,
    render: (row) => (
      <>
        {formatValue(row.price)}{" "}
        <span className="text-xs text-muted-foreground">{row.price_currency}</span>
      </>
    ),
  },
  {
    id: "value",
    label: "Value",
    numeric: true,
    sort: (row) => toNumber(row.value),
    render: (row) => money(row.value),
  },
  {
    id: "cost",
    label: "Cost",
    numeric: true,
    sort: (row) => toNumber(row.cost),
    render: (row) => money(row.cost),
  },
  {
    id: "profit",
    label: "Profit",
    numeric: true,
    sort: (row) => toNumber(row.profit),
    render: (row) => <Change text={formatSigned(row.profit)} value={row.profit} />,
  },
  {
    id: "percent",
    label: "Profit, %",
    numeric: true,
    sort: (row) => toNumber(row.profit_percent),
    render: (row) => <Change value={row.profit_percent} />,
  },
  {
    id: "weight",
    label: "Weight",
    sort: (row) => toNumber(row.weight),
    render: (row) => (
      <MeterCell
        label={`Weight of ${row.symbol}`}
        max={1}
        text={formatShare(row.weight)}
        value={toNumber(row.weight)}
      />
    ),
  },
  {
    id: "source",
    label: "Priced by",
    render: (row) => (
      <div>
        <div>{providerName(row.provider)}</div>
        <div className="text-xs text-muted-foreground">{formatDay(row.price_day)}</div>
      </div>
    ),
  },
];

/** A holding bought twice is two positions, so the symbol alone does not name one. */
const positionKey = (row: Position) =>
  `${row.symbol} ${row.provider} ${row.acquired_on} ${row.quantity}`;

export const allocation = (positions: Position[]) =>
  toSlices(
    positions.flatMap((row) => {
      const weight = toNumber(row.weight);
      return weight === null
        ? []
        : [{ id: positionKey(row), label: row.symbol, share: weight * 100 }];
    }),
    "Other holdings",
  );

const profitBars = (positions: Position[]): Bar[] =>
  positions
    .flatMap((row) => {
      const value = toNumber(row.profit);
      return value === null
        ? []
        : [
            {
              id: positionKey(row),
              label: row.symbol,
              note: row.name,
              value,
              text: <Change text={formatSigned(row.profit)} value={row.profit} />,
            },
          ];
    })
    .sort((a, b) => b.value - a.value);

/** Value and cost, on the days every holding could be valued. */
export function historySeries(history: PortfolioValue[]): Series[] {
  const line = (id: "value" | "cost", name: string, slot: number): Series => ({
    id,
    name,
    color: seriesColor(slot),
    points: history.flatMap((one) => {
      const value = toNumber(one[id]);
      return value === null || one.valued_holdings < one.holdings ? [] : [{ time: one.day, value }];
    }),
  });
  return [line("value", "Value", 0), line("cost", "Cost", 1)];
}

function Details({ name }: { name: string }) {
  const portfolio = usePortfolio(name);
  const history = usePortfolioHistory(name, daysAgo(365));
  const series = useMemo(() => historySeries(history.data ?? []), [history.data]);
  const data = portfolio.data;
  if (!data)
    return (
      <Loaded height={600} query={portfolio}>
        {null}
      </Loaded>
    );
  const missing = data.holdings - data.valued_holdings;
  return (
    <>
      {missing > 0 && (
        <Notice
          title={`${missing} of ${data.holdings} holdings cannot be valued now`}
          tone="warning"
        >
          They have no recent price or exchange rate. The totals leave them out.
        </Notice>
      )}
      <Panel>
        <dl className="grid grid-cols-2 gap-4 sm:grid-cols-4">
          <Stat label="Value" note={data.base_currency} value={money(data.value)} />
          <Stat label="Cost" note={data.base_currency} value={money(data.cost)} />
          <Stat
            label="Unrealised profit"
            note={data.base_currency}
            value={<Change text={formatSigned(data.profit)} value={data.profit} />}
          />
          <Stat label="Return on cost" value={<Change value={data.profit_percent} />} />
        </dl>
      </Panel>
      <Panel
        description={`Over the last year, in ${data.base_currency}. Days on which a holding had no price are left out.`}
        title="Value and cost"
      >
        <Loaded height={320} query={history}>
          {series[0]?.points.length ? (
            <TimeChart
              format={(value) => formatNumber(value, 0)}
              height={300}
              label="Portfolio value and cost"
              series={series}
            />
          ) : (
            <Empty title="No day in the last year could be valued" />
          )}
        </Loaded>
      </Panel>
      <div className="grid gap-4 xl:grid-cols-2">
        <Panel description="Share of the portfolio's value" title="Allocation">
          <Donut label="Allocation of the portfolio's value" slices={allocation(data.positions)} />
        </Panel>
        <Panel description={`Unrealised, in ${data.base_currency}`} title="Profit by holding">
          <BarList signed bars={profitBars(data.positions)} label="Profit by holding" />
        </Panel>
      </div>
      <Panel description={`Values, costs and profits in ${data.base_currency}`} title="Holdings">
        <DataTable
          columns={columns}
          initialSort={{ column: "value", direction: "descending" }}
          label="Holdings"
          rowKey={positionKey}
          rows={data.positions}
        />
      </Panel>
    </>
  );
}

export default function PortfolioPage() {
  const portfolios = usePortfolios();
  const [picked, setPicked] = useState("");
  const names = (portfolios.data ?? []).map((one) => one.name);
  const name = names.includes(picked) ? picked : (names[0] ?? "");
  const loaded = portfolios.data?.find((one) => one.name === name)?.loaded_at;
  const details = usePortfolio(name);

  return (
    <Page
      actions={
        names.length > 1 && (
          <Choice
            label="Portfolio"
            options={names.map((id) => ({ id, label: id }))}
            value={name}
            onChange={setPicked}
          />
        )
      }
      description={loaded && `Holdings as in the portfolio file, read ${formatTime(loaded)}.`}
      // The ECB's reference rates convert between currencies.
      providers={[
        ...(details.data?.positions.map((one) => one.provider) ?? []),
        ...(details.data ? ["ecb"] : []),
      ]}
      title="Portfolio"
    >
      <Loaded height={600} query={portfolios}>
        {name ? (
          <Details key={name} name={name} />
        ) : (
          <Empty title="No portfolio is set up">
            Copy <code>portfolio/portfolio.example.toml</code> to{" "}
            <code>portfolio/portfolio.toml</code>, enter your holdings and restart the stack.
          </Empty>
        )}
      </Loaded>
    </Page>
  );
}
