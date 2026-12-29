import { describe, expect, it } from "vitest";
import {
  formatAge,
  formatChange,
  formatCompact,
  formatDay,
  formatPeriod,
  formatTime,
  formatValue,
} from "./format";

describe("values", () => {
  it("shows an absent value as a dash, never as zero", () => {
    expect(formatValue(null)).toBe("–");
    expect(formatChange(null)).toBe("–");
    expect(formatCompact(undefined)).toBe("–");
    expect(formatValue("0")).toBe("0.00");
  });

  it("keeps the decimals a value's size calls for", () => {
    expect(formatValue("88485.49000000")).toBe("88,485.49");
    expect(formatValue("1.10523")).toBe("1.1052");
    expect(formatValue("0.00001234")).toBe("0.000012");
    expect(formatValue("5.02", "percent")).toBe("5.02%");
  });
});

describe("changes", () => {
  it("writes returns in percent and yields in points", () => {
    expect(formatChange("0.0123")).toBe("+1.23%");
    expect(formatChange("-0.0123")).toBe("−1.23%");
    expect(formatChange("0.18", "points")).toBe("+0.18 pp");
  });

  it("gives a change that rounds to zero no sign", () => {
    expect(formatChange("-0.000001")).toBe("0.00%");
  });
});

describe("times", () => {
  // The tests run in New York time: a UTC day must not slip to the day before.
  it("are shown in UTC", () => {
    expect(new Date("2026-12-22T00:00:00Z").getDate()).toBe(21);
    expect(formatDay("2026-12-22T00:00:00Z")).toBe("22 Dec 2026");
    expect(formatTime("2026-12-22T14:05:00Z")).toBe("22 Dec, 14:05 UTC");
  });

  it("name the period of an economic value", () => {
    expect(formatPeriod("2026-01-01T00:00:00Z", "quarterly")).toBe("Q1 2026");
    expect(formatPeriod("2025-12-01T00:00:00Z", "monthly")).toBe("Dec 2025");
    expect(formatPeriod("2025-01-01T00:00:00Z", "annual")).toBe("2025");
  });

  it("say how old they are", () => {
    const now = Date.parse("2026-12-29T12:00:00Z");
    expect(formatAge("2026-12-29T11:58:00Z", now)).toBe("2 min ago");
    expect(formatAge("2026-12-28T12:00:00Z", now)).toBe("24 h ago");
    expect(formatAge("2026-12-23T12:00:00Z", now)).toBe("6 days ago");
    expect(formatAge(null, now)).toBe("never");
  });
});
