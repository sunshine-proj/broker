import { createYieldCurveChart, LineSeries } from "lightweight-charts";
import { useEffect, useRef } from "react";
import type { YieldCurvePoint } from "../api/queries";
import { CHART, seriesColor } from "../lib/colors";
import { formatDay, formatValue, toNumber } from "../lib/format";

const CURVES = [
  { key: "latest", name: "Latest" },
  { key: "week_ago", name: "A week earlier" },
  { key: "month_ago", name: "A month earlier" },
  { key: "year_ago", name: "A year earlier" },
] as const;

/** Yields by maturity, now and earlier. Show `YieldCurveTable` or a link to it nearby. */
export function YieldCurveChart({
  points,
  height = 280,
}: {
  points: YieldCurvePoint[];
  height?: number;
}) {
  const container = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!container.current || points.length === 0) return;
    const maturities = points.map((point) => point.maturity_months);
    const chart = createYieldCurveChart(container.current, {
      autoSize: true,
      layout: {
        background: { color: "transparent" },
        textColor: CHART.text,
        fontFamily: '"IBM Plex Sans", system-ui, sans-serif',
        fontSize: 11,
      },
      grid: { vertLines: { visible: false }, horzLines: { color: CHART.grid } },
      rightPriceScale: {
        visible: true,
        borderVisible: false,
        scaleMargins: { top: 0.08, bottom: 0.2 },
      },
      leftPriceScale: { visible: false },
      localization: { priceFormatter: (value: number) => `${value.toFixed(2)}%` },
      // The offset leaves room for the last maturity's marker.
      timeScale: { borderVisible: false, rightOffset: 8 },
      yieldCurve: {
        baseResolution: 1,
        minimumTimeRange: Math.max(...maturities),
        startTimeRange: 0,
      },
      handleScroll: false,
      handleScale: false,
    });
    // The latest curve is drawn last, on top.
    CURVES.toReversed().forEach(({ key }) => {
      const slot = CURVES.findIndex((curve) => curve.key === key);
      const line = chart.addSeries(LineSeries, {
        color: seriesColor(slot),
        lineWidth: 2,
        pointMarkersVisible: key === "latest",
        pointMarkersRadius: 4,
        priceLineVisible: false,
        lastValueVisible: false,
        priceFormat: {
          type: "custom",
          formatter: (v: number) => `${v.toFixed(2)}%`,
          minMove: 0.01,
        },
      });
      line.setData(
        points.flatMap((point) => {
          const value = toNumber(point[key]);
          return value === null ? [] : [{ time: point.maturity_months, value }];
        }),
      );
    });
    chart.timeScale().fitContent();
    return () => chart.remove();
  }, [points]);

  const first = points[0];
  if (!first) return null;
  return (
    <div>
      <ul className="mb-2 flex flex-wrap gap-x-5 gap-y-1 text-sm">
        {CURVES.map(({ key, name }, slot) => (
          <li key={key} className="flex items-center gap-2 text-muted">
            <span
              aria-hidden
              className="h-0.5 w-3 rounded-full"
              style={{ backgroundColor: seriesColor(slot) }}
            />
            {key === "latest" ? formatDay(first.day) : name}
          </li>
        ))}
      </ul>
      <div
        ref={container}
        aria-label={`${first.curve} yield curve by maturity`}
        role="img"
        style={{ height }}
      />
    </div>
  );
}

export function YieldCurveTable({ points }: { points: YieldCurvePoint[] }) {
  return (
    // biome-ignore lint/a11y/noNoninteractiveTabindex: scrolling it must work from the keyboard
    <section aria-label={`${points[0]?.curve} yields`} className="overflow-x-auto" tabIndex={0}>
      <table className="w-full text-sm tabular-nums">
        <thead className="text-xs text-muted">
          <tr>
            <th className="py-1.5 pe-3 text-start font-medium">Maturity</th>
            {CURVES.map((curve) => (
              <th key={curve.key} className="px-3 py-1.5 text-end font-medium">
                {curve.name}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {points.map((point) => (
            <tr key={point.symbol} className="border-t border-separator">
              <th className="py-1.5 pe-3 text-start font-normal" scope="row">
                {point.maturity}
              </th>
              {CURVES.map(({ key }) => (
                <td key={key} className="px-3 py-1.5 text-end">
                  {formatValue(point[key], "percent")}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </section>
  );
}
