import {
  daysAgo,
  type Instrument,
  type RelativePoint,
  useInstruments,
  useRelative,
} from "@shared/api/queries";
import { SERIES, seriesColor } from "@shared/lib/colors";
import { formatNumber } from "@shared/lib/format";
import { X } from "lucide-react";
import { useMemo, useState } from "react";
import { useSearchParams } from "react-router";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { TimeChart } from "../components/charts/TimeChart";
import { InstrumentPicker } from "../components/InstrumentPicker";
import { Choice, Empty, Loaded, Page, Panel } from "../components/Page";

const RANGES = [
  { id: "1m", label: "1M", days: 31 },
  { id: "3m", label: "3M", days: 92 },
  { id: "6m", label: "6M", days: 183 },
  { id: "1y", label: "1Y", days: 365 },
] as const;
type RangeId = (typeof RANGES)[number]["id"];
const DEFAULTS = ["SPY", "BTC/USD", "XAU/USD"];

/** Yields and rates move in points and have no return to rebase. */
const comparable = (one: Instrument) =>
  one.asset_type !== "government_bond_yield" && one.asset_type !== "interest_rate";

/**
 * The chosen instruments by colour slot. Adding one takes the first free slot
 * and removing one leaves a gap, so the others keep their colours.
 */
export function toggleSlot(slots: string[], id: string): string[] {
  if (slots.includes(id)) return slots.map((one) => (one === id ? "" : one));
  const free = slots.indexOf("");
  if (free >= 0) return slots.with(free, id);
  return slots.length < SERIES.length ? [...slots, id] : slots;
}

/** One provider per instrument: the one with the most values in the range. */
export function mainSeries(points: RelativePoint[], id: string): RelativePoint[] {
  const byProvider = Map.groupBy(
    points.filter((point) => point.instrument_id === id),
    (point) => point.provider,
  );
  return [...byProvider.values()].sort((a, b) => b.length - a.length)[0] ?? [];
}

export default function Compare() {
  const instruments = useInstruments();
  const [search, setSearch] = useSearchParams();
  const [rangeId, setRange] = useState<RangeId>("3m");
  const range = RANGES.find((one) => one.id === rangeId) ?? RANGES[1];
  const choices = useMemo(() => (instruments.data ?? []).filter(comparable), [instruments.data]);
  const byId = useMemo(() => new Map(choices.map((one) => [one.id, one])), [choices]);

  const inUrl = search.get("ids");
  const slots = useMemo(() => {
    if (inUrl !== null) return inUrl.split(",").map((id) => (byId.has(id) ? id : ""));
    return DEFAULTS.flatMap((symbol) => choices.find((one) => one.symbol === symbol)?.id ?? []);
  }, [inUrl, byId, choices]);
  const chosen = slots.filter(Boolean);
  const toggle = (id: string) =>
    setSearch({ ids: toggleSlot(slots, id).join(",") }, { replace: true });

  const relative = useRelative(chosen, daysAgo(range.days));
  const { series, providers } = useMemo(() => {
    const found = slots.flatMap((id, slot) => {
      const points = id ? mainSeries(relative.data, id) : [];
      const symbol = byId.get(id)?.symbol;
      return symbol && points.length > 0 ? [{ id, slot, symbol, points }] : [];
    });
    return {
      providers: found.flatMap((one) => one.points.slice(0, 1).map((point) => point.provider)),
      series: found.map(({ id, slot, symbol, points }) => ({
        id,
        name: symbol,
        color: seriesColor(slot),
        points: points.flatMap((point) =>
          point.rebased === null ? [] : [{ time: point.day, value: Number(point.rebased) }],
        ),
      })),
    };
  }, [slots, relative.data, byId]);

  const full = chosen.length >= SERIES.length;
  return (
    <Page
      description="Daily closes rebased to 100 at each series' first close in the range, each in its own currency."
      providers={providers}
      title="Compare"
    >
      <Loaded height={520} query={instruments}>
        <Panel>
          <div className="mb-4 flex flex-wrap items-center gap-x-5 gap-y-3">
            <Choice label="Range" options={RANGES} value={rangeId} onChange={setRange} />
            <InstrumentPicker
              keepFocus
              className="w-72"
              instruments={choices.filter((one) => !chosen.includes(one.id))}
              isDisabled={full}
              label={full ? "Eight is the most" : "Add an instrument"}
              onPick={toggle}
            />
            {chosen.length > 0 && (
              <ul aria-label="Compared instruments" className="flex flex-wrap gap-2">
                {chosen.map((id) => {
                  const symbol = byId.get(id)?.symbol ?? id;
                  return (
                    <li key={id}>
                      <Badge className="pe-0.5" size="lg" variant="secondary">
                        {symbol}
                        <Button
                          aria-label={`Remove ${symbol}`}
                          className="size-5 sm:size-4.5"
                          size="icon-xs"
                          variant="ghost"
                          onClick={() => toggle(id)}
                        >
                          <X aria-hidden />
                        </Button>
                      </Badge>
                    </li>
                  );
                })}
              </ul>
            )}
          </div>
          {chosen.length === 0 ? (
            <Empty title="Nothing to compare yet">Add up to eight instruments above.</Empty>
          ) : (
            <Loaded height={420} query={relative}>
              {series.length === 0 ? (
                <Empty title="No daily closes in this range">Choose a longer range.</Empty>
              ) : (
                <TimeChart
                  format={(value) => formatNumber(value, 1)}
                  height={400}
                  label="Relative performance, rebased to 100"
                  series={series}
                />
              )}
            </Loaded>
          )}
        </Panel>
      </Loaded>
    </Page>
  );
}
