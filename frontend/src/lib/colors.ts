/**
 * Chart colours. The canvas needs plain hex, so the chart tokens live here.
 *
 * The series order is validated for colour-vision deficiencies on the card
 * surface (#15171c); keep the order, and never add a ninth.
 */
export const SERIES = [
  "#338ced",
  "#e76624",
  "#00a888",
  "#d28e05",
  "#e24d8b",
  "#0aac23",
  "#9887ef",
  "#eb6263",
] as const;

export const seriesColor = (slot: number): string => SERIES[slot % SERIES.length] ?? SERIES[0];

export const CHART = {
  text: "#9a9ea8",
  grid: "#22252c",
  crosshair: "#5a5f6b",
  up: "#0aac23",
  down: "#eb6263",
} as const;
