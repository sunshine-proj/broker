import { useId } from "react";

/**
 * The shape of a series, without a scale: the numbers beside it carry the
 * values. It fills the width of its box unless given one.
 */
export function Sparkline({
  values,
  width,
  height = 28,
}: {
  values: number[];
  width?: number;
  height?: number;
}) {
  const id = useId();
  if (values.length < 2) return <span className="block" style={{ width, height }} />;
  const low = Math.min(...values);
  const span = Math.max(...values) - low;
  const x = (index: number) => (index / (values.length - 1)) * 100;
  const y = (value: number) =>
    span === 0 ? height / 2 : height - 2 - ((value - low) / span) * (height - 4);
  const line = values.map((value, i) => `${x(i).toFixed(2)},${y(value).toFixed(1)}`).join(" ");
  return (
    <svg
      aria-hidden="true"
      className="block w-full"
      height={height}
      preserveAspectRatio="none"
      style={{ width }}
      viewBox={`0 0 100 ${height}`}
    >
      <linearGradient id={id} x1="0" x2="0" y1="0" y2="1">
        <stop offset="0" stopColor="var(--chart)" stopOpacity="0.2" />
        <stop offset="1" stopColor="var(--chart)" stopOpacity="0" />
      </linearGradient>
      <polygon fill={`url(#${id})`} points={`0,${height} ${line} 100,${height}`} />
      <polyline
        className="stroke-chart"
        fill="none"
        points={line}
        strokeLinejoin="round"
        strokeWidth="1.5"
        vectorEffect="non-scaling-stroke"
      />
    </svg>
  );
}
