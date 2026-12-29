---
name: frontend-design
description: Design rules for the web frontend in frontend/ (HeroUI v3, dark theme, financial data). Read before adding or changing a page, component, chart, colour or text there.
---

# Frontend Design

The web frontend is a data tool for one person or a small team. They come to read numbers, compare them, and check whether they can be trusted. Every rule below serves that.

## Tokens

| Token | Value | Use |
| --- | --- | --- |
| `--background` | `#0b0c0f` | Page |
| `--surface` | `#15171c` | Panels; every chart sits on this colour |
| `--surface-secondary`, `--surface-tertiary` | `#1b1e24`, `#22252c` | Table heads, the active navigation item |
| `--muted` | `#9a9ea8` | Secondary text |
| `--accent` | `#2f7fdc` | The one interactive colour: focus, selection, the main button |
| `--color-up`, `--color-down` | `#53c556`, `#f0787a` | Direction of a change, nothing else |
| `--panel-radius` | `0.75rem` | Panels and tiles |

They are defined in `frontend/src/index.css`, chart colours in `frontend/src/lib/colors.ts` (the canvas needs plain hex). Never write a colour in a component.

- **Dark only.** There is no light theme and no switch.
- **Type:** IBM Plex Sans, weights 400, 500 and 600. Numbers use `tabular-nums`. Sentence case, no all-caps labels.
- **Depth** comes from surface steps and one-pixel borders, not shadows, gradients or glows.

## Components

- Use HeroUI v3 first. It is not v2: compound parts (`Table.Header`, `Modal.Dialog`), no provider, no `framer-motion`. The docs for the installed version are in `frontend/node_modules/@heroui/react/docs`; read those, not memory.
- Reuse what is there before adding anything:

| Need | Component |
| --- | --- |
| Page heading and provider attribution | `Page` |
| A titled box | `Panel` |
| Loading, error and empty states | `Loaded`, `Failure`, `Empty` |
| Choosing one of a few, or one of many | `Choice`, `Pick` |
| Finding an instrument | `InstrumentPicker` |
| A headline number | `Stat` |
| Any table; the table of instruments | `DataTable`, `MarketTable` |
| A change with sign and colour | `Change` |
| Lines or candles over time; yields by maturity | `TimeChart`, `YieldCurveChart` |

- One panel holds one question. Do not nest panels, and do not put a chart in a panel for each of several numbers a table shows better.

## Numbers

- Format only through `lib/format.ts`. The API sends decimals as strings; convert them for display only, never to calculate something the API could return.
- A missing value is a dash (`–`), never 0 and never carried forward.
- Changes carry a sign as well as a colour. Prices change in percent; rates and yields change in percentage points (`pp`), as `measured_in` says.
- Show the currency or unit. Never assume USD.
- Times are UTC and say so. Say how old a value is, and whether it is real-time, delayed, end-of-day or reference.
- Values from different providers are separate rows or lines, each naming its provider.
- Numeric columns are right-aligned, with their heads.

## Charts

- Series colours are assigned from `SERIES` in order and stay with their series when others are removed. The order is validated for colour-vision deficiencies on `--surface`. Never add a ninth colour; limit the number of series instead.
- One vertical axis. To compare different scales, rebase to 100.
- Two or more series need a legend. Every time chart has a crosshair readout and a table view.
- An empty range says when the latest value is from and what to do.
- Keep the TradingView logo on `lightweight-charts`; it covers the attribution its licence asks for.

## Words

- Plain and short. Name things as the user knows them ("Rates", "Data quality"), not as the code does.
- A button says what it does ("Run now"). An error says what happened and what to do.
- No decoration text: no taglines, no emoji, no welcome messages.

## Every page

1. Works at 390 px wide: the page itself never scrolls sideways, wide tables scroll in their own box.
2. Works by keyboard, with visible focus; icons without text have an `aria-label`.
3. Passes `providers` to `Page`, so the attribution their licences require is shown.
4. Keeps its state (range, choice) usable after a reload where that is in the URL already.
5. Is looked at in a browser with real data, at both widths, before it is called done.
