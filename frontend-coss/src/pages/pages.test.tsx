import type {
  Instrument,
  Observation,
  Performance,
  PeriodReturn,
  RelativePoint,
} from "@shared/api/queries";
import { NOTICES, PROVIDERS } from "@shared/lib/domain";
import { cleanup, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter } from "react-router";
import { describe, expect, it, vi } from "vitest";
import { periodStart } from "@/lib/period";
import { Change } from "../components/Change";
import { barGeometry } from "../components/charts/BarList";
import { Donut, toSlices } from "../components/charts/Donut";
import { chartPoints } from "../components/charts/TimeChart";
import { type Column, DataTable } from "../components/DataTable";
import { InstrumentPicker, rankInstruments } from "../components/InstrumentPicker";
import { MeterCell } from "../components/MeterCell";
import { Attribution, Choice } from "../components/Page";
import { returnBars } from "../components/ReturnBars";
import { Tabs } from "../components/Tabs";
import { mainSeries, toggleSlot } from "./Compare";
import { columnar, unitLabel } from "./Economy";
import { monthlySeries, rangesFor } from "./InstrumentPage";
import { coins, movers, pick } from "./Overview";
import { historySeries } from "./PortfolioPage";
import { countBars, schedule } from "./System";

const row = (symbol: string, month: string | null, more: Partial<Performance> = {}) =>
  ({
    instrument_id: symbol,
    symbol,
    name: symbol,
    asset_type: "stock",
    provider: "twelve_data",
    measured_in: "return",
    day: "2026-12-22T00:00:00Z",
    returns: [{ horizon: "1m", value: month }],
    ...more,
  }) as Performance;

describe("Overview", () => {
  it("ranks a period's largest moves, each market once, without yields", () => {
    const rows = [
      row("A", "0.01"),
      row("B", "-0.05"),
      row("C", "0.03"),
      row("C", "0.02", { provider: "other" }),
      row("SOL/USD", null, { asset_type: "crypto" }),
      row("SOL/USDT", "-0.03", { asset_type: "crypto" }),
      row("D", null),
      row("US10Y", "0.9", { asset_type: "government_bond_yield" }),
    ];
    expect(movers(rows, "1m", 5).map((one) => one.symbol)).toEqual(["C", "A", "SOL/USDT", "B"]);
    expect(movers(rows, "1m", 1).map((one) => one.symbol)).toEqual(["C", "B"]);
    expect(movers(rows, "1y", 5)).toEqual([]);
  });

  it("shows a headline once, from the provider with the newest day", () => {
    const old = row("EUR/USD", "0", { provider: "ecb", day: "2026-12-10T00:00:00Z" });
    const fresh = row("EUR/USD", "0");
    expect(pick([old, fresh], ["EUR/USD"])).toEqual([fresh]);
  });

  it("joins a coin's values and leaves the missing ones missing", () => {
    const value = (observation_type: string, text: string) =>
      ({
        instrument_id: "x",
        provider: "coingecko",
        symbol: "X/USD",
        observation_type,
        value: text,
      }) as Observation;
    const [coin] = coins([value("market_cap", "10"), value("volume", "2")], []);
    expect(coin).toMatchObject({ marketCap: "10", volume: "2", dominance: null, close: null });
  });
});

describe("Charts", () => {
  it("keep the largest parts and fold what is left of the whole into one", () => {
    const part = (id: string, share: number) => ({ id, label: id, share });
    const slices = toSlices(
      [part("a", 5), part("b", 40), part("c", 20), part("d", 10), part("e", 8), part("f", 4)],
      "Rest",
    );
    expect(slices.map((slice) => [slice.label, slice.share])).toEqual([
      ["b", 40],
      ["c", 20],
      ["d", 10],
      ["e", 8],
      ["a", 5],
      ["Rest", 17],
    ]);
    expect(new Set(slices.map((slice) => slice.color)).size).toBe(6);
    expect(toSlices([part("a", 60), part("b", 40)], "Rest")).toHaveLength(2);
    expect(toSlices([], "Rest")).toEqual([]);
  });

  it("list every part of a donut beside it", () => {
    render(
      <Donut label="Shares" slices={toSlices([{ id: "a", label: "A", share: 75 }], "Rest")} />,
    );
    expect(screen.getByRole("img", { name: "Shares" })).toBeTruthy();
    expect(screen.getAllByRole("listitem").map((item) => item.textContent)).toEqual([
      "A75.0%",
      "Rest25.0%",
    ]);
  });

  it("draw bars from one zero line, whatever the signs", () => {
    const mixed = barGeometry([30, -10]);
    expect(mixed.zero).toBe(25);
    expect(mixed.of(30)).toEqual({ left: 25, width: 75 });
    expect(mixed.of(-10)).toEqual({ left: 0, width: 25 });
    expect(barGeometry([5, 10]).zero).toBe(0);
    expect(barGeometry([-5, -10]).zero).toBe(100);
    expect(barGeometry([0]).of(0).width).toBe(0);
  });

  it("name the provider where two quote one instrument", () => {
    const bars = returnBars(
      [row("BTC", "0.1"), row("BTC", "0.2", { provider: "ecb" }), row("SPY", null)],
      "1m",
    );
    expect(bars.map((bar) => bar.label)).toEqual(["BTC, ECB", "BTC, Twelve Data"]);
  });

  it("colour a month by its direction and leave out the first, which has no return", () => {
    const month = (period_start: string, value: string | null) =>
      ({ period_start, return: value, change: null }) as PeriodReturn;
    const [series] = monthlySeries(
      [month("2026-10-01", null), month("2026-11-01", "0.1"), month("2026-12-01", "-0.1")],
      false,
    );
    expect(series?.points.map((point) => point.value)).toEqual([0.1, -0.1]);
    expect(series?.points[0]?.color).not.toBe(series?.points[1]?.color);
  });

  it("count rows by kind, the most first", () => {
    const bars = countBars(["gap", "stale", "gap"], (kind) => kind);
    expect(bars.map((bar) => [bar.label, bar.value])).toEqual([
      ["gap", 2],
      ["stale", 1],
    ]);
  });

  it("use columns only for few values that start from zero", () => {
    expect(columnar({ unit: "percent", frequency: "quarterly" })).toBe(true);
    expect(columnar({ unit: "percent", frequency: "monthly" })).toBe(false);
    expect(columnar({ unit: "index_2021_100", frequency: "annual" })).toBe(false);
  });
});

it("starts a period on a UTC day, and the year to date on 1 January", () => {
  const now = Date.parse("2026-12-29T01:00:00Z");
  expect(periodStart("1w", now)).toBe("2026-12-22T00:00:00.000Z");
  expect(periodStart("ytd", now)).toBe("2026-01-01T00:00:00.000Z");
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
    render(
      <MemoryRouter>
        <DataTable columns={columns} label="Items" rowKey={(item) => item.name} rows={items} />
      </MemoryRouter>,
    );
    const names = () =>
      within(screen.getByRole("table", { name: "Items" }))
        .getAllByRole("rowheader")
        .map((cell) => cell.textContent);

    const header = screen.getByRole("button", { name: "Value" });
    await userEvent.click(header);
    expect(names()).toEqual(["nine", "ten", "none"]);
    await userEvent.click(header);
    expect(names()).toEqual(["ten", "nine", "none"]);
    expect(header.closest("th")?.getAttribute("aria-sort")).toBe("descending");
  });

  it("pick an instrument by keyboard, from the best matches", async () => {
    const one = (id: string, symbol: string, name: string) =>
      ({ id, symbol, name, asset_type: "crypto" }) as Instrument;
    const all = [one("1", "BNB/USDT", "BNB / Tether"), one("2", "ETH/USD", "Ethereum")];
    const onPick = vi.fn();
    render(<InstrumentPicker instruments={all} label="Find" onPick={onPick} />);
    const field = screen.getByRole("combobox", { name: "Find" });

    await userEvent.type(field, "eth");
    expect(screen.getAllByRole("option").map((option) => option.textContent)).toEqual([
      "ETH/USDEthereumCrypto",
      "BNB/USDTBNB / TetherCrypto",
    ]);
    await userEvent.keyboard("{ArrowDown}{Enter}");
    expect(onPick).toHaveBeenCalledWith("1");
    expect(field).toHaveProperty("value", "");
    expect(screen.queryByRole("listbox")).toBeNull();
  });

  it("give a table bar its value in words, and a dash where there is none", () => {
    render(<MeterCell label="Weight of A" max={1} text="25%" value={0.25} />);
    const meter = screen.getByRole("meter", { name: "Weight of A" });
    expect(meter.getAttribute("aria-valuetext")).toBe("25%");
    cleanup();
    render(<MeterCell label="Weight of A" max={1} text="0" value={null} />);
    expect(screen.queryByRole("meter")).toBeNull();
    expect(screen.getByText("–")).toBeTruthy();
  });

  it("choose with the arrow keys", async () => {
    const onChange = vi.fn();
    const options = [
      { id: "a", label: "A" },
      { id: "b", label: "B" },
    ];
    render(<Choice label="Letter" options={options} value="a" onChange={onChange} />);
    await userEvent.click(screen.getByRole("radio", { name: "A" }));
    await userEvent.keyboard("{ArrowRight}");
    expect(onChange).toHaveBeenLastCalledWith("b");
  });

  it("move between tabs with the arrow keys", async () => {
    const tabs = [
      { id: "a", label: "A" },
      { id: "b", label: "B" },
    ];
    const onChange = vi.fn();
    render(
      <Tabs label="Tabs" tabs={tabs} value="b" onChange={onChange}>
        Panel
      </Tabs>,
    );
    expect(screen.getByRole("tabpanel", { name: "B" }).textContent).toBe("Panel");
    await userEvent.click(screen.getByRole("tab", { name: "B" }));
    await userEvent.keyboard("{ArrowRight}");
    expect(onChange).toHaveBeenLastCalledWith("a");
  });
});
