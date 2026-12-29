/** The shape of a series, without a scale. The numbers beside it carry the values. */
export function Sparkline({
  values,
  width = 96,
  height = 24,
  className = "",
}: {
  values: number[];
  width?: number;
  height?: number;
  className?: string;
}) {
  if (values.length < 2) return <span className="inline-block" style={{ width, height }} />;
  const low = Math.min(...values);
  const span = Math.max(...values) - low;
  const inset = 3;
  const x = (index: number) => inset + (index / (values.length - 1)) * (width - 2 * inset);
  const y = (value: number) =>
    span === 0 ? height / 2 : height - inset - ((value - low) / span) * (height - 2 * inset);
  const last = values.length - 1;
  return (
    <svg
      aria-hidden="true"
      className={className}
      height={height}
      viewBox={`0 0 ${width} ${height}`}
      width={width}
    >
      <polyline
        className="stroke-muted"
        fill="none"
        points={values.map((value, i) => `${x(i).toFixed(1)},${y(value).toFixed(1)}`).join(" ")}
        strokeLinejoin="round"
        strokeWidth="1.5"
      />
      <circle className="fill-foreground" cx={x(last)} cy={y(values[last] ?? low)} r="2" />
    </svg>
  );
}
