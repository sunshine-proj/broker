import { Button } from "@heroui/react";
import {
  AreaSeries,
  CandlestickSeries,
  createChart,
  HistogramSeries,
  type IChartApi,
  type ISeriesApi,
  LineSeries,
  type SeriesType,
  type Time,
  type UTCTimestamp,
} from "lightweight-charts";
import { Table2 } from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";
import { CHART } from "../lib/colors";
import { formatDay, formatTime, NONE } from "../lib/format";

export interface Point {
  /** ISO 8601. */
  time: string;
  value: number;
  /** Candles only; `value` is the close. */
  open?: number;
  high?: number;
  low?: number;
}

export interface Series {
  id: string;
  name: string;
  color: string;
  kind?: "line" | "area" | "bars" | "candles";
  points: Point[];
}

interface Props {
  label: string;
  series: Series[];
  format: (value: number) => string;
  /** Daily and longer data shows dates; intraday data shows times. */
  intraday?: boolean;
  height?: number;
  /** Replaces the default way of writing a point's time. */
  formatPoint?: (time: string) => string;
}

const TABLE_ROWS = 400;

const seconds = (time: string) => Math.floor(new Date(time).getTime() / 1000) as UTCTimestamp;

/** Ascending, one point per second: what the chart library requires. */
export function chartPoints(points: Point[]): (Point & { at: UTCTimestamp })[] {
  const byTime = new Map<number, Point & { at: UTCTimestamp }>();
  for (const point of points)
    byTime.set(seconds(point.time), { ...point, at: seconds(point.time) });
  return [...byTime.values()].sort((a, b) => a.at - b.at);
}

function addSeries(chart: IChartApi, series: Series, format: Props["format"]) {
  const shared = {
    priceFormat: { type: "custom" as const, formatter: format, minMove: 1e-8 },
    priceLineVisible: false,
    lastValueVisible: false,
  };
  const line = { ...shared, lineWidth: 2 as const, crosshairMarkerRadius: 4 };
  const points = chartPoints(series.points);
  const values = points.map((point) => ({ time: point.at as Time, value: point.value }));
  let api: ISeriesApi<SeriesType>;
  switch (series.kind) {
    case "candles":
      api = chart.addSeries(CandlestickSeries, {
        ...shared,
        upColor: CHART.up,
        downColor: CHART.down,
        wickUpColor: CHART.up,
        wickDownColor: CHART.down,
        borderVisible: false,
      });
      api.setData(
        points.map((point) => ({
          time: point.at as Time,
          open: point.open ?? point.value,
          high: point.high ?? point.value,
          low: point.low ?? point.value,
          close: point.value,
        })),
      );
      break;
    case "bars":
      api = chart.addSeries(HistogramSeries, { ...shared, color: series.color });
      api.setData(values);
      break;
    case "area":
      api = chart.addSeries(AreaSeries, {
        ...line,
        lineColor: series.color,
        topColor: `${series.color}26`,
        bottomColor: `${series.color}00`,
      });
      api.setData(values);
      break;
    default:
      api = chart.addSeries(LineSeries, { ...line, color: series.color });
      api.setData(values);
  }
  return api;
}

/**
 * Values over time on one axis, with a crosshair readout and a table of the
 * same values. The readout above the plot doubles as the legend.
 */
export function TimeChart({ label, series, format, intraday, height = 320, formatPoint }: Props) {
  const container = useRef<HTMLDivElement>(null);
  const [hovered, setHovered] = useState<number | null>(null);
  const [asTable, setAsTable] = useState(false);
  const writeTime = formatPoint ?? (intraday ? formatTime : formatDay);
  // The chart is rebuilt when its data changes, not when a parent re-renders.
  const formatters = useRef({ format, writeTime });
  formatters.current = { format, writeTime };

  const rows = useMemo(() => {
    const byTime = new Map<number, Map<string, number>>();
    for (const one of series) {
      for (const point of chartPoints(one.points)) {
        const row = byTime.get(point.at) ?? new Map<string, number>();
        row.set(one.id, point.value);
        byTime.set(point.at, row);
      }
    }
    return new Map([...byTime].sort(([a], [b]) => b - a));
  }, [series]);

  useEffect(() => {
    if (!container.current || asTable) return;
    const chart = createChart(container.current, {
      autoSize: true,
      layout: {
        background: { color: "transparent" },
        textColor: CHART.text,
        fontFamily: '"IBM Plex Sans", system-ui, sans-serif',
        fontSize: 11,
      },
      grid: { vertLines: { visible: false }, horzLines: { color: CHART.grid } },
      rightPriceScale: { borderVisible: false, scaleMargins: { top: 0.08, bottom: 0.08 } },
      timeScale: { borderVisible: false, timeVisible: Boolean(intraday), secondsVisible: false },
      crosshair: {
        vertLine: { color: CHART.crosshair, style: 0, labelBackgroundColor: "#2a2d35" },
        horzLine: { visible: false, labelVisible: false },
      },
      localization: {
        timeFormatter: (time: Time) =>
          formatters.current.writeTime(new Date(Number(time) * 1000).toISOString()),
      },
      // The page scrolls; charts zoom with a pinch or by dragging the axis.
      handleScroll: { mouseWheel: false, vertTouchDrag: false },
      handleScale: { mouseWheel: false },
    });
    for (const one of series) addSeries(chart, one, (value) => formatters.current.format(value));
    chart.timeScale().fitContent();
    chart.subscribeCrosshairMove((event) =>
      setHovered(event.time === undefined ? null : Number(event.time)),
    );
    return () => {
      chart.remove();
      setHovered(null);
    };
  }, [series, intraday, asTable]);

  const newest = rows.keys().next().value ?? null;
  const at = hovered !== null && rows.has(hovered) ? hovered : newest;
  const write = (time: number) => writeTime(new Date(time * 1000).toISOString());

  return (
    <div>
      <div className="mb-2 flex min-h-8 items-start justify-between gap-4">
        <ul className="flex flex-wrap items-baseline gap-x-5 gap-y-1 text-sm">
          {series.map((one) => {
            const value =
              hovered === null
                ? chartPoints(one.points).at(-1)?.value
                : at === null
                  ? undefined
                  : rows.get(at)?.get(one.id);
            return (
              <li key={one.id} className="flex items-baseline gap-2">
                <span
                  aria-hidden
                  className="h-0.5 w-3 self-center rounded-full"
                  style={{ backgroundColor: one.color }}
                />
                <span className="font-medium tabular-nums">
                  {value === undefined ? NONE : format(value)}
                </span>
                <span className="text-muted">{one.name}</span>
              </li>
            );
          })}
          <li className="text-muted tabular-nums">
            {hovered === null ? "Latest" : at === null ? "" : write(at)}
          </li>
        </ul>
        <Button
          aria-pressed={asTable}
          className="shrink-0"
          size="sm"
          variant="ghost"
          onPress={() => setAsTable(!asTable)}
        >
          <Table2 className="size-4" />
          {asTable ? "Chart" : "Table"}
        </Button>
      </div>
      {asTable ? (
        <section
          aria-label={`${label}, values`}
          className="overflow-auto"
          style={{ height }}
          // biome-ignore lint/a11y/noNoninteractiveTabindex: scrolling it must work from the keyboard
          tabIndex={0}
        >
          <table className="w-full text-sm tabular-nums">
            <thead className="sticky top-0 bg-surface text-xs text-muted">
              <tr>
                <th className="py-1.5 pe-3 text-start font-medium">{intraday ? "Time" : "Date"}</th>
                {series.map((one) => (
                  <th key={one.id} className="px-3 py-1.5 text-end font-medium">
                    {one.name}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {[...rows].slice(0, TABLE_ROWS).map(([time, values]) => (
                <tr key={time} className="border-t border-separator">
                  <td className="py-1.5 pe-3">{write(time)}</td>
                  {series.map((one) => {
                    const value = values.get(one.id);
                    return (
                      <td key={one.id} className="px-3 py-1.5 text-end">
                        {value === undefined ? NONE : format(value)}
                      </td>
                    );
                  })}
                </tr>
              ))}
            </tbody>
          </table>
          {rows.size > TABLE_ROWS && (
            <p className="py-2 text-xs text-muted">
              The newest {TABLE_ROWS} of {rows.size} rows. Choose a shorter range to see the rest.
            </p>
          )}
        </section>
      ) : (
        <div ref={container} aria-label={label} role="img" style={{ height }} />
      )}
    </div>
  );
}
