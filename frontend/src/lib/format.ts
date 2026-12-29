/**
 * Values as text. The API sends decimals as strings; they become numbers only
 * here, for display. An absent value is a dash, never a zero.
 */

const LOCALE = "en-GB";
export const NONE = "–";

type Decimal = string | null | undefined;

export function toNumber(value: Decimal): number | null {
  if (value === null || value === undefined || value === "") return null;
  const number = Number(value);
  return Number.isFinite(number) ? number : null;
}

function digits(magnitude: number): number {
  if (magnitude >= 1000) return 2;
  if (magnitude >= 10) return 2;
  if (magnitude >= 0.1) return 4;
  return 6;
}

/** A plain number with as many decimals as its size makes useful. */
export function formatNumber(value: number, fraction = digits(Math.abs(value))): string {
  return value.toLocaleString(LOCALE, {
    minimumFractionDigits: Math.min(fraction, 2),
    maximumFractionDigits: fraction,
  });
}

/** A value in its unit: `5.02%`, `728.70`. Currencies are named beside it, not in it. */
export function formatValue(value: Decimal, unit = "currency"): string {
  const number = toNumber(value);
  if (number === null) return NONE;
  if (unit.startsWith("percent")) return `${formatNumber(number, 2)}%`;
  return formatNumber(number);
}

export function formatCompact(value: Decimal): string {
  const number = toNumber(value);
  if (number === null) return NONE;
  return number.toLocaleString(LOCALE, { notation: "compact", maximumFractionDigits: 2 });
}

function signed(number: number, fraction: number): string {
  // toFixed first: a change that rounds to zero has no sign.
  const rounded = Number(number.toFixed(fraction));
  const text = Math.abs(rounded).toLocaleString(LOCALE, {
    minimumFractionDigits: fraction,
    maximumFractionDigits: fraction,
  });
  return rounded > 0 ? `+${text}` : rounded < 0 ? `−${text}` : text;
}

/** A change: returns are fractions shown in percent; yields and rates move in points. */
export function formatChange(value: Decimal, measuredIn: "return" | "points" = "return"): string {
  const number = toNumber(value);
  if (number === null) return NONE;
  return measuredIn === "return" ? `${signed(number * 100, 2)}%` : `${signed(number, 2)} pp`;
}

/** Annualised volatility: a share for prices, percentage points for yields and rates. */
export function formatVolatility(value: Decimal, measuredIn: "return" | "points"): string {
  const number = toNumber(value);
  if (number === null) return NONE;
  return measuredIn === "points" ? `${formatNumber(number, 2)} pp` : formatShare(value);
}

export function formatSigned(value: Decimal, fraction = 2): string {
  const number = toNumber(value);
  return number === null ? NONE : signed(number, fraction);
}

/** A share of a whole, from a fraction, without a sign. */
export function formatShare(value: Decimal): string {
  const number = toNumber(value);
  return number === null ? NONE : `${formatNumber(number * 100, 1)}%`;
}

type Time = string | null | undefined;

const day = new Intl.DateTimeFormat(LOCALE, {
  day: "numeric",
  month: "short",
  year: "numeric",
  timeZone: "UTC",
});
const minute = new Intl.DateTimeFormat(LOCALE, {
  day: "numeric",
  month: "short",
  hour: "2-digit",
  minute: "2-digit",
  timeZone: "UTC",
});

/** Every time shown is UTC, as stored. */
export const formatDay = (value: Time) => (value ? day.format(new Date(value)) : NONE);
export const formatTime = (value: Time) => (value ? `${minute.format(new Date(value))} UTC` : NONE);

/** The period an economic value refers to, as its frequency names it. */
export function formatPeriod(value: Time, frequency: string): string {
  if (!value) return NONE;
  const date = new Date(value);
  const year = date.getUTCFullYear();
  if (frequency === "annual") return String(year);
  if (frequency === "quarterly") return `Q${Math.floor(date.getUTCMonth() / 3) + 1} ${year}`;
  if (frequency === "monthly") {
    return date.toLocaleDateString(LOCALE, { month: "short", year: "numeric", timeZone: "UTC" });
  }
  return formatDay(value);
}

export function formatAge(value: Time, now = Date.now()): string {
  if (!value) return "never";
  const minutes = Math.round((now - new Date(value).getTime()) / 60_000);
  if (minutes < 1) return "just now";
  if (minutes < 60) return `${minutes} min ago`;
  const hours = Math.round(minutes / 60);
  if (hours < 48) return `${hours} h ago`;
  return `${Math.round(hours / 24)} days ago`;
}

/** `trailing_stop` as `Trailing stop`. */
export function humanize(code: string): string {
  const text = code.replaceAll("_", " ");
  return text.charAt(0).toUpperCase() + text.slice(1);
}
