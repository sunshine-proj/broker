/** The API's resources as queries, with how often each is worth asking for again. */

import { keepPreviousData, useQueries, useQuery } from "@tanstack/react-query";
import { type Params, request, requestAll } from "./client";
import type { components } from "./schema";

type Schemas = components["schemas"];
export type AssetType = Schemas["AssetType"];
export type ObservationType = Schemas["ObservationType"];
export type Instrument = Schemas["InstrumentOut"];
export type Observation = Schemas["ObservationOut"];
export type Performance = Schemas["PerformanceOut"];
export type DailyClose = Schemas["DailyCloseOut"];
export type Candle = Schemas["CandleOut"];
export type PeriodReturn = Schemas["PeriodReturnOut"];
export type RelativePoint = Schemas["RelativePointOut"];
export type YieldCurvePoint = Schemas["YieldCurvePointOut"];
export type Spread = Schemas["SpreadOut"];
export type SpreadValue = Schemas["SpreadValueOut"];
export type Indicator = Schemas["IndicatorOut"];
export type IndicatorValue = Schemas["IndicatorValueOut"];
export type Watchlist = Schemas["WatchlistOut"];
export type Group = Schemas["GroupOut"];
export type PortfolioSummary = Schemas["PortfolioSummaryOut"];
export type Portfolio = Schemas["PortfolioOut"];
export type PortfolioValue = Schemas["PortfolioValueOut"];
export type Provider = Schemas["ProviderOut"];
export type Job = Schemas["JobStatusOut"];
export type Execution = Schemas["ExecutionOut"];
export type QualityIssue = Schemas["QualityIssueOut"];
export type User = Schemas["UserOut"];

const MINUTE = 60_000;
const DAY = 86_400_000;

/** Start of the UTC day `days` ago: stable within a day, so it can be part of a query key. */
export function daysAgo(days: number, now = Date.now()): string {
  return new Date(Math.floor(now / DAY) * DAY - days * DAY).toISOString();
}

function useList<T>(path: string, params: Params = {}, refresh = 5 * MINUTE, enabled = true) {
  return useQuery({
    queryKey: [path, params],
    queryFn: ({ signal }) => requestAll<T>(path, params, signal),
    refetchInterval: refresh,
    placeholderData: keepPreviousData,
    enabled,
  });
}

export const useMe = () =>
  useQuery({ queryKey: ["/auth/me"], queryFn: () => request<User>("/auth/me"), staleTime: DAY });

export const useInstruments = () =>
  useList<Instrument>("/instruments", { enabled: true }, 60 * MINUTE);

export const useLatest = (params: Params = {}, enabled = true) =>
  useList<Observation>("/prices/latest", params, MINUTE, enabled);

export const usePerformance = (params: Params = {}, enabled = true) =>
  useList<Performance>("/analytics/performance", params, MINUTE, enabled);

export const useHistory = (params: Params, enabled = true) =>
  useList<Observation>("/prices/history", params, MINUTE, enabled);

export const useDaily = (params: Params, enabled = true) =>
  useList<DailyClose>("/analytics/daily", params, 5 * MINUTE, enabled);

export const useCandles = (params: Params, enabled = true) =>
  useList<Candle>("/ohlcv", params, 30 * MINUTE, enabled);

export const useReturns = (params: Params, enabled = true) =>
  useList<PeriodReturn>("/analytics/returns", params, 30 * MINUTE, enabled);

export const useYieldCurves = () => useList<YieldCurvePoint>("/analytics/yield-curves");
export const useSpreads = () => useList<Spread>("/analytics/spreads");
export const useSpreadHistory = (name: string, start: string) =>
  useList<SpreadValue>(`/analytics/spreads/${name}`, { start }, 30 * MINUTE, name !== "");

export const useIndicators = () => useList<Indicator>("/indicators", { enabled: true });
export const useIndicatorValues = (code: string) =>
  useList<IndicatorValue>(`/indicators/${code}/observations`, {}, 60 * MINUTE, code !== "");

export const useWatchlists = () => useList<Watchlist>("/watchlists");
export const useGroups = () => useList<Group>("/groups");

export const usePortfolios = () => useList<PortfolioSummary>("/portfolios");
export const usePortfolio = (name: string) =>
  useQuery({
    queryKey: ["/portfolios", name],
    queryFn: ({ signal }) => request<Portfolio>(`/portfolios/${name}`, {}, { signal }),
    refetchInterval: 5 * MINUTE,
    enabled: name !== "",
  });
export const usePortfolioHistory = (name: string, start: string) =>
  useList<PortfolioValue>(`/portfolios/${name}/history`, { start }, 30 * MINUTE, name !== "");

export const useProviders = () => useList<Provider>("/providers", {}, MINUTE);
export const useJobs = () => useList<Job>("/collectors/status", {}, MINUTE);
export const useIssues = (params: Params = {}) =>
  useList<QualityIssue>("/quality/issues", params, MINUTE);
/** The newest runs only: the history is long and newest first. */
export const useExecutions = (params: Params = {}) =>
  useQuery({
    queryKey: ["/collectors/executions", params],
    queryFn: ({ signal }): Promise<Execution[]> =>
      request<{ items: Execution[] }>(
        "/collectors/executions",
        { ...params, limit: 100 },
        { signal },
      ).then((page) => page.items),
    refetchInterval: MINUTE,
    placeholderData: keepPreviousData,
  });

/** The API compares at most 50 instruments at a time. */
const RELATIVE_CHUNK = 50;

export function chunk<T>(items: T[], size: number): T[][] {
  return Array.from({ length: Math.ceil(items.length / size) }, (_, i) =>
    items.slice(i * size, (i + 1) * size),
  );
}

export const useRelative = (ids: string[], start: string) =>
  useQueries({
    queries: chunk([...ids].sort(), RELATIVE_CHUNK).map((instrument_id) => ({
      queryKey: ["/analytics/relative", instrument_id, start],
      queryFn: ({ signal }: { signal: AbortSignal }) =>
        requestAll<RelativePoint>("/analytics/relative", { instrument_id, start }, signal),
      staleTime: 5 * MINUTE,
      placeholderData: keepPreviousData,
    })),
    combine: (results) => ({
      data: results.flatMap((result) => result.data ?? []),
      isPending: results.some((result) => result.isPending),
      error: results.find((result) => result.error)?.error ?? null,
    }),
  });

export function runJob(job: string, adminKey: string) {
  return request<Schemas["RunAccepted"]>(
    `/collectors/${encodeURIComponent(job)}/run`,
    {},
    { method: "POST", headers: { "X-API-Key": adminKey } },
  );
}
