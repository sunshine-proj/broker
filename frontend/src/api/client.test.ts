import { afterEach, describe, expect, it, vi } from "vitest";
import { type ApiError, loginUrl, queryString, request, requestAll } from "./client";
import { chunk, daysAgo } from "./queries";

const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status });

afterEach(() => vi.unstubAllGlobals());

describe("requests", () => {
  it("repeat list parameters and leave out empty ones", () => {
    expect(queryString({ symbol: ["BTC/USD", "SPY"], provider: undefined, limit: 5 })).toBe(
      "?symbol=BTC%2FUSD&symbol=SPY&limit=5",
    );
    expect(queryString({})).toBe("");
  });

  it("follow every page", async () => {
    const fetch = vi
      .fn()
      .mockResolvedValueOnce(json({ items: [1, 2], has_more: true }))
      .mockResolvedValueOnce(json({ items: [3], has_more: false }));
    vi.stubGlobal("fetch", fetch);

    expect(await requestAll("/prices/latest")).toEqual([1, 2, 3]);
    expect(fetch.mock.calls.map(([url]) => url)).toEqual([
      "/api/v1/prices/latest?limit=1000&offset=0",
      "/api/v1/prices/latest?limit=1000&offset=1000",
    ]);
  });

  it("say so instead of showing part of a range that is too long", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => json({ items: [1], has_more: true })),
    );
    await expect(requestAll("/prices/history", {}, undefined, 2)).rejects.toMatchObject({
      code: "too_much_data",
    });
  });

  it("carry the API's error code and message", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => json({ error: { code: "invalid_api_key", message: "Wrong key." } }, 401)),
    );
    await expect(request("/x")).rejects.toMatchObject({
      status: 401,
      code: "invalid_api_key",
      message: "Wrong key.",
    } satisfies Partial<ApiError>);
  });

  it("report an unreachable server", async () => {
    vi.stubGlobal("fetch", vi.fn().mockRejectedValue(new TypeError("Failed to fetch")));
    await expect(request("/x")).rejects.toMatchObject({ code: "unreachable" });
  });
});

it("signing in leads back to the page asked for", () => {
  expect(loginUrl({ pathname: "/app/rates", search: "?a=1&b=2" })).toBe(
    "/auth/login?next=%2Fapp%2Frates%3Fa%3D1%26b%3D2",
  );
});

it("ranges start at a UTC midnight, so queries stay cached through the day", () => {
  const start = daysAgo(30, Date.parse("2026-12-29T08:24:00Z"));
  expect(start).toBe("2026-11-29T00:00:00.000Z");
  expect(daysAgo(30, Date.parse("2026-12-29T23:59:00Z"))).toBe(start);
});

it("splits instruments into requests of the size the API allows", () => {
  expect(chunk([1, 2, 3, 4, 5], 2)).toEqual([[1, 2], [3, 4], [5]]);
  expect(chunk([], 2)).toEqual([]);
});
