import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it } from "vitest";
import type { Instrument, Performance, RelativePoint } from "../api/queries";
import { Change } from "../components/Change";
import { type Column, DataTable } from "../components/DataTable";
import { rankInstruments } from "../components/InstrumentPicker";
import { Attribution } from "../components/Page";
import { chartPoints } from "../components/TimeChart";
import { NOTICES, PROVIDERS } from "../lib/domain";
import { mainSeries, toggleSlot } from "./Compare";
import { unitLabel } from "./Economy";
import { rangesFor } from "./InstrumentPage";
import { headlines, movers } from "./Overview";
import { historySeries } from "./PortfolioPage";
import { schedule } from "./System";

const row = (symbol: string, daily_return: string | null, more: Partial<Performance> = {}) =>
  ({
    instrument_id: symbol,
    symbol,
    asset_type: "stock",
    provider: "twelve_data",
    day: "2026-12-22T00:00:00Z",
    daily_return,
    ...more,
  }) as Performance;

describe("Overview", () => {
  it("ranks the largest moves, each instrument once, without yields", () => {
    const rows = [
      row("A", "0.01"),
      row("B", "-0.05"),
      row("C", "0.03"),
      row("C", "0.02", { provider: "other" }),
      row("SOL/USD", "-0.03", { asset_type: "crypto" }),
      row("SOL/USDT", "-0.03", { asset_type: "crypto" }),
      row("D", null),
      row("US10Y", "0.9", { asset_type: "government_bond_yield" }),
    ];
    const { up, down } = movers(rows, 5);
    expect(up.map((one) => [one.symbol, one.daily_return])).toEqual([
      ["C", "0.03"],
      ["A", "0.01"],
    ]);
    expect(down.map((one) => one.symbol)).toEqual(["B", "SOL/USD"]);
  });

  it("shows a headline once, from the provider with the newest day", () => {
    const old = row("EUR/USD", "0", { provider: "ecb", day: "2026-12-10T00:00:00Z" });
    const fresh = row("EUR/USD", "0");
    expect(headlines([old, fresh])).toEqual([fresh]);
  });
});

describe("Compare", () => {
  it("keeps the other instruments' colours when one is removed", () => {
    const removed = toggleSlot(["a", "b", "c"], "b");
    expect(removed).toEqual(["a", "", "c"]);
    expect(toggleSlot(removed, "d")).toEqual(["a", "d", "c"]);
  });

  it("takes no more than eight", () => {
    const eight = [..."abcdefgh"];
    expect(toggleSlot(eight, "i")).toEqual(eight);
  });

  it("never merges two providers' series", () => {
    const point = (provider: string, day: string) =>
      ({ instrument_id: "x", provider, day }) as RelativePoint;
    const points = [point("ecb", "1"), point("twelve_data", "1"), point("twelve_data", "2")];
    expect(mainSeries(points, "x").map((one) => one.provider)).toEqual([
      "twelve_data",
      "twelve_data",
    ]);
  });
});

it("finds an instrument by symbol before names that merely contain the text", () => {
  const one = (symbol: string, name: string) => ({ symbol, name }) as Instrument;
  const all = [one("BNB/USDT", "BNB / Tether"), one("ETH/USD", "Ethereum"), one("SPY", "S&P 500")];
  expect(rankInstruments(all, "eth").map((found) => found.symbol)).toEqual(["ETH/USD", "BNB/USDT"]);
  expect(rankInstruments(all, "")).toHaveLength(3);
});

it("offers intraday ranges only for values quoted during the day", () => {
  const ids = (freshness: "delayed" | "end_of_day") =>
    rangesFor({ freshness, quote_kind: "traded" }).map((range) => range.id);
  expect(ids("delayed")).toContain("1d");
  expect(ids("end_of_day")).toEqual(["3m", "1y", "all"]);
});

it("leaves out portfolio days on which a holding had no price", () => {
  const day = (time: string, value: string, valued_holdings: number) => ({
    day: time,
    value,
    cost: "1",
    holdings: 2,
    valued_holdings,
  });
  const [value] = historySeries([
    day("2026-12-20T00:00:00Z", "5", 1),
    day("2026-12-21T00:00:00Z", "9", 2),
  ]);
  expect(value?.points).toEqual([{ time: "2026-12-21T00:00:00Z", value: 9 }]);
});

it("names units and schedules in words", () => {
  expect(unitLabel("index_2021_100")).toBe("index, 2021 = 100");
  expect(unitLabel("index_1982_84_100")).toBe("index, 1982–84 = 100");
  expect(schedule({ daily_at: "16:00:00", interval_minutes: null, market_hours_only: false })).toBe(
    "Daily at 16:00 UTC",
  );
  expect(schedule({ daily_at: null, interval_minutes: 15, market_hours_only: true })).toBe(
    "Every 15 min, in market hours",
  );
});

it("gives a chart ascending points, one per time", () => {
  const points = chartPoints([
    { time: "2026-12-22T00:00:00Z", value: 2 },
    { time: "2026-12-21T00:00:00Z", value: 1 },
    { time: "2026-12-22T00:00:00Z", value: 3 },
  ]);
  expect(points.map((point) => point.value)).toEqual([1, 3]);
});

describe("shared components", () => {
  it("cite every provider the platform has", () => {
    expect(Object.keys(NOTICES).sort()).toEqual(Object.keys(PROVIDERS).sort());
  });

  it("show the attribution of the providers on the page, once each", () => {
    render(<Attribution providers={["coingecko", "ecb", "coingecko"]} />);
    expect(screen.getAllByRole("listitem")).toHaveLength(2);
    expect(screen.getByRole("link", { name: "CoinGecko" }).closest("li")?.textContent).toBe(
      "Powered by CoinGecko",
    );
  });

  it("write a change with its sign", () => {
    render(<Change value="-0.05" />);
    expect(screen.getByText("−5.00%").className).toContain("text-down");
  });

  it("sort a table by number, absent values last in both directions", async () => {
    type Item = { name: string; value: number | null };
    const columns: Column<Item>[] = [
      { id: "name", label: "Name", render: (item) => item.name },
      { id: "value", label: "Value", sort: (item) => item.value, render: (item) => item.value },
    ];
    const items = [
      { name: "ten", value: 10 },
      { name: "none", value: null },
      { name: "nine", value: 9 },
    ];
    render(<DataTable columns={columns} label="Items" rowKey={(item) => item.name} rows={items} />);
    const names = () =>
      within(screen.getByRole("grid", { name: "Items" }))
        .getAllByRole("rowheader")
        .map((cell) => cell.textContent);

    const header = screen.getByRole("columnheader", { name: "Value" });
    await userEvent.click(header);
    expect(names()).toEqual(["nine", "ten", "none"]);
    await userEvent.click(header);
    expect(names()).toEqual(["ten", "nine", "none"]);
  });
});
