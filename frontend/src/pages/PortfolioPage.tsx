import { Alert } from "@heroui/react";
import { useMemo, useState } from "react";
import {
  daysAgo,
  type Portfolio,
  type PortfolioValue,
  usePortfolio,
  usePortfolioHistory,
  usePortfolios,
} from "../api/queries";
import { Change } from "../components/Change";
import { type Column, DataTable } from "../components/DataTable";
import { Choice, Empty, Loaded, Page, Panel, Stat } from "../components/Page";
import { type Series, TimeChart } from "../components/TimeChart";
import { seriesColor } from "../lib/colors";
import { providerName } from "../lib/domain";
import {
  formatDay,
  formatNumber,
  formatShare,
  formatSigned,
  formatTime,
  formatValue,
  toNumber,
} from "../lib/format";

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
        <div className="text-xs text-muted">{row.name}</div>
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
        {formatValue(row.price)} <span className="text-xs text-muted">{row.price_currency}</span>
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
    numeric: true,
    sort: (row) => toNumber(row.weight),
    render: (row) => formatShare(row.weight),
  },
  {
    id: "source",
    label: "Priced by",
    render: (row) => (
      <div>
        <div>{providerName(row.provider)}</div>
        <div className="text-xs text-muted">{formatDay(row.price_day)}</div>
      </div>
    ),
  },
];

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
        <Alert status="warning">
          <Alert.Indicator />
          <Alert.Content>
            <Alert.Title>
              {missing} of {data.holdings} holdings cannot be valued now
            </Alert.Title>
            <Alert.Description>
              They have no recent price or exchange rate. The totals leave them out.
            </Alert.Description>
          </Alert.Content>
        </Alert>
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
      <Panel description={`Values, costs and profits in ${data.base_currency}`} title="Holdings">
        <DataTable
          columns={columns}
          initialSort={{ column: "value", direction: "descending" }}
          label="Holdings"
          rowKey={(row) => `${row.symbol} ${row.provider} ${row.acquired_on} ${row.quantity}`}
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
