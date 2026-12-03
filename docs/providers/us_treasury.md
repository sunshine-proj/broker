# US Department of the Treasury

Adapter: [backend/app/providers/us_treasury.py](../../backend/app/providers/us_treasury.py). Provider name in the seed file: `us_treasury`.

The endpoint and historical availability were checked on **2026-12-03** against live responses from the Treasury's website; the other facts on **2026-11-17**. Re-check when the adapter misbehaves.

## Supported Data

Daily Treasury Par Yield Curve Rates: the Treasury's par yields for constant maturities from 1 month to 30 years, stored as instrument quotes: `yield`, `reference`, `end_of_day`, unit `percent`.

They are the Treasury's own publication of the yields FRED republishes as `DGS1MO` to `DGS30`. Where both are configured, both are stored on the same instrument under their own provider.

## Symbols

Symbols are the field names of the XML feed, one per maturity:

| Field | Maturity | Field | Maturity |
| --- | --- | --- | --- |
| `BC_1MONTH` | 1 month | `BC_2YEAR` | 2 years |
| `BC_1_5MONTH` | 6 weeks | `BC_3YEAR` | 3 years |
| `BC_2MONTH` | 2 months | `BC_5YEAR` | 5 years |
| `BC_3MONTH` | 3 months | `BC_7YEAR` | 7 years |
| `BC_4MONTH` | 4 months | `BC_10YEAR` | 10 years |
| `BC_6MONTH` | 6 months | `BC_20YEAR` | 20 years |
| `BC_1YEAR` | 1 year | `BC_30YEAR` | 30 years |

`BC_30YEARDISPLAY` repeats the 30-year value and is not used. Some maturities were introduced later (4 months in 2022, 6 weeks in 2025). For earlier dates the field is missing, and nothing is stored.

## Endpoint

`GET https://home.treasury.gov/resource-center/data-chart-center/interest-rates/daily-treasury-rate-archives/par-yield-curve-rates-YYYY.xml`: one file per calendar year, with no parameters. The current year's file is updated each business day.

| Used for | Requests |
| --- | --- |
| Current values: the last five business days | The current year's file. While it has fewer than five days, the year before too. 1 or 2 requests. |
| History | One request per calendar year, for each maturity asked for. |

- The response is an Atom feed of OData entries. Each `m:properties` element has `d:NEW_DATE` (the business day, stored as midnight UTC) and one `d:BC_*` element per maturity, as text.
- Values are parsed from the text as exact decimals. An element with `m:null="true"` or no text is skipped.
- In January, a missing file for the new year (HTTP 404) is read as "nothing published yet". Any other missing file is an error.
- A year's file is about 350 KB and took under a second on 2026-12-03. The seed's timeout is 60 seconds.
- The XML is parsed with Python's standard library. It does not resolve external entities, and Python 3.12's expat refuses entity-expansion attacks.

### Change of Address

Until early December 2026 the adapter used the query feed `.../interest-rates/pages/xml?data=daily_treasury_yield_curve`. On 2026-12-03 it answered HTTP 404 after the Treasury's website was rebuilt. The yearly files are the ones the new website's own XML download links use for earlier months. The Treasury's [developer notice](https://home.treasury.gov/developer-notice-xml-changes) still described the old address on that date.

## Authentication

None.

## Rate Limits

None published. The seed sets a courtesy limit of 10 requests a minute. Collection needs 1 request a day, 2 early in January.

## Data Refresh Limitations

- One curve per business day, based on closing market bid prices at about 15:30 New York time, posted later that afternoon. The job runs at 23:30 UTC.
- No values on US federal holidays or market closures.
- The Treasury may correct a published value. Stored observations are immutable, so a later correction is logged as a conflict and not stored.

## Licensing

The data are works of the US government and in the public domain. The dashboards name the Treasury as the source.

## Historical Data Availability

Only 2024 onwards: on 2026-12-03 the files for 2024, 2025 and 2026 existed, and those for 2023 and earlier answered HTTP 404. A history request that reaches an unpublished year fails. Each maturity downloads a year's file again.

## Test Fixtures

`backend/tests/fixtures/us_treasury/` holds unmodified feeds, recorded on 2026-11-17 from the former query feed unless noted. The yearly files have the same format:

| Fixture | Response |
| --- | --- |
| `yield_curve_202611.xml` | November 2026, 10 business days |
| `yield_curve_202110.xml` | October 2021, before the 4-month bill existed |
| `yield_curve_empty.xml` | A month with no data |
| `yield_curve_202612.xml` | The current-month file of the new website, recorded 2026-12-03 |

## Sources

- [Daily Treasury Par Yield Curve Rates](https://home.treasury.gov/resource-center/data-chart-center/interest-rates/TextView?type=daily_treasury_yield_curve)
- [Developer notice on the XML feeds](https://home.treasury.gov/developer-notice-xml-changes)
