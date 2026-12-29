import { NONE } from "@shared/lib/format";
import { Meter, MeterIndicator, MeterTrack } from "@/components/ui/meter";

/** A table value with a bar that places it between zero and `max`. */
export function MeterCell({
  label,
  value,
  max,
  text,
}: {
  /** What is measured, for screen readers: the column and the row. */
  label: string;
  value: number | null;
  max: number;
  text: string;
}) {
  if (value === null || !(max > 0)) return <span className="text-muted-foreground">{NONE}</span>;
  return (
    <Meter
      aria-label={label}
      className="min-w-28 flex-row items-center gap-3"
      getAriaValueText={() => text}
      max={max}
      value={Math.min(value, max)}
    >
      <MeterTrack className="h-1.5 min-w-10 flex-1 rounded-full bg-chart/20">
        <MeterIndicator className="rounded-full bg-chart" />
      </MeterTrack>
      <span className="min-w-15 text-end">{text}</span>
    </Meter>
  );
}
