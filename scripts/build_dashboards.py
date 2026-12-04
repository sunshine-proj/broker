#!/usr/bin/env python3
"""Generate the Grafana dashboards in grafana/dashboards/.

The dashboards are built from shared panel definitions, on top of the
reporting views created by migration 0005, so every dashboard reads data the
same way. Edit this script, not the JSON, then regenerate:

    python3 scripts/build_dashboards.py          # write the files
    python3 scripts/build_dashboards.py --check  # fail if they are out of date

Standard library only, so it runs without the backend's environment.
"""

import argparse
import json
import sys
from collections.abc import Iterable
from pathlib import Path
from typing import Any

OUTPUT = Path(__file__).resolve().parents[1] / "grafana" / "dashboards"

DATASOURCE = {"type": "grafana-postgresql-datasource", "uid": "marketdata"}
PROMETHEUS = {"type": "prometheus", "uid": "prometheus"}
TAG = "market-data"
SCHEMA_VERSION = 41

# Shown wherever a provider's data is displayed, as its licence requires.
ATTRIBUTION = {
    "twelve_data": (
        "Stock, ETF, intraday currency and gold data: [Twelve Data](https://twelvedata.com)."
    ),
    "binance": "Exchange prices: [Binance](https://www.binance.com) spot market.",
    "coingecko": "**Powered by [CoinGecko](https://www.coingecko.com)**",
    "ecb": (
        "Source: [European Central Bank](https://data.ecb.europa.eu). ECB reference rates "
        "are published for information purposes only."
    ),
    "fred": (
        "**This product uses the FRED® API but is not endorsed or certified by the Federal "
        "Reserve Bank of St. Louis.** Underlying data: US Treasury, Federal Reserve Board, "
        "BLS, BEA, via [FRED](https://fred.stlouisfed.org)."
    ),
    # The notice the New York Fed's Terms of Use require for reference rates.
    "nyfed": (
        "SOFR, EFFR and OBFR are subject to the [Terms of Use](https://www.newyorkfed.org/"
        "privacy/termsofuse.html) posted at newyorkfed.org. The New York Fed is not responsible "
        "for publication of these rates by this platform, does not sanction or endorse any "
        "particular republication, and has no liability for your use. SOFR is calculated using "
        "data provided under a license granted to the New York Fed by DTCC Solutions LLC."
    ),
    "us_treasury": (
        "Source: [U.S. Department of the Treasury](https://home.treasury.gov), "
        "Daily Treasury Par Yield Curve Rates."
    ),
}

PRICE_LIKE = "('price', 'nav', 'rate', 'yield', 'index_level')"

Panel = dict[str, Any]


# --- Building blocks -------------------------------------------------------------------------


def sql(text: str) -> str:
    """Strip indentation so the stored SQL reads cleanly in Grafana's editor."""
    lines = [line for line in text.strip("\n").split("\n")]
    indent = min(len(line) - len(line.lstrip()) for line in lines if line.strip())
    return "\n".join(line[indent:] for line in lines)


def target(query: str, fmt: str = "table", ref: str = "A") -> dict[str, Any]:
    return {
        "refId": ref,
        "datasource": DATASOURCE,
        "editorMode": "code",
        "format": fmt,
        "rawQuery": True,
        "rawSql": sql(query),
    }


def prom(expr: str, legend: str = "", *, instant: bool = False, ref: str = "A") -> dict[str, Any]:
    """A Prometheus query: a range for charts, or an instant value for tables and stats."""
    return {
        "refId": ref,
        "datasource": PROMETHEUS,
        "editorMode": "code",
        "expr": " ".join(expr.split()),
        "legendFormat": legend or "__auto",
        "range": not instant,
        "instant": instant,
        "format": "table" if instant else "time_series",
    }


def prom_chart(title: str, *queries: dict[str, Any], **kwargs: Any) -> Panel:
    """A time series chart of Prometheus queries."""
    kwargs.setdefault(
        "custom", {"lineWidth": 1, "fillOpacity": 0, "showPoints": "never"}
    )
    kwargs.setdefault(
        "options",
        {
            "legend": {"displayMode": "table", "placement": "right", "calcs": ["lastNotNull"]},
            "tooltip": {"mode": "multi", "sort": "desc"},
        },
    )
    item = panel("timeseries", title, list(queries), **kwargs)
    item["datasource"] = PROMETHEUS
    return item


def prom_stat(title: str, *queries: dict[str, Any], **kwargs: Any) -> Panel:
    kwargs.setdefault(
        "options",
        {
            "reduceOptions": {"calcs": ["lastNotNull"], "fields": "", "values": False},
            "textMode": "value_and_name",
            "colorMode": "background",
            "graphMode": "none",
        },
    )
    item = panel("stat", title, list(queries), **kwargs)
    item["datasource"] = PROMETHEUS
    return item


def prom_table(title: str, query: dict[str, Any], **kwargs: Any) -> Panel:
    kwargs.setdefault("options", {"showHeader": True, "cellHeight": "sm"})
    item = panel("table", title, [query], **kwargs)
    item["datasource"] = PROMETHEUS
    item["transformations"] = [
        {
            "id": "organize",
            "options": {"excludeByName": {"Time": True, "__name__": True, "job": True,
                                          "instance": True, "alertstate": True}},
        }
    ]
    return item


def thresholds(*steps: tuple[str, float | None]) -> dict[str, Any]:
    return {"mode": "absolute", "steps": [{"color": c, "value": v} for c, v in steps]}


def override(field: str, **properties: Any) -> dict[str, Any]:
    return {
        "matcher": {"id": "byName", "options": field},
        "properties": [{"id": key.replace("__", "."), "value": v} for key, v in properties.items()],
    }


def age_override(field: str, warn: int, crit: int) -> dict[str, Any]:
    """Colour an age in seconds green, orange past `warn` and red past `crit`."""
    return override(
        field,
        unit="s",
        decimals=0,
        custom__cellOptions={"type": "color-background", "mode": "basic"},
        thresholds=thresholds(("green", None), ("orange", warn), ("red", crit)),
    )


def panel(
    kind: str,
    title: str,
    queries: list[dict[str, Any]] | None = None,
    *,
    width: int = 24,
    height: int = 8,
    description: str = "",
    unit: str | None = None,
    decimals: int | None = None,
    overrides: list[dict[str, Any]] | None = None,
    options: dict[str, Any] | None = None,
    custom: dict[str, Any] | None = None,
    mappings: list[dict[str, Any]] | None = None,
) -> Panel:
    defaults: dict[str, Any] = {}
    if unit is not None:
        defaults["unit"] = unit
    if decimals is not None:
        defaults["decimals"] = decimals
    if custom:
        defaults["custom"] = custom
    if mappings:
        defaults["mappings"] = mappings
    result: Panel = {
        "type": kind,
        "title": title,
        "description": description,
        "gridPos": {"w": width, "h": height},
        "fieldConfig": {"defaults": defaults, "overrides": overrides or []},
        "options": options or {},
    }
    if queries is not None:
        result["datasource"] = DATASOURCE
        result["targets"] = queries
    return result


def table(title: str, query: str, **kwargs: Any) -> Panel:
    kwargs.setdefault("options", {"showHeader": True, "cellHeight": "sm"})
    return panel("table", title, [target(query)], **kwargs)


def timeseries(
    title: str, query: str, *, step: bool = False, bars: bool = False, **kwargs: Any
) -> Panel:
    custom: dict[str, Any] = {"lineWidth": 1, "fillOpacity": 0, "showPoints": "never"}
    if step:
        custom["lineInterpolation"] = "stepAfter"
    if bars:
        custom.update({"drawStyle": "bars", "fillOpacity": 80, "stacking": {"mode": "normal"}})
    kwargs.setdefault("custom", custom)
    kwargs.setdefault(
        "options",
        {
            "legend": {"displayMode": "table", "placement": "right", "calcs": ["lastNotNull"]},
            "tooltip": {"mode": "multi", "sort": "desc"},
        },
    )
    return panel("timeseries", title, [target(query, "time_series")], **kwargs)


def text(title: str, content: str, height: int = 3) -> Panel:
    return panel(
        "text", title, height=height, options={"mode": "markdown", "content": content.strip()}
    )


def attribution(*providers: str) -> Panel:
    lines = "  \n".join(ATTRIBUTION[p] for p in providers)
    return text("Data sources", lines, height=2 + len(providers))


def freshness(title: str, where: str, warn: int, crit: int, description: str) -> Panel:
    """When each kind of data last changed; the age column is coloured by the thresholds."""
    return table(
        title,
        f"""
        SELECT provider AS "Provider",
               asset_type || ' ' || observation_type AS "Data",
               series AS "Series",
               last_observed_at AS "Latest value at",
               last_ingested_at AS "Collected at",
               age_seconds AS "Age"
          FROM v_data_freshness
         WHERE {where}
         ORDER BY provider, asset_type, observation_type
        """,
        description=description,
        overrides=[age_override("Age", warn, crit)],
        height=6,
    )


def variable(
    name: str, label: str, query: str, *, multi: bool = True, include_all: bool = True
) -> dict[str, Any]:
    return {
        "name": name,
        "label": label,
        "type": "query",
        "datasource": DATASOURCE,
        "query": sql(query),
        "definition": sql(query),
        "refresh": 1,
        "sort": 0,
        "multi": multi,
        "includeAll": include_all and multi,
        "current": {},
        "options": [],
    }


def layout(panels: Iterable[Panel]) -> list[Panel]:
    """Place panels left to right, wrapping at 24 columns, and number them."""
    placed, x, y, row_height = [], 0, 0, 0
    for number, item in enumerate(panels, start=1):
        width, height = item["gridPos"]["w"], item["gridPos"]["h"]
        if x + width > 24:
            x, y, row_height = 0, y + row_height, 0
        item["gridPos"] = {"x": x, "y": y, "w": width, "h": height}
        item["id"] = number
        placed.append(item)
        x += width
        row_height = max(row_height, height)
    return placed


def dashboard(
    uid: str,
    title: str,
    description: str,
    panels: Iterable[Panel],
    *,
    variables: Iterable[dict[str, Any]] = (),
    time_from: str = "now-7d",
    refresh: str = "5m",
) -> dict[str, Any]:
    return {
        "uid": uid,
        "title": title,
        "description": description,
        "tags": [TAG],
        "timezone": "utc",
        "editable": False,
        "graphTooltip": 1,
        "schemaVersion": SCHEMA_VERSION,
        "version": 1,
        "time": {"from": time_from, "to": "now"},
        "refresh": refresh,
        "timepicker": {
            "refresh_intervals": ["1m", "5m", "15m", "1h", "6h", "1d"],
        },
        "links": [
            {
                "type": "dashboards",
                "tags": [TAG],
                "asDropdown": True,
                "title": "Market Data dashboards",
                "keepTime": True,
                "includeVars": False,
            }
        ],
        "annotations": {"list": []},
        "templating": {"list": list(variables)},
        "panels": layout(panels),
    }


# --- Shared panels ----------------------------------------------------------------------------


def latest_table(title: str, where: str, value_label: str = "Value", **kwargs: Any) -> Panel:
    """The newest value of each series, with its provider, kind, freshness and age."""
    return table(
        title,
        f"""
        SELECT symbol AS "Symbol",
               instrument_name AS "Name",
               provider AS "Provider",
               value AS "{value_label}",
               coalesce(currency, unit) AS "Unit",
               quote_kind AS "Kind",
               freshness AS "Freshness",
               observed_at AS "Observed",
               age_seconds AS "Age"
          FROM v_latest_observation
         WHERE {where}
         ORDER BY symbol, provider
        """,
        overrides=[override("Age", unit="s", decimals=0)],
        **kwargs,
    )


def series_chart(title: str, where: str, **kwargs: Any) -> Panel:
    """One line per instrument and provider; providers are never merged."""
    return timeseries(
        title,
        f"""
        SELECT observed_at AS "time",
               symbol || ' · ' || provider AS metric,
               value
          FROM v_observation
         WHERE $__timeFilter(observed_at)
           AND {where}
         ORDER BY 1
        """,
        **kwargs,
    )


def performance_chart(title: str, where: str, **kwargs: Any) -> Panel:
    """Change since the start of the time range, in percent, so instruments compare."""
    return timeseries(
        title,
        f"""
        SELECT observed_at AS "time",
               symbol || ' · ' || provider AS metric,
               (value / first_value(value) OVER (
                    PARTITION BY symbol, provider ORDER BY observed_at) - 1) * 100 AS value
          FROM v_observation
         WHERE $__timeFilter(observed_at)
           AND {where}
         ORDER BY 1
        """,
        unit="percent",
        decimals=2,
        description="Change since the first value in the selected time range.",
        **kwargs,
    )


# --- Dashboards --------------------------------------------------------------------------------


def global_overview() -> dict[str, Any]:
    return dashboard(
        "market-overview",
        "Global Market Overview",
        "Latest values across every asset class, relative performance and data freshness.",
        [
            attribution("twelve_data", "coingecko", "binance", "ecb", "nyfed", "us_treasury", "fred"),
            panel(
                "stat",
                "Key values",
                [
                    target(
                        f"""
                        SELECT observed_at AS "time", symbol || ' · ' || provider AS metric, value
                          FROM v_latest_observation
                         WHERE symbol IN ('BTC/USD', 'EUR/USD', 'XAU/USD', 'ESTR', 'SOFR', 'US10Y', 'SPY')
                           AND observation_type IN {PRICE_LIKE}
                         ORDER BY 1
                        """,
                        "time_series",
                    )
                ],
                height=4,
                description="Latest value of a few benchmarks, from each provider.",
                options={
                    "reduceOptions": {"calcs": ["lastNotNull"], "fields": "", "values": False},
                    "textMode": "value_and_name",
                    "colorMode": "none",
                    "graphMode": "none",
                },
            ),
            performance_chart(
                "Relative performance",
                f"symbol IN (${{instrument:sqlstring}}) AND observation_type IN {PRICE_LIKE}",
                height=10,
            ),
            latest_table(
                "Latest values",
                f"observation_type IN {PRICE_LIKE}",
                height=12,
                description="Values from different providers are listed separately.",
            ),
            freshness(
                "Data freshness",
                "true",
                warn=86400,
                crit=4 * 86400,
                description=(
                    "Age of the newest value per provider and kind of data. Daily and weekend "
                    "data is up to a few days old by design."
                ),
            ),
        ],
        variables=[
            variable(
                "instrument",
                "Instruments",
                f"""
                SELECT DISTINCT symbol FROM v_latest_observation
                 WHERE observation_type IN {PRICE_LIKE} ORDER BY 1
                """,
            )
        ],
    )


def listed_market(uid: str, title: str, asset_type: str) -> dict[str, Any]:
    where = f"asset_type = '{asset_type}'"
    return dashboard(
        uid,
        title,
        f"Prices and daily candles of the tracked {asset_type} instruments.",
        [
            attribution("twelve_data"),
            latest_table(
                "Latest prices",
                f"{where} AND observation_type = 'price' AND symbol IN (${{symbol:sqlstring}})",
                "Price",
                width=14,
                height=9,
            ),
            table(
                "Daily change",
                f"""
                SELECT symbol AS "Symbol",
                       timestamp AS "Day",
                       close AS "Close",
                       (close / previous_close - 1) * 100 AS "Change"
                  FROM (
                        SELECT symbol, provider, timestamp, close,
                               lag(close) OVER w AS previous_close,
                               row_number() OVER (PARTITION BY symbol, provider
                                                  ORDER BY timestamp DESC) AS newest
                          FROM v_candle
                         WHERE {where} AND interval = '1day'
                           AND timestamp > now() - interval '15 days'
                        WINDOW w AS (PARTITION BY symbol, provider ORDER BY timestamp)
                       ) c
                 WHERE newest = 1 AND symbol IN (${{symbol:sqlstring}})
                 ORDER BY "Change" DESC NULLS LAST
                """,
                width=10,
                height=9,
                description="Last daily close against the one before.",
                overrides=[
                    override(
                        "Change",
                        unit="percent",
                        decimals=2,
                        custom__cellOptions={"type": "color-text"},
                        thresholds=thresholds(("red", None), ("green", 0)),
                    )
                ],
            ),
            series_chart(
                "Price",
                f"{where} AND observation_type = 'price' AND symbol IN (${{symbol:sqlstring}})",
                height=9,
                width=12,
            ),
            performance_chart(
                "Relative performance",
                f"{where} AND observation_type = 'price' AND symbol IN (${{symbol:sqlstring}})",
                height=9,
                width=12,
            ),
            panel(
                "candlestick",
                "Daily candles: $candle_symbol",
                [
                    target(
                        f"""
                        SELECT timestamp AS "time", open, high, low, close, volume
                          FROM v_candle
                         WHERE {where} AND interval = '1day'
                           AND symbol = ${{candle_symbol:sqlstring}}
                           AND $__timeFilter(timestamp)
                         ORDER BY 1
                        """
                    )
                ],
                height=10,
                description="Closed daily candles, unadjusted, dated by the trading day.",
                options={"mode": "candles+volume", "candleStyle": "candles", "colorStrategy": "open-close"},
            ),
            freshness(
                "Data freshness",
                where,
                warn=2 * 86400,
                crit=4 * 86400,
                description="Prices only change while the market is open, so weekends age the data.",
            ),
        ],
        variables=[
            variable(
                "symbol",
                "Symbols",
                f"SELECT DISTINCT symbol FROM v_latest_observation WHERE {where} ORDER BY 1",
            ),
            variable(
                "candle_symbol",
                "Candles for",
                f"SELECT DISTINCT symbol FROM v_latest_observation WHERE {where} ORDER BY 1",
                multi=False,
            ),
        ],
        time_from="now-30d",
    )


def crypto() -> dict[str, Any]:
    where = "asset_type = 'crypto' AND symbol IN (${coin:sqlstring})"
    return dashboard(
        "crypto-market",
        "Cryptocurrency Market",
        "Prices, market capitalization, volume, supply and dominance of the tracked coins.",
        [
            attribution("coingecko", "binance"),
            table(
                "Market overview",
                f"""
                SELECT symbol AS "Coin",
                       instrument_name AS "Name",
                       provider AS "Provider",
                       max(value) FILTER (WHERE observation_type = 'price') AS "Price",
                       max(currency) FILTER (WHERE observation_type = 'price') AS "Currency",
                       max(value) FILTER (WHERE observation_type = 'market_cap') AS "Market cap",
                       max(value) FILTER (WHERE observation_type = 'volume') AS "Volume",
                       max(value) FILTER (WHERE observation_type = 'circulating_supply')
                           AS "Circulating supply",
                       max(value) FILTER (WHERE observation_type = 'dominance') AS "Dominance",
                       max(observed_at) FILTER (WHERE observation_type = 'price') AS "Price at"
                  FROM v_latest_observation
                 WHERE {where}
                 GROUP BY symbol, instrument_name, provider
                 ORDER BY "Market cap" DESC NULLS LAST
                """,
                height=10,
                description=(
                    "CoinGecko prices are averages across exchanges, served with a delay of 1 to 5 "
                    "minutes, in US dollars. Binance prices are the last trade on Binance, in Tether "
                    "(USDT), and are separate instruments."
                ),
                overrides=[
                    override("Market cap", unit="short", decimals=2),
                    override("Volume", unit="short", decimals=2),
                    override("Circulating supply", unit="short", decimals=2),
                    override("Dominance", unit="percent", decimals=2),
                ],
            ),
            series_chart(
                "Price",
                f"{where} AND observation_type = 'price'",
                width=12,
                height=9,
                custom={"lineWidth": 1, "showPoints": "never", "scaleDistribution": {"type": "log", "log": 10}},
                description="Logarithmic scale, so coins of very different prices fit one chart.",
            ),
            performance_chart(
                "Relative performance", f"{where} AND observation_type = 'price'", width=12, height=9
            ),
            panel(
                "piechart",
                "Market dominance",
                [
                    target(
                        f"""
                        SELECT symbol AS metric, value, observed_at AS "time"
                          FROM v_latest_observation
                         WHERE {where} AND observation_type = 'dominance'
                         ORDER BY 1
                        """,
                        "time_series",
                    )
                ],
                width=8,
                height=9,
                unit="percent",
                description="Share of total crypto market capitalization. Only the largest coins have a figure.",
                options={
                    "reduceOptions": {"calcs": ["lastNotNull"], "fields": "", "values": False},
                    "pieType": "donut",
                    "legend": {"displayMode": "table", "placement": "right", "values": ["value"]},
                },
            ),
            panel(
                "bargauge",
                "Market capitalization",
                [
                    target(
                        f"""
                        SELECT observed_at AS "time", symbol AS metric, value
                          FROM v_latest_observation
                         WHERE {where} AND observation_type = 'market_cap'
                         ORDER BY 1
                        """,
                        "time_series",
                    )
                ],
                width=16,
                height=9,
                unit="short",
                options={
                    "reduceOptions": {"calcs": ["lastNotNull"], "fields": "", "values": False},
                    "orientation": "horizontal",
                    "displayMode": "basic",
                },
            ),
            series_chart(
                "Trading volume",
                f"{where} AND observation_type = 'volume'",
                unit="short",
                height=8,
            ),
            freshness(
                "Data freshness",
                "asset_type = 'crypto'",
                warn=15 * 60,
                crit=60 * 60,
                description=(
                    "CoinGecko prices are collected every 5 minutes, dominance every 2 hours; "
                    "Binance prices every minute."
                ),
            ),
        ],
        variables=[
            variable(
                "coin",
                "Coins",
                "SELECT DISTINCT symbol FROM v_latest_observation WHERE asset_type = 'crypto' ORDER BY 1",
            )
        ],
    )


def forex() -> dict[str, Any]:
    where = "asset_type = 'forex' AND observation_type = 'rate' AND symbol IN (${pair:sqlstring})"
    return dashboard(
        "forex-monitor",
        "Forex Monitor",
        "Market and reference exchange rates. Reference rates are official daily fixings, "
        "indicative rates are market quotes; both are shown, never merged.",
        [
            attribution("twelve_data", "ecb"),
            latest_table("Latest rates", where, "Rate", height=10, decimals=5),
            series_chart(
                "Rates",
                where,
                height=10,
                decimals=5,
                description="One line per pair and provider. ECB reference rates are daily.",
            ),
            freshness(
                "Data freshness",
                "asset_type = 'forex'",
                warn=3 * 3600,
                crit=3 * 86400,
                description="Market rates are collected every 30 minutes; ECB rates once a day.",
            ),
        ],
        variables=[
            variable(
                "pair",
                "Pairs",
                "SELECT DISTINCT symbol FROM v_latest_observation WHERE asset_type = 'forex' ORDER BY 1",
            )
        ],
        time_from="now-30d",
    )


def bond_yields() -> dict[str, Any]:
    curve = (
        "asset_type = 'government_bond_yield' AND observation_type = 'yield'"
        " AND instrument_metadata->>'curve' = ${curve:sqlstring}"
    )
    where = f"{curve} AND provider = ${{source:sqlstring}}"
    maturity_months = (
        "CASE right(instrument_metadata->>'maturity', 1) "
        "WHEN 'M' THEN left(instrument_metadata->>'maturity', -1)::int "
        "ELSE left(instrument_metadata->>'maturity', -1)::int * 12 END"
    )
    return dashboard(
        "government-bond-yields",
        "Government Bond Yields",
        "Government benchmark yields, in percent: the US Treasury par yield curve and the "
        "ECB's euro area yield curves. Choose a curve and the provider to read it from.",
        [
            attribution("us_treasury", "ecb", "fred"),
            panel(
                "barchart",
                "Yield curve",
                [
                    target(
                        f"""
                        SELECT instrument_metadata->>'maturity' AS "Maturity",
                               value AS "Yield"
                          FROM v_latest_observation
                         WHERE {where}
                         ORDER BY {maturity_months}
                        """
                    )
                ],
                width=10,
                height=9,
                unit="percent",
                decimals=2,
                description="Latest yield by maturity, from the chosen provider.",
                options={"xField": "Maturity", "orientation": "vertical", "showValue": "always"},
            ),
            latest_table("Latest yields", curve, "Yield", width=14, height=9),
            series_chart("Yields", where, unit="percent", decimals=2, height=10),
            freshness(
                "Data freshness",
                "asset_type = 'government_bond_yield'",
                warn=3 * 86400,
                crit=5 * 86400,
                description="Yields are published each business day, after the close.",
            ),
        ],
        variables=[
            variable(
                "curve",
                "Curve",
                """
                SELECT DISTINCT metadata->>'curve' FROM instrument
                 WHERE asset_type = 'government_bond_yield' ORDER BY 1
                """,
                multi=False,
            ),
            variable(
                "source",
                "Provider",
                """
                SELECT DISTINCT provider FROM v_latest_observation
                 WHERE asset_type = 'government_bond_yield'
                   AND instrument_metadata->>'curve' = ${curve:sqlstring}
                 ORDER BY 1 DESC
                """,
                multi=False,
            ),
        ],
        time_from="now-1y",
        refresh="1h",
    )


def interest_rates() -> dict[str, Any]:
    where = "asset_type = 'interest_rate' AND observation_type = 'rate' AND symbol IN (${rate:sqlstring})"
    return dashboard(
        "interest-rates",
        "Interest Rates",
        "Money-market and central bank rates, in percent.",
        [
            attribution("ecb", "nyfed", "fred"),
            latest_table("Latest rates", where, "Rate", height=8, decimals=3),
            series_chart(
                "Rates",
                where,
                step=True,
                unit="percent",
                decimals=3,
                height=11,
                description=(
                    "Central bank rates are recorded on the dates they change and drawn as steps; "
                    "nothing is filled in between."
                ),
            ),
            freshness(
                "Data freshness",
                "asset_type = 'interest_rate'",
                warn=4 * 86400,
                crit=7 * 86400,
                description=(
                    "€STR, SOFR, EFFR and OBFR are published each business day. Policy rates only "
                    "change at central bank decisions, so their age is expected to be large."
                ),
            ),
        ],
        variables=[
            variable(
                "rate",
                "Rates",
                "SELECT DISTINCT symbol FROM v_latest_observation WHERE asset_type = 'interest_rate' ORDER BY 1",
            )
        ],
        time_from="now-2y",
        refresh="1h",
    )


COMMODITY_FUNDS = "asset_type = 'etf' AND symbol IN ('GLD', 'SLV', 'USO')"


def commodities() -> dict[str, Any]:
    where = "asset_type = 'commodity' AND symbol IN (${commodity:sqlstring})"
    return dashboard(
        "commodities",
        "Commodities",
        "Spot commodity prices and daily candles, and commodity fund share prices.",
        [
            attribution("twelve_data"),
            text(
                "Coverage",
                "Spot gold (XAU/USD) is the only spot commodity on Twelve Data's free plan. Spot "
                "silver, crude oil and natural gas need a paid plan; free government sources "
                "republish oil and gas prices under third-party licences, so they are not "
                "collected. The funds below (GLD gold, SLV silver, USO WTI crude futures) show "
                "share prices, not commodity prices.",
                height=4,
            ),
            latest_table(
                "Latest prices",
                f"{where} AND observation_type = 'price'",
                "Price",
                height=5,
                description="Spot prices are indicative over-the-counter quotes, per troy ounce for metals.",
            ),
            series_chart("Price", f"{where} AND observation_type = 'price'", width=12, height=10),
            panel(
                "candlestick",
                "Daily candles: $candle_commodity",
                [
                    target(
                        """
                        SELECT timestamp AS "time", open, high, low, close
                          FROM v_candle
                         WHERE asset_type = 'commodity' AND interval = '1day'
                           AND symbol = ${candle_commodity:sqlstring}
                           AND $__timeFilter(timestamp)
                         ORDER BY 1
                        """
                    )
                ],
                width=12,
                height=10,
                description="Closed daily candles, dated by the day they open (UTC).",
                options={"mode": "candles", "candleStyle": "candles", "colorStrategy": "open-close"},
            ),
            freshness(
                "Data freshness",
                "asset_type = 'commodity'",
                warn=3 * 3600,
                crit=3 * 86400,
                description="Prices are collected every 30 minutes; spot markets close at weekends.",
            ),
            latest_table(
                "Commodity funds: latest share prices",
                COMMODITY_FUNDS,
                "Share price",
                height=6,
                description="Market prices of fund shares in US trading hours, not commodity prices.",
            ),
            performance_chart(
                "Commodity funds: change over the time range", COMMODITY_FUNDS, height=10
            ),
        ],
        variables=[
            variable(
                "commodity",
                "Commodities",
                "SELECT DISTINCT symbol FROM v_latest_observation WHERE asset_type = 'commodity' ORDER BY 1",
            ),
            variable(
                "candle_commodity",
                "Candles for",
                "SELECT DISTINCT symbol FROM v_latest_observation WHERE asset_type = 'commodity' ORDER BY 1",
                multi=False,
            ),
        ],
        time_from="now-90d",
    )


def indicators() -> dict[str, Any]:
    return dashboard(
        "economic-indicators",
        "Economic Indicators",
        "Macroeconomic indicators. Each period shows its current value; revisions are kept.",
        [
            attribution("ecb", "fred"),
            table(
                "Latest values",
                """
                SELECT DISTINCT ON (code)
                       code AS "Code",
                       name AS "Indicator",
                       coalesce(country, 'EA') AS "Area",
                       observed_at AS "Period",
                       value AS "Value",
                       unit AS "Unit",
                       revisions AS "Revisions",
                       provider AS "Provider",
                       ingested_at AS "Stored"
                  FROM v_indicator_value
                 ORDER BY code, observed_at DESC
                """,
                height=9,
                description="Periods are dated by their first day: September 2026 is 2026-09-01.",
            ),
            timeseries(
                "$indicator",
                """
                SELECT observed_at AS "time", name AS metric, value
                  FROM v_indicator_value
                 WHERE code = ${indicator:sqlstring}
                   AND $__timeFilter(observed_at)
                 ORDER BY 1
                """,
                bars=True,
                height=10,
                width=16,
                custom={"drawStyle": "bars", "fillOpacity": 80, "lineWidth": 1},
            ),
            table(
                "Revisions of $indicator",
                """
                SELECT e.observed_at AS "Period", e.ingested_at AS "Stored", e.value AS "Value"
                  FROM economic_observation e
                  JOIN economic_indicator i ON i.id = e.indicator_id
                 WHERE i.code = ${indicator:sqlstring}
                   AND (e.indicator_id, e.observed_at) IN (
                        SELECT indicator_id, observed_at FROM economic_observation
                         GROUP BY 1, 2 HAVING count(*) > 1)
                 ORDER BY 1 DESC, 2
                """,
                width=8,
                height=10,
                description="Periods whose published value changed, with every stored value.",
            ),
            table(
                "Data freshness",
                """
                SELECT code AS "Indicator",
                       provider AS "Provider",
                       max(observed_at) AS "Latest period",
                       max(ingested_at) AS "Last stored",
                       EXTRACT(EPOCH FROM now() - max(ingested_at)) AS "Since stored"
                  FROM v_indicator_value
                 GROUP BY code, provider
                 ORDER BY code
                """,
                height=7,
                description="Collection runs daily; new periods appear weeks after their end.",
                overrides=[age_override("Since stored", 2 * 86400, 4 * 86400)],
            ),
        ],
        variables=[
            variable(
                "indicator",
                "Indicator",
                "SELECT name AS __text, code AS __value FROM economic_indicator ORDER BY name",
                multi=False,
            )
        ],
        time_from="now-10y",
        refresh="1h",
    )


def latency_table(**kwargs: Any) -> Panel:
    return table(
        "Collection latency",
        """
        SELECT provider AS "Provider",
               asset_type || ' ' || observation_type AS "Data",
               freshness AS "Freshness",
               observations AS "Values",
               median_seconds AS "Median",
               p95_seconds AS "95th percentile",
               max_seconds AS "Longest"
          FROM v_collection_latency
         ORDER BY provider, asset_type, observation_type
        """,
        description=(
            "Time from a value's own timestamp to its storage, over the last 24 hours. "
            "End-of-day data is published the next business day, so hours are normal there."
        ),
        overrides=[
            override(name, unit="s", decimals=0)
            for name in ("Median", "95th percentile", "Longest")
        ],
        **kwargs,
    )


def data_quality() -> dict[str, Any]:
    kinds = "kind IN (${kind:sqlstring})"
    resolution_colours = [
        {
            "type": "value",
            "options": {
                "open": {"color": "orange", "index": 0},
                "filled": {"color": "green", "index": 1},
                "cleared": {"color": "green", "index": 2},
                "no_data": {"color": "text", "index": 3},
                "recorded": {"color": "text", "index": 4},
                "unrecoverable": {"color": "red", "index": 5},
            },
        }
    ]
    coloured = {"custom__cellOptions": {"type": "color-text"}}
    return dashboard(
        "data-quality",
        "Data Quality",
        "Stale series, gaps and their backfill, conflicting re-collections, price spikes, "
        "provider discrepancies and collection latency. Stored values are never corrected.",
        [
            attribution(
                "twelve_data", "coingecko", "binance", "ecb", "nyfed", "us_treasury", "fred"
            ),
            panel(
                "stat",
                "Open issues",
                [
                    target(
                        """
                        SELECT count(*) FILTER (WHERE kind = 'stale') AS "Stale",
                               count(*) FILTER (WHERE kind = 'gap') AS "Gaps",
                               count(*) FILTER (WHERE kind = 'discrepancy') AS "Discrepancies"
                          FROM v_quality_issue
                         WHERE status = 'open'
                        """
                    )
                ],
                height=4,
                description="Problems that still hold. Gaps stay open until backfill has run.",
                options={
                    "reduceOptions": {"calcs": ["lastNotNull"], "fields": "", "values": False},
                    "textMode": "value_and_name",
                    "colorMode": "value",
                    "graphMode": "none",
                },
                custom=None,
                overrides=[],
            ),
            table(
                "Open issues",
                f"""
                SELECT kind AS "Kind",
                       symbol AS "Symbol",
                       provider AS "Provider",
                       other_provider AS "Compared with",
                       message AS "Problem",
                       detected_at AS "Detected",
                       last_seen_at AS "Last seen"
                  FROM v_quality_issue
                 WHERE status = 'open' AND {kinds}
                 ORDER BY detected_at DESC
                 LIMIT 500
                """,
                height=9,
            ),
            timeseries(
                "Issues found per day",
                f"""
                SELECT time_bucket('1 day', detected_at) AS "time", kind AS metric,
                       count(*) AS value
                  FROM v_quality_issue
                 WHERE $__timeFilter(detected_at) AND {kinds}
                 GROUP BY 1, 2
                 ORDER BY 1
                """,
                bars=True,
                width=12,
                height=8,
            ),
            table(
                "Gaps and backfill",
                """
                SELECT symbol AS "Symbol",
                       provider AS "Provider",
                       coalesce(interval, observation_type) AS "Data",
                       range_start AS "Missing from",
                       range_end AS "Missing to",
                       coalesce(resolution, status) AS "Outcome",
                       details->>'values_found' AS "Values filled",
                       details->>'reason' AS "Reason"
                  FROM v_quality_issue
                 WHERE kind = 'gap' AND $__timeFilter(last_seen_at)
                 ORDER BY range_start DESC
                 LIMIT 500
                """,
                width=12,
                height=8,
                description=(
                    "Backfill re-fetches gaps once a day. no_data: the provider had nothing "
                    "(a holiday, for example). unrecoverable: it cannot re-fetch that data."
                ),
                mappings=resolution_colours,
                overrides=[override("Outcome", **coloured)],
            ),
            table(
                "Conflicts and spikes",
                f"""
                SELECT detected_at AS "When",
                       kind AS "Kind",
                       symbol AS "Symbol",
                       provider AS "Provider",
                       coalesce(interval, observation_type) AS "Data",
                       range_end AS "Value at",
                       message AS "What happened",
                       details::text AS "Values"
                  FROM v_quality_issue
                 WHERE kind IN ('conflict', 'spike') AND {kinds}
                   AND $__timeFilter(detected_at)
                 ORDER BY detected_at DESC
                 LIMIT 500
                """,
                height=8,
                description=(
                    "Conflict: the provider re-sent a stored value differently; the stored value "
                    "was kept and marked suspect. Spike: an implausible move, marked suspect."
                ),
            ),
            table(
                "Provider comparison",
                """
                SELECT symbol AS "Symbol",
                       observation_type AS "Data",
                       provider AS "Provider",
                       value AS "Value",
                       other_provider AS "Other provider",
                       other_value AS "Other value",
                       difference AS "Difference",
                       difference_percent AS "Difference %",
                       observed_at AS "Observed",
                       other_observed_at AS "Other observed"
                  FROM v_provider_discrepancy
                 ORDER BY abs(difference_percent) DESC NULLS LAST
                """,
                height=8,
                description=(
                    "Latest values of instruments collected from two providers, observed within "
                    "a day of each other. Reference and market rates differ a little by nature."
                ),
                overrides=[
                    override(
                        "Difference %",
                        unit="percent",
                        decimals=3,
                        custom__cellOptions={"type": "color-text"},
                        thresholds=thresholds(("green", None), ("orange", 1), ("red", 2)),
                    )
                ],
            ),
            table(
                "Suspect values",
                """
                SELECT provider AS "Provider",
                       symbol AS "Symbol",
                       observation_type AS "Data",
                       count(*) AS "Suspect values",
                       max(observed_at) AS "Latest"
                  FROM v_observation
                 WHERE quality_status = 'suspect' AND $__timeFilter(observed_at)
                 GROUP BY provider, symbol, observation_type
                 ORDER BY 4 DESC
                """,
                width=10,
                height=7,
            ),
            latency_table(width=14, height=7),
            freshness(
                "Data freshness",
                "true",
                warn=86400,
                crit=4 * 86400,
                description="Age of the newest value per provider and kind of data.",
            ),
        ],
        variables=[
            variable(
                "kind",
                "Issue kinds",
                """
                SELECT unnest(ARRAY['stale', 'gap', 'conflict', 'spike', 'discrepancy'])
                """,
            )
        ],
        time_from="now-7d",
    )


UP_DOWN = [
    {
        "type": "value",
        "options": {
            "0": {"text": "Down", "color": "red", "index": 0},
            "1": {"text": "Up", "color": "green", "index": 1},
        },
    }
]

HEALTH_LEVELS = [
    {
        "type": "value",
        "options": {
            "0": {"text": "healthy", "color": "green", "index": 0},
            "1": {"text": "degraded", "color": "orange", "index": 1},
            "2": {"text": "down", "color": "red", "index": 2},
        },
    }
]

STATUS_COLOURS = [
    {
        "type": "value",
        "options": {
            "healthy": {"color": "green", "index": 0},
            "success": {"color": "green", "index": 1},
            "degraded": {"color": "orange", "index": 2},
            "running": {"color": "blue", "index": 3},
            "down": {"color": "red", "index": 4},
            "failed": {"color": "red", "index": 5},
            "unknown": {"color": "text", "index": 6},
        },
    }
]


def firing_alerts(selector: str = "", **kwargs: Any) -> Panel:
    matchers = 'alertstate="firing"' + (f", {selector}" if selector else "")
    return prom_table(
        "Firing alerts",
        prom(f"ALERTS{{{matchers}}}", instant=True),
        description="Alerts firing now. docs/monitoring.md explains each one.",
        **kwargs,
    )


def system_monitoring() -> dict[str, Any]:
    return dashboard(
        "system-monitoring",
        "System Monitoring",
        "Availability of the backend, the database and the monitoring stack, firing alerts, "
        "and the API's traffic, errors and latency. From Prometheus.",
        [
            prom_stat(
                "Availability",
                prom('up{job="backend"}', "Backend", ref="A"),
                prom("marketdata_database_up", "Database", ref="B"),
                prom('up{job="prometheus"}', "Prometheus", ref="C"),
                prom('up{job="alertmanager"}', "Alertmanager", ref="D"),
                height=4,
                width=16,
                mappings=UP_DOWN,
                description="Up means Prometheus could scrape it; the database is up when "
                "the backend could read it.",
            ),
            prom_stat(
                "Firing alerts",
                prom('count(ALERTS{alertstate="firing"}) or vector(0)', "Firing"),
                height=4,
                width=8,
                custom=None,
                overrides=[],
            ),
            firing_alerts(height=6),
            prom_chart(
                "API requests per second",
                prom("sum by (route) (rate(marketdata_http_requests_total[5m]))", "{{route}}"),
                width=12,
                height=8,
                unit="reqps",
            ),
            prom_chart(
                "API server errors",
                prom(
                    'sum(rate(marketdata_http_requests_total{status=~"5.."}[5m]))'
                    " / sum(rate(marketdata_http_requests_total[5m]))",
                    "5xx share",
                ),
                width=12,
                height=8,
                unit="percentunit",
                description="ApiErrorRateHigh fires above 5 % for 10 minutes.",
            ),
            prom_chart(
                "API latency, 95th percentile",
                prom(
                    "histogram_quantile(0.95, sum by (le, route) "
                    "(rate(marketdata_http_request_duration_seconds_bucket[5m])))",
                    "{{route}}",
                ),
                width=12,
                height=8,
                unit="s",
            ),
            prom_stat(
                "Last backup",
                prom(
                    "time() - marketdata_backup_last_success_timestamp_seconds",
                    "Age of the last successful backup",
                ),
                width=8,
                height=8,
                unit="s",
                custom=None,
                overrides=[],
                description="BackupMissing fires when it is older than the backup interval "
                "plus six hours.",
            ),
            table(
                "Backups",
                """
                SELECT started_at AS "Started",
                       status AS "Status",
                       file_name AS "File",
                       size_bytes AS "Size",
                       EXTRACT(EPOCH FROM finished_at - started_at) AS "Duration",
                       error AS "Error"
                  FROM database_backup
                 ORDER BY started_at DESC
                 LIMIT 20
                """,
                width=16,
                height=8,
                mappings=STATUS_COLOURS,
                overrides=[
                    override("Status", custom__cellOptions={"type": "color-text"}),
                    override("Size", unit="bytes"),
                    override("Duration", unit="s", decimals=0),
                ],
                description="Made by the backup service; see docs/deployment.md, Backups.",
            ),
            prom_chart(
                "Backend process",
                prom('process_resident_memory_bytes{job="backend"}', "Memory", ref="A"),
                prom('rate(process_cpu_seconds_total{job="backend"}[5m])', "CPU", ref="B"),
                width=12,
                height=8,
                unit="bytes",
                overrides=[override("CPU", unit="percentunit", custom__axisPlacement="right")],
            ),
            freshness(
                "Data freshness",
                "true",
                warn=86400,
                crit=4 * 86400,
                description="Age of the newest value per provider and kind of data.",
            ),
        ],
        time_from="now-6h",
        refresh="1m",
    )


def provider_availability() -> dict[str, Any]:
    selected = 'provider=~"${provider:regex}"'
    return dashboard(
        "provider-availability",
        "Provider Availability",
        "Each provider's health, requests by outcome, latency, retries and rate limiting.",
        [
            table(
                "Provider health",
                """
                SELECT provider AS "Provider", health AS "Health",
                       consecutive_failures AS "Failures in a row",
                       last_success_at AS "Last success", last_error_at AS "Last error at",
                       last_error AS "Last error"
                  FROM v_provider_status
                 WHERE enabled AND provider IN (${provider:sqlstring})
                 ORDER BY provider
                """,
                height=7,
                mappings=STATUS_COLOURS,
                overrides=[override("Health", custom__cellOptions={"type": "color-text"})],
                description="ProviderDown fires after 5 minutes down, ProviderDegraded after an "
                "hour degraded.",
            ),
            prom_chart(
                "Health over time",
                prom(f"marketdata_provider_health_status{{{selected}}}", "{{provider}}"),
                width=12,
                height=8,
                mappings=HEALTH_LEVELS,
                custom={"lineWidth": 2, "fillOpacity": 0, "showPoints": "never",
                        "lineInterpolation": "stepAfter"},
                description="0 healthy, 1 degraded, 2 down.",
            ),
            prom_chart(
                "Successful requests",
                prom(
                    f'sum by (provider) (rate(marketdata_provider_requests_total{{{selected}, '
                    'outcome="success"}[1h])) / sum by (provider) '
                    f"(rate(marketdata_provider_requests_total{{{selected}}}[1h]))",
                    "{{provider}}",
                ),
                width=12,
                height=8,
                unit="percentunit",
                description="Share of requests answered successfully over the last hour.",
            ),
            prom_chart(
                "Requests by outcome",
                prom(
                    "sum by (provider, outcome) "
                    f"(increase(marketdata_provider_requests_total{{{selected}}}[1h]))",
                    "{{provider}} {{outcome}}",
                ),
                width=12,
                height=8,
                description="Requests per hour, one per attempt including retries.",
            ),
            prom_chart(
                "Request latency, 95th percentile",
                prom(
                    "histogram_quantile(0.95, sum by (le, provider) "
                    f"(rate(marketdata_provider_request_duration_seconds_bucket{{{selected}}}[30m])))",
                    "{{provider}}",
                ),
                width=12,
                height=8,
                unit="s",
            ),
            prom_chart(
                "Retries and rate limiting",
                prom(
                    f"sum by (provider) (increase(marketdata_provider_retries_total{{{selected}}}[1h]))",
                    "{{provider}} retries",
                    ref="A",
                ),
                prom(
                    "sum by (provider) (increase("
                    f"marketdata_provider_budget_refusals_total{{{selected}}}[1h]))",
                    "{{provider}} refused by budget",
                    ref="B",
                ),
                width=12,
                height=8,
                description="Per hour. A refusal means the provider's quota was used up.",
            ),
            prom_chart(
                "Time waiting for the rate limiter",
                prom(
                    "sum by (provider) (rate("
                    f"marketdata_provider_rate_limiter_wait_seconds_total{{{selected}}}[30m]))",
                    "{{provider}}",
                ),
                width=12,
                height=8,
                unit="percentunit",
                description="Share of time requests spent waiting for capacity.",
            ),
            freshness(
                "Data freshness",
                "provider IN (${provider:sqlstring})",
                warn=86400,
                crit=4 * 86400,
                description="Age of the newest value per provider and kind of data.",
            ),
        ],
        variables=[
            variable(
                "provider",
                "Providers",
                "SELECT name FROM provider WHERE enabled ORDER BY 1",
            )
        ],
        time_from="now-24h",
        refresh="1m",
    )


def collection_failures() -> dict[str, Any]:
    selected = 'job_name=~"${job:regex}"'
    return dashboard(
        "collection-failures",
        "Collection Failures",
        "Failing jobs, their errors, and how long since each last succeeded.",
        [
            firing_alerts(
                'alertname=~"Collector.*|Provider.*|DataStale|DatabaseDown"', height=6
            ),
            prom_chart(
                "Failed runs per hour",
                prom(
                    "sum by (job_name) (increase(marketdata_collector_runs_total"
                    f'{{{selected}, status="failed"}}[1h]))',
                    "{{job_name}}",
                ),
                width=12,
                height=8,
                description="Runs of the backend's scheduler and API triggers; command-line "
                "runs are in the tables below.",
            ),
            prom_chart(
                "Time since last success, in intervals",
                prom(
                    f"(time() - marketdata_job_last_success_timestamp_seconds{{{selected}}})"
                    f" / marketdata_job_expected_interval_seconds{{{selected}}}",
                    "{{job_name}}",
                ),
                width=12,
                height=8,
                description="1 means one schedule interval. CollectorJobNotSucceeding fires "
                "beyond twice the interval plus an hour (jobs outside market hours).",
            ),
            table(
                "Job status",
                """
                SELECT job AS "Job", provider AS "Provider", kind AS "Kind",
                       schedule AS "Schedule", last_status AS "Last status",
                       last_finished_at AS "Last finished", last_error AS "Last error"
                  FROM v_job_status
                 WHERE enabled AND job IN (${job:sqlstring})
                 ORDER BY (last_status = 'failed') DESC, job
                """,
                height=9,
                mappings=STATUS_COLOURS,
                overrides=[override("Last status", custom__cellOptions={"type": "color-text"})],
            ),
            table(
                "Failures by job",
                """
                SELECT job AS "Job", count(*) AS "Failed runs",
                       max(started_at) AS "Latest failure"
                  FROM v_execution
                 WHERE status = 'failed' AND $__timeFilter(started_at)
                   AND job IN (${job:sqlstring})
                 GROUP BY job
                 ORDER BY 2 DESC
                """,
                width=8,
                height=8,
            ),
            table(
                "Failed runs",
                """
                SELECT started_at AS "Started", job AS "Job", provider AS "Provider",
                       trigger AS "Trigger", duration_seconds AS "Duration", error AS "Error"
                  FROM v_execution
                 WHERE status = 'failed' AND $__timeFilter(started_at)
                   AND job IN (${job:sqlstring})
                 ORDER BY started_at DESC
                 LIMIT 200
                """,
                width=16,
                height=8,
                overrides=[override("Duration", unit="s", decimals=0)],
            ),
            freshness(
                "Data freshness",
                "true",
                warn=86400,
                crit=4 * 86400,
                description="Age of the newest value per provider and kind of data.",
            ),
        ],
        variables=[
            variable(
                "job",
                "Jobs",
                "SELECT name FROM collection_job WHERE enabled ORDER BY 1",
            )
        ],
        time_from="now-7d",
        refresh="1m",
    )


def collector_monitoring() -> dict[str, Any]:
    status_colours = [
        {
            "type": "value",
            "options": {
                "healthy": {"color": "green", "index": 0},
                "success": {"color": "green", "index": 1},
                "degraded": {"color": "orange", "index": 2},
                "running": {"color": "blue", "index": 3},
                "down": {"color": "red", "index": 4},
                "failed": {"color": "red", "index": 5},
                "unknown": {"color": "text", "index": 6},
            },
        }
    ]
    coloured = {"custom__cellOptions": {"type": "color-text"}}
    return dashboard(
        "collector-monitoring",
        "Collector Monitoring",
        "Provider health, collection jobs, their runs and failures, and data freshness.",
        [
            table(
                "Provider health",
                """
                SELECT provider AS "Provider", enabled AS "Enabled", health AS "Health",
                       consecutive_failures AS "Failures in a row",
                       last_success_at AS "Last success", last_error_at AS "Last error at",
                       last_error AS "Last error"
                  FROM v_provider_status
                 ORDER BY provider
                """,
                height=6,
                mappings=status_colours,
                overrides=[override("Health", **coloured)],
            ),
            table(
                "Collection jobs",
                """
                SELECT job AS "Job", provider AS "Provider", kind AS "Kind",
                       enabled AS "Enabled", schedule AS "Schedule",
                       last_status AS "Last status", last_started_at AS "Last run",
                       next_run_at AS "Next run", last_error AS "Last error"
                  FROM v_job_status
                 ORDER BY job
                """,
                height=9,
                mappings=status_colours,
                overrides=[override("Last status", **coloured)],
            ),
            timeseries(
                "Runs per hour",
                """
                SELECT time_bucket('1 hour', started_at) AS "time", status AS metric,
                       count(*) AS value
                  FROM v_execution
                 WHERE $__timeFilter(started_at)
                 GROUP BY 1, 2
                 ORDER BY 1
                """,
                bars=True,
                width=12,
                height=8,
                overrides=[
                    override("success", color={"mode": "fixed", "fixedColor": "green"}),
                    override("failed", color={"mode": "fixed", "fixedColor": "red"}),
                ],
            ),
            timeseries(
                "Records written per hour",
                """
                SELECT time_bucket('1 hour', started_at) AS "time", job AS metric,
                       sum(records_written) AS value
                  FROM v_execution
                 WHERE $__timeFilter(started_at)
                 GROUP BY 1, 2
                 ORDER BY 1
                """,
                bars=True,
                width=12,
                height=8,
            ),
            timeseries(
                "Run duration",
                """
                SELECT started_at AS "time", job AS metric, duration_seconds AS value
                  FROM v_execution
                 WHERE $__timeFilter(started_at) AND finished_at IS NOT NULL
                 ORDER BY 1
                """,
                width=12,
                height=8,
                unit="s",
                custom={"lineWidth": 1, "fillOpacity": 0, "showPoints": "always", "pointSize": 3,
                        "drawStyle": "points"},
            ),
            latency_table(width=12, height=8),
            table(
                "Failed runs",
                """
                SELECT started_at AS "Started", job AS "Job", trigger AS "Trigger",
                       duration_seconds AS "Duration", error AS "Error"
                  FROM v_execution
                 WHERE status = 'failed' AND $__timeFilter(started_at)
                 ORDER BY started_at DESC
                 LIMIT 100
                """,
                height=8,
                overrides=[override("Duration", unit="s", decimals=0)],
            ),
            freshness(
                "Data freshness",
                "true",
                warn=86400,
                crit=4 * 86400,
                description="Age of the newest value per provider and kind of data.",
            ),
        ],
        time_from="now-24h",
        refresh="1m",
    )



# --- Analytics, watchlists and portfolios (PRD FR-014 to FR-016) ---------------------------------

# Every provider whose daily closes the analytics may use.
MARKET_PROVIDERS = ("twelve_data", "coingecko", "binance", "ecb", "nyfed", "us_treasury")

ANALYTICS_NOTE = """
Calculated from stored daily closes (one per instrument, provider and UTC day: the daily
candle, else the day's last value), never stored and never mixed across providers.
Returns are in percent; rates and yields change in **percentage points** (pp) instead.
Volatility is annualised (365 days for crypto, 252 otherwise). Delayed, end-of-day and
reference data are shown as such in the market dashboards.
"""


def horizon_columns(alias: str = "f") -> str:
    """Pivot v_performance's horizons into columns: percent for returns, points otherwise."""
    columns = []
    for horizon, label in (("1w", "1 week"), ("1m", "1 month"), ("3m", "3 months"),
                           ("ytd", "YTD"), ("1y", "1 year")):
        columns.append(
            f"max(CASE WHEN {alias}.horizon = '{horizon}' THEN "
            f"CASE WHEN {alias}.unit = 'percent' THEN {alias}.performance "
            f"ELSE {alias}.performance * 100 END END) AS \"{label}\""
        )
    return ",\n               ".join(columns)


def change_overrides() -> list[dict[str, Any]]:
    return [
        override(label, unit="none", decimals=2)
        for label in ("1 day", "1 week", "1 month", "3 months", "YTD", "1 year")
    ]


def market_analytics() -> dict[str, Any]:
    chosen = "symbol IN (${symbol:sqlstring})"
    ids = "ARRAY(SELECT id FROM instrument WHERE symbol IN (${symbol:sqlstring}))"
    return dashboard(
        "market-analytics",
        "Market Analytics",
        "Returns, moving averages, volatility, relative performance, currency conversion, "
        "yield spreads and yield curves, calculated from stored daily closes (PRD FR-014).",
        [
            attribution(*MARKET_PROVIDERS),
            text("About these figures", ANALYTICS_NOTE, height=4),
            table(
                "Performance",
                f"""
                SELECT f.symbol AS "Symbol",
                       f.instrument_name AS "Name",
                       f.provider AS "Provider",
                       f.day AS "Close of",
                       f.close AS "Close",
                       coalesce(f.currency, f.unit) AS "Unit",
                       CASE WHEN f.unit = 'percent' THEN 'pp' ELSE '%' END AS "In",
                       max(CASE WHEN f.unit = 'percent' THEN f.daily_change
                                ELSE f.daily_return * 100 END) AS "1 day",
                       {horizon_columns()},
                       max(f.sma_50) AS "SMA 50",
                       max(f.sma_200) AS "SMA 200",
                       max(f.volatility_20d) AS "Volatility 20d",
                       max(f.volatility_60d) AS "Volatility 60d"
                  FROM v_performance f
                 WHERE f.{chosen}
                   AND f.observation_type = primary_observation_type(f.asset_type)
                 GROUP BY f.symbol, f.instrument_name, f.provider, f.day, f.close,
                          f.currency, f.unit
                 ORDER BY f.symbol, f.provider
                """,
                height=9,
                unit="none",
                description="Changes against the last close at or before each date. "
                "Volatility: of daily log returns (of daily changes, for rates and yields).",
                overrides=change_overrides()
                + [
                    override("Volatility 20d", unit="percentunit", decimals=1),
                    override("Volatility 60d", unit="percentunit", decimals=1),
                ],
            ),
            timeseries(
                "Relative performance",
                f"""
                SELECT day AS "time", symbol || ' · ' || provider AS metric, rebased AS value
                  FROM relative_performance({ids}, $__timeFrom(), $__timeTo())
                 WHERE rebased IS NOT NULL
                 ORDER BY 1
                """,
                unit="none",
                decimals=1,
                height=9,
                description="Daily closes rebased to 100 at the first close in the time range. "
                "Rates and yields are not rebased.",
            ),
            timeseries(
                "Close and moving averages",
                f"""
                SELECT day AS "time", symbol || ' · ' || provider || ' close' AS metric,
                       close AS value
                  FROM v_daily_metrics
                 WHERE $__timeFilter(day) AND {chosen}
                   AND observation_type = primary_observation_type(asset_type)
                UNION ALL
                SELECT day, symbol || ' · ' || provider || ' SMA 50', sma_50
                  FROM v_daily_metrics
                 WHERE $__timeFilter(day) AND {chosen} AND sma_50 IS NOT NULL
                   AND observation_type = primary_observation_type(asset_type)
                UNION ALL
                SELECT day, symbol || ' · ' || provider || ' SMA 200', sma_200
                  FROM v_daily_metrics
                 WHERE $__timeFilter(day) AND {chosen} AND sma_200 IS NOT NULL
                   AND observation_type = primary_observation_type(asset_type)
                 ORDER BY 1
                """,
                unit="none",
                decimals=2,
                height=9,
                width=12,
                description="Simple moving averages of daily closes, once the full window exists.",
            ),
            timeseries(
                "Monthly returns",
                f"""
                SELECT period_start AS "time", symbol || ' · ' || provider AS metric,
                       CASE WHEN unit = 'percent' THEN change ELSE return * 100 END AS value
                  FROM v_period_return
                 WHERE period = 'month' AND $__timeFilter(period_start) AND {chosen}
                   AND observation_type = primary_observation_type(asset_type)
                   AND previous_close IS NOT NULL
                 ORDER BY 1
                """,
                bars=False,
                unit="none",
                decimals=2,
                height=9,
                width=12,
                description="From each month's last close: percent, or points for rates and "
                "yields. Weekly returns: /api/v1/analytics/returns?period=week.",
                custom={"drawStyle": "bars", "fillOpacity": 70, "lineWidth": 1,
                        "showPoints": "never"},
            ),
            table(
                "Latest closes in ${currency}",
                f"""
                SELECT symbol AS "Symbol",
                       provider AS "Provider",
                       day AS "Close of",
                       close AS "Close",
                       currency AS "Currency",
                       close * fx_rate(currency, ${{currency:sqlstring}}, day) AS "Converted",
                       ${{currency:sqlstring}} AS "In"
                  FROM v_performance
                 WHERE {chosen} AND horizon = '1w' AND unit = 'currency'
                   AND observation_type = primary_observation_type(asset_type)
                 ORDER BY symbol, provider
                """,
                height=8,
                width=12,
                unit="none",
                decimals=4,
                description="Converted with the exchange rate of the close's day (the ECB's "
                "reference rate where it exists, otherwise any provider, its inverse, or a cross "
                "through EUR or USD), at most 4 days older. Empty when no rate is known.",
            ),
            timeseries(
                "Yield spreads",
                """
                SELECT day AS "time", title AS metric, spread_bp AS value
                  FROM v_yield_spread
                 WHERE $__timeFilter(day) AND name IN (${spread:sqlstring})
                 ORDER BY 1
                """,
                unit="suffix: bp",
                decimals=0,
                height=8,
                width=12,
                description="Long minus short, in basis points, on the days both have a value. "
                "Each leg is read from the provider the seed file names.",
            ),
            panel(
                "barchart",
                "Yield curve: ${curve}",
                [
                    target(
                        """
                        SELECT maturity AS "Maturity",
                               latest AS "Latest",
                               week_ago AS "A week earlier",
                               month_ago AS "A month earlier",
                               year_ago AS "A year earlier"
                          FROM v_yield_curve
                         WHERE curve = ${curve:sqlstring} AND provider = (
                               SELECT min(provider) FROM v_yield_curve
                                WHERE curve = ${curve:sqlstring})
                         ORDER BY maturity_months
                        """
                    )
                ],
                width=12,
                height=9,
                unit="percent",
                decimals=2,
                description="The curve on its latest day, against the curve a week, a month "
                "and a year before that day.",
                options={"xField": "Maturity", "orientation": "vertical", "showValue": "never",
                         "legend": {"displayMode": "list", "placement": "bottom"}},
            ),
            table(
                "Yield curve points",
                """
                SELECT maturity AS "Maturity", symbol AS "Symbol", provider AS "Provider",
                       day AS "Day", latest AS "Latest", week_ago AS "A week earlier",
                       month_ago AS "A month earlier", year_ago AS "A year earlier"
                  FROM v_yield_curve
                 WHERE curve = ${curve:sqlstring}
                 ORDER BY provider, maturity_months
                """,
                width=12,
                height=9,
                unit="percent",
                decimals=2,
            ),
            freshness(
                "Data freshness",
                f"observation_type IN {PRICE_LIKE}",
                warn=2 * 86400,
                crit=5 * 86400,
                description="Daily closes are as current as the data they are calculated from.",
            ),
        ],
        variables=[
            variable(
                "asset_type",
                "Asset type",
                """
                SELECT DISTINCT asset_type FROM instrument WHERE enabled ORDER BY 1
                """,
            ),
            variable(
                "symbol",
                "Instruments",
                """
                SELECT symbol FROM instrument
                 WHERE enabled AND asset_type IN (${asset_type:sqlstring})
                 ORDER BY symbol
                """,
            ),
            variable(
                "currency",
                "Convert into",
                """
                SELECT 'EUR' UNION SELECT 'USD'
                UNION SELECT metadata->>'quote' FROM instrument WHERE asset_type = 'forex'
                 ORDER BY 1
                """,
                multi=False,
            ),
            variable(
                "spread",
                "Spreads",
                "SELECT name FROM yield_spread WHERE enabled ORDER BY name",
            ),
            variable(
                "curve",
                "Curve",
                "SELECT DISTINCT curve FROM v_yield_curve ORDER BY 1",
                multi=False,
            ),
        ],
        time_from="now-1y",
        refresh="1h",
    )


def watchlists() -> dict[str, Any]:
    members = (
        "SELECT instrument_id FROM v_instrument_list WHERE list = ${watchlist:sqlstring}"
    )
    return dashboard(
        "watchlists",
        "Watchlists and Groups",
        "The watchlists and instrument groups of the seed file (PRD FR-015), with the "
        "performance of their members and each group's equal-weighted performance.",
        [
            attribution(*MARKET_PROVIDERS),
            table(
                "Watchlist: ${watchlist}",
                f"""
                SELECT m.position AS "#",
                       m.symbol AS "Symbol",
                       m.instrument_name AS "Name",
                       f.provider AS "Provider",
                       f.day AS "Close of",
                       f.close AS "Close",
                       coalesce(f.currency, f.unit) AS "Unit",
                       CASE WHEN f.unit = 'percent' THEN 'pp' ELSE '%' END AS "In",
                       max(CASE WHEN f.unit = 'percent' THEN f.daily_change
                                ELSE f.daily_return * 100 END) AS "1 day",
                       {horizon_columns()}
                  FROM v_instrument_list m
                  LEFT JOIN v_performance f
                    ON f.instrument_id = m.instrument_id
                   AND f.observation_type = primary_observation_type(f.asset_type)
                 WHERE m.list = ${{watchlist:sqlstring}}
                 GROUP BY m.position, m.symbol, m.instrument_name, f.provider, f.day, f.close,
                          f.currency, f.unit
                 ORDER BY m.position, f.provider
                """,
                height=10,
                unit="none",
                description="In list order, each provider's series on its own row. Returns in "
                "percent; rates and yields change in percentage points.",
                overrides=change_overrides() + [override("#", decimals=0)],
            ),
            timeseries(
                "Watchlist relative performance",
                f"""
                SELECT day AS "time", symbol || ' · ' || provider AS metric, rebased AS value
                  FROM relative_performance(ARRAY({members}), $__timeFrom(), $__timeTo())
                 WHERE rebased IS NOT NULL
                 ORDER BY 1
                """,
                unit="none",
                decimals=1,
                height=9,
                description="Daily closes rebased to 100 at the first close in the time range.",
            ),
            table(
                "Group performance",
                """
                SELECT title AS "Group",
                       max(performance) FILTER (WHERE horizon = '1w') * 100 AS "1 week",
                       max(performance) FILTER (WHERE horizon = '1m') * 100 AS "1 month",
                       max(performance) FILTER (WHERE horizon = '3m') * 100 AS "3 months",
                       max(performance) FILTER (WHERE horizon = 'ytd') * 100 AS "YTD",
                       max(performance) FILTER (WHERE horizon = '1y') * 100 AS "1 year",
                       max(members_with_value) FILTER (WHERE horizon = '1w')
                           || ' of ' || max(members) AS "Members with a value (1 week)"
                  FROM v_group_performance
                 GROUP BY title
                 ORDER BY title
                """,
                width=12,
                height=8,
                unit="percent",
                decimals=2,
                description="The average of the members' returns, each member weighted "
                "equally, with its main series from the provider with the most daily closes. "
                "Rates and yields are not averaged.",
            ),
            table(
                "Group members: ${group}",
                f"""
                SELECT m.symbol AS "Symbol",
                       f.provider AS "Provider",
                       f.close AS "Close",
                       coalesce(f.currency, f.unit) AS "Unit",
                       {horizon_columns()}
                  FROM v_instrument_list m
                  LEFT JOIN v_performance f
                    ON f.instrument_id = m.instrument_id
                   AND f.observation_type = primary_observation_type(f.asset_type)
                 WHERE m.list = ${{group:sqlstring}}
                 GROUP BY m.position, m.symbol, f.provider, f.close, f.currency, f.unit
                 ORDER BY m.position, f.provider
                """,
                width=12,
                height=8,
                unit="none",
                overrides=change_overrides(),
                description="Each member's series from every provider, in percent.",
            ),
            table(
                "Watchlist freshness",
                f"""
                SELECT symbol AS "Symbol",
                       provider AS "Provider",
                       observation_type AS "Data",
                       freshness AS "Freshness",
                       observed_at AS "Latest value at",
                       age_seconds AS "Age"
                  FROM v_latest_observation
                 WHERE instrument_id IN ({members})
                   AND observation_type IN {PRICE_LIKE}
                 ORDER BY symbol, provider
                """,
                height=7,
                overrides=[age_override("Age", 2 * 86400, 5 * 86400)],
                description="How current the values behind the watchlist are.",
            ),
        ],
        variables=[
            variable(
                "watchlist",
                "Watchlist",
                """
                SELECT name AS __value, title AS __text FROM instrument_list
                 WHERE kind = 'watchlist' AND enabled ORDER BY name
                """,
                multi=False,
            ),
            variable(
                "group",
                "Group",
                """
                SELECT name AS __value, title AS __text FROM instrument_list
                 WHERE kind = 'group' AND enabled ORDER BY name
                """,
                multi=False,
            ),
        ],
        time_from="now-6M",
        refresh="1h",
    )


def portfolio() -> dict[str, Any]:
    chosen = "portfolio = ${portfolio:sqlstring}"
    money = {"unit": "none", "decimals": 2}
    return dashboard(
        "portfolio",
        "Portfolio",
        "The value of the holdings in the private portfolio file (PRD FR-016), in the "
        "portfolio's base currency. Tracking only: no trading, rebalancing or advice.",
        [
            attribution(*MARKET_PROVIDERS),
            text(
                "About this portfolio",
                """
Holdings come from the private portfolio file and are valued at each day's close, converted
into the base currency (**${base}**) at that day's exchange rate. Totals cover only the holdings
with a price and a rate. Everyone who can open this dashboard sees these holdings.
""",
                height=3,
            ),
            panel(
                "stat",
                "Totals (${base})",
                [
                    target(
                        f"""
                        SELECT sum(value) AS "Value",
                               sum(cost) AS "Cost",
                               sum(value) - sum(cost) AS "Unrealised profit"
                          FROM v_portfolio_holding
                         WHERE {chosen} AND value IS NOT NULL AND cost IS NOT NULL
                        """
                    )
                ],
                height=4,
                width=16,
                **money,
                options={
                    "reduceOptions": {"calcs": ["lastNotNull"], "fields": "", "values": False},
                    "textMode": "value_and_name",
                    "colorMode": "none",
                    "graphMode": "none",
                },
            ),
            panel(
                "stat",
                "Return on cost",
                [
                    target(
                        f"""
                        SELECT sum(value) / nullif(sum(cost), 0) - 1 AS "Return"
                          FROM v_portfolio_holding
                         WHERE {chosen} AND value IS NOT NULL AND cost IS NOT NULL
                        """
                    )
                ],
                height=4,
                width=8,
                unit="percentunit",
                decimals=2,
                options={
                    "reduceOptions": {"calcs": ["lastNotNull"], "fields": "", "values": False},
                    "textMode": "value",
                    "colorMode": "value",
                    "graphMode": "none",
                },
            ),
            table(
                "Holdings",
                f"""
                SELECT symbol AS "Symbol",
                       instrument_name AS "Name",
                       provider AS "Priced by",
                       quantity AS "Quantity",
                       price AS "Price",
                       price_currency AS "Currency",
                       price_day AS "Close of",
                       value AS "Value",
                       cost AS "Cost",
                       profit AS "Profit",
                       profit_percent AS "Profit %",
                       weight AS "Weight"
                  FROM v_portfolio_holding
                 WHERE {chosen}
                 ORDER BY value DESC NULLS LAST, symbol
                """,
                height=8,
                **money,
                overrides=[
                    override("Quantity", decimals=None),
                    override("Profit %", unit="percentunit", decimals=1),
                    override("Weight", unit="percentunit", decimals=1),
                ],
                description="Value and cost in the base currency. The cost is converted at the "
                "rate of the acquisition date, or of the first valued day.",
            ),
            timeseries(
                "Value and cost (${base})",
                """
                SELECT day AS "time", 'value' AS metric, value
                  FROM portfolio_value_history(${portfolio:sqlstring}, $__timeFrom(), $__timeTo())
                UNION ALL
                SELECT day, 'cost', cost
                  FROM portfolio_value_history(${portfolio:sqlstring}, $__timeFrom(), $__timeTo())
                 ORDER BY 1
                """,
                width=16,
                height=9,
                **money,
                description="Every calendar day, each holding at its newest close at most 7 "
                "days older. A holding counts from its acquisition date, or its first close.",
            ),
            panel(
                "piechart",
                "Allocation",
                [
                    target(
                        f"""
                        SELECT symbol AS metric, value
                          FROM v_portfolio_holding
                         WHERE {chosen} AND value IS NOT NULL
                         ORDER BY value DESC
                        """
                    )
                ],
                width=8,
                height=9,
                unit="none",
                decimals=2,
                options={
                    "reduceOptions": {"calcs": ["lastNotNull"], "fields": "", "values": True},
                    "pieType": "donut",
                    "legend": {"displayMode": "table", "placement": "right",
                               "values": ["percent"]},
                },
            ),
            table(
                "Price freshness",
                f"""
                SELECT symbol AS "Symbol",
                       provider AS "Priced by",
                       price_day AS "Close of",
                       extract(epoch FROM now() - price_day) AS "Age"
                  FROM v_portfolio_holding
                 WHERE {chosen}
                 ORDER BY price_day NULLS FIRST, symbol
                """,
                height=6,
                overrides=[age_override("Age", 3 * 86400, 7 * 86400)],
                description="The day of each holding's price. Without a close in the last 7 "
                "days a holding has no value.",
            ),
        ],
        variables=[
            variable(
                "portfolio",
                "Portfolio",
                "SELECT name FROM portfolio ORDER BY name",
                multi=False,
            ),
            {
                **variable(
                    "base",
                    "Base currency",
                    "SELECT base_currency FROM portfolio WHERE name = ${portfolio:sqlstring}",
                    multi=False,
                ),
                "hide": 2,
            },
        ],
        time_from="now-1y",
        refresh="1h",
    )


def all_dashboards() -> list[dict[str, Any]]:
    return [
        global_overview(),
        listed_market("stock-market", "Stock Market", "stock"),
        listed_market("etf-monitor", "ETF Monitor", "etf"),
        crypto(),
        forex(),
        bond_yields(),
        interest_rates(),
        commodities(),
        data_quality(),
        system_monitoring(),
        provider_availability(),
        collection_failures(),
        indicators(),
        collector_monitoring(),
        market_analytics(),
        watchlists(),
        portfolio(),
    ]


def render(board: dict[str, Any]) -> str:
    return json.dumps(board, indent=2, ensure_ascii=False) + "\n"


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__.split("\n\n")[0])
    parser.add_argument("--check", action="store_true", help="fail if the files are out of date")
    args = parser.parse_args()

    expected = {f"{board['uid']}.json": render(board) for board in all_dashboards()}
    if args.check:
        actual = {path.name: path.read_text() for path in OUTPUT.glob("*.json")}
        if actual != expected:
            stale = sorted(set(actual) ^ set(expected) | {
                name for name in expected if actual.get(name) != expected[name]
            })
            print(f"Dashboards out of date: {', '.join(stale)}. Run scripts/build_dashboards.py.")
            return 1
        print(f"{len(expected)} dashboards up to date.")
        return 0

    OUTPUT.mkdir(parents=True, exist_ok=True)
    for path in OUTPUT.glob("*.json"):
        if path.name not in expected:
            path.unlink()
    for name, content in expected.items():
        (OUTPUT / name).write_text(content)
    print(f"Wrote {len(expected)} dashboards to {OUTPUT}.")
    return 0


if __name__ == "__main__":
    sys.exit(main())
