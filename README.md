# Financial Market Data Platform

A self-hosted financial market data aggregation platform supporting stocks, ETFs, cryptocurrencies, forex, government bond yields, interest rates, commodities, market indices, and economic indicators.

**Status:** Phases 0 to 7 are complete (the MVP). Phase 8 (additional market coverage) is complete except for the items its providers' free plans do not cover. Phases 9 (data quality and reliability), 10 (monitoring and alerting) and 11 (security and production deployment) are complete. Phase 12 adds user authentication (one login for the API and Grafana), analytics (returns, moving averages, volatility, relative performance, currency conversion, yield spreads and curves), watchlists, instrument groups and portfolio tracking; see [ROADMAP.md](ROADMAP.md). Phases 13 and 14 add a web frontend beside Grafana. For a production deployment, see [docs/deployment.md](docs/deployment.md). Collection runs automatically on schedules defined in the seed file, and the collected data is served by the REST API and shown in Grafana dashboards and a web frontend. Seven providers are integrated:

- **Twelve Data:** US stocks, ETFs, forex, spot gold.
- **CoinGecko:** crypto prices and market data, averaged across exchanges.
- **Binance:** exchange prices of crypto pairs, every minute.
- **ECB:** reference exchange rates, €STR, key rates, euro-area yield curves, euro-area statistics.
- **New York Fed:** SOFR, EFFR and OBFR.
- **US Treasury:** the daily Treasury par yield curve.
- **FRED:** US Treasury yields, federal funds rate, US statistics. Needs a key, and its jobs are disabled; see the licensing note in [docs/providers/fred.md](docs/providers/fred.md).

Collect financial data from multiple providers, normalize it, store historical observations, and visualize everything through Grafana or the web frontend.

## Features (planned)

- Multiple financial data providers
- Stocks, ETFs, crypto, forex, government bond yields, interest rates, commodities, indices, and economic indicators
- Historical market data
- Centralized PostgreSQL/TimescaleDB storage
- Automated data collection
- REST API
- Grafana dashboards
- Web frontend (HeroUI, dark theme)
- Docker Compose deployment
- Extensible provider architecture

## Architecture

```text
Financial Data Providers
        |
        v
Python Data Collectors
        |
        v
Data Normalization
        |
        v
PostgreSQL + TimescaleDB
        |
        +----------> FastAPI ------> Web frontend
        |
        +----------> Grafana
```

## Technology Stack

- Python 3.12+
- FastAPI
- PostgreSQL
- TimescaleDB
- SQLAlchemy (async, asyncpg)
- Alembic
- APScheduler
- Grafana
- React, TypeScript and HeroUI (web frontend)
- Docker Compose

## Data Providers

| Provider | Data | Key | Document |
| --- | --- | --- | --- |
| Twelve Data | US stocks, ETFs, intraday forex, spot gold | Required | [twelve_data.md](docs/providers/twelve_data.md) |
| CoinGecko | Cryptocurrency prices and market data | Optional | [coingecko.md](docs/providers/coingecko.md) |
| Binance | Exchange-specific cryptocurrency prices and candles | None | [binance.md](docs/providers/binance.md) |
| ECB | Reference exchange rates, €STR, key rates, euro-area yield curves and economic data | None | [ecb.md](docs/providers/ecb.md) |
| New York Fed | SOFR, EFFR, OBFR | None | [nyfed.md](docs/providers/nyfed.md) |
| US Treasury | Daily Treasury par yield curve | None | [us_treasury.md](docs/providers/us_treasury.md) |
| FRED | US Treasury yields, federal funds rate, US economic indicators | Required | [fred.md](docs/providers/fred.md) |

Not covered by the free plans in use: stocks outside the US, market indices, spot silver, crude oil and natural gas. Twelve Data offers them from its paid Grow plan. The funds SLV (silver) and USO (WTI crude futures) are tracked as a stand-in.

API access and coverage depend on provider subscriptions and licensing. Default collection intervals are sized to fit the providers' free plans; see the data refresh strategy in [PRD.md](PRD.md).

## Prerequisites

- Docker
- Docker Compose
- Git

API keys are required for providers that require authentication.

## Installation

### 1. Clone the repository

```bash
git clone <repository-url>
cd <repository-directory>
```

### 2. Configure the environment

Create `.env` with random passwords, then add the provider keys you have (`TWELVEDATA_API_KEY` and others):

```bash
python3 scripts/generate_env.py > .env
chmod 600 .env
```

Or copy `.env.example` and fill in every empty password; Docker Compose refuses to start while a required one is empty. `.env.example` ships without any password.

### 3. Start services

```bash
docker compose up -d --build
```

Database migrations and the seed file are applied automatically by the one-shot `migrate` service before the backend starts. In development, `docker-compose.override.yml` (loaded automatically) publishes the ports below; `docker-compose.yml` itself publishes none.

### 4. Check service status

```bash
docker compose ps
curl http://localhost:8000/api/v1/health
```

`migrate` is expected to show as exited with code 0.

### 5. Access applications

| Service | URL |
| --- | --- |
| Login | <http://localhost:8000/auth/login> |
| FastAPI | <http://localhost:8000> |
| API documentation | <http://localhost:8000/docs> (after signing in) |
| Web frontend | <http://localhost:8080/app/> (after signing in) |
| Web frontend, daisyUI version | <http://localhost:8081/app/> (after signing in) |
| Web frontend, coss ui version | <http://localhost:8082/app/> (after signing in) |
| Grafana | <http://localhost:3000> |
| Prometheus | <http://localhost:9090> |
| Alertmanager | <http://localhost:9093> |
| Backend metrics | <http://localhost:8000/metrics> |

Create your account before using the API or the web frontend (see [Authentication](#authentication)):

```bash
docker compose run --rm migrate python -m app.cli user add yourname --admin
```

In development, sign in to Grafana with `GRAFANA_ADMIN_USER` and the `GRAFANA_ADMIN_PASSWORD` from your `.env`; in production Grafana uses the platform's accounts.

All published ports bind to `127.0.0.1` by default, so PostgreSQL (`localhost:5432`) is reachable only from the host itself. In production only an HTTPS reverse proxy is published ([docs/deployment.md](docs/deployment.md)).

Data is stored in the named volumes `db_data`, `grafana_data`, `prometheus_data` and `alertmanager_data` and survives `docker compose down`. Use `docker compose down -v` only if you intend to delete it.

## Development

Requires Python 3.12+ (on Debian/Ubuntu also `python3.12-venv`).

Set up the backend development environment:

```bash
cd backend
python -m venv .venv
source .venv/bin/activate
pip install -r requirements-dev.txt
```

`requirements.txt` holds pinned runtime dependencies; `requirements-dev.txt` adds test and lint tooling.

Run the application (the database must be running: `docker compose up -d db`):

```bash
alembic upgrade head
python -m app.cli seed
uvicorn app.main:create_app --factory --reload
```

Outside Docker, settings are read from the repository-root `.env`, which points at the database published on `localhost`.

Run linting, the format check, and all tests:

```bash
scripts/check.sh
```

Arguments are passed to pytest, for example `scripts/check.sh -m "not integration"` to run only the tests that need no database.

Integration tests use a separate database (`POSTGRES_TEST_DB`), created automatically on the same server. They are skipped when the database is unreachable; set `REQUIRE_DATABASE=1` to make that a failure instead.

Without a local Python environment, run the same checks in a container attached to the Compose network:

```bash
docker compose up -d db
scripts/check-docker.sh
```

### Web Frontend

Requires Node.js 22.18 or newer. The backend must be running.

```bash
cd frontend
npm ci
npm run dev        # http://localhost:5180/app/, passes /api and /auth to localhost:8000
```

Set `BACKEND_URL` to use a backend at another address. Run linting, types, tests, the API type check and the build with:

```bash
scripts/check-frontend.sh
```

After changing the API, regenerate the schema (in the backend's Python environment) and the types:

```bash
scripts/export_openapi.py
cd frontend && npm run api:types
```

#### daisyUI comparison frontend

`frontend-daisyui/` is a second version of the web frontend, built with [daisyUI 5](https://daisyui.com/) instead of HeroUI, so the two can be compared before one of them is kept. It has the same pages, design rules and data. It imports the HeroUI frontend's API client, types and formatting from `frontend/src` (`api/`, `lib/` and the UI-free `Change`, `Sparkline` and `YieldCurveChart` components), so run `npm ci` in `frontend/` first. It is for development only: its container is defined in `docker-compose.override.yml`, and the production proxy does not serve it.

`docker compose up -d --build frontend-daisyui` serves the built version at <http://localhost:8081/app/>, beside the HeroUI one on port 8080. To work on it:

```bash
cd frontend-daisyui
npm ci
npm run dev        # http://localhost:5181/app/, beside the HeroUI frontend on 5180
npm run lint && npm run typecheck && npm test && npm run build
```

Both use the same session, so after signing in on one you are signed in on the other. Delete the folder that loses the comparison; if daisyUI is kept, move `api/` and `lib/` into it and update PRD FR-018 and the frontend design rules.

#### coss ui comparison frontend

`frontend-coss/` is a third version, built with [coss ui](https://coss.com/ui) (Base UI and Tailwind CSS) and laid out as analytics dashboards. It has the same pages and data as the other two, and adds:

- an overview with one period switch for its relative performance, largest moves, group returns and Bitcoin volume, a donut of the crypto market by coin, and a table of coins;
- bar charts of returns on the markets and lists pages, of monthly returns and traded volume on an instrument's page, and of job outcomes and stored values on the system page;
- a donut of the portfolio's allocation, and bars in table columns (volatility, market cap, supply, weight).

Like the daisyUI version it imports `api/`, `lib/` and `YieldCurveChart` from `frontend/src`, so run `npm ci` in `frontend/` first, and it is for development only. `docker compose up -d --build frontend-coss` serves the built version at <http://localhost:8082/app/>. To work on it:

```bash
cd frontend-coss
npm ci
npm run dev        # http://localhost:5182/app/
npm run lint && npm run typecheck && npm test && npm run build
```

coss ui is copied into the project, not installed as a package. The copies in `src/components/ui/`, `src/hooks/` and `src/lib/utils.ts` are kept as published and are not linted; change how they look where they are used. To add or update one, run `npx shadcn@latest add @coss/<name>`, then review `src/index.css`, where the command adds light-theme colours again, and pin any version it adds to `package.json`.

The backend design is described in [docs/architecture.md](docs/architecture.md).

## Project Structure

```text
backend/
    app/
        api/
        collectors/
        monitoring/  # Prometheus metrics
        providers/
        services/
        models/
        repositories/
        schemas/
        config/
        database.py
        main.py
    migrations/     # Alembic revisions
    seed.toml       # what the platform tracks
    tests/

frontend/           # the web frontend
    src/
        api/        # client, queries, types generated from openapi.json
        components/
        lib/        # formatting, names, chart colours
        pages/
    Caddyfile       # serves the built files under /app/
    openapi.json    # exported by scripts/export_openapi.py
frontend-daisyui/   # the same frontend in daisyUI, for comparison (development only)
frontend-coss/      # the same in coss ui, as analytics dashboards (development only)

grafana/
    dashboards/     # generated by scripts/build_dashboards.py
    provisioning/   # datasources and dashboard provider
prometheus/         # scrape configuration, alert rules and their tests
alertmanager/       # alert routing; no notification channel by default
proxy/              # Caddyfile of the production HTTPS reverse proxy
db/                 # database image: TimescaleDB with security updates
backup/             # the backup service's scripts
backups/            # database backups (not in version control)
docker-compose.yml           # the stack; publishes no ports
docker-compose.override.yml  # development: publishes ports on 127.0.0.1
docker-compose.prod.yml      # production: adds the HTTPS reverse proxy

scripts/            # check.sh, check-docker.sh, check-frontend.sh,
                    # check_monitoring.sh, export_openapi.py,
                    # build_dashboards.py, check_dashboards.py,
                    # generate_env.py, check_env.py, restore.sh,
                    # test_backup_restore.sh, smoke_test.sh
docs/
    architecture.md
    monitoring.md   # metrics, alerts and notifications
    deployment.md   # production: configuration, HTTPS, access, backups, upgrades
    providers/      # integration requirements, and one document per provider (from Phase 4)
```

## API

Base path: `/api/v1`. Interactive documentation: <http://localhost:8000/docs> (Swagger UI), schema at `/openapi.json`.

| Method | Endpoint | Description |
| --- | --- | --- |
| GET | `/health` | Health status (no sign-in needed) |
| GET | `/auth/me` | The signed-in user and role |
| GET | `/instruments` | Instruments, with each provider's symbol. Filters: `asset_type`, `provider`, `search`, `enabled` |
| GET | `/instruments/{id}` | Instrument details |
| GET | `/prices/latest` | Latest value of each instrument from each provider. Filters: `asset_type`, `symbol`, `instrument_id`, `provider`, `observation_type` |
| GET | `/prices/history` | Values of one instrument over time (`instrument_id`; `observation_type`, `provider`, `start`, `end`; `bucket=5min\|15min\|30min\|1h\|4h\|1day` returns only the last value of each bucket) |
| GET | `/ohlcv` | Candles of one instrument (`instrument_id`; `interval`, `provider`, `start`, `end`) |
| GET | `/forex/rates` | Latest currency rates. Filters: `base`, `quote`, `provider`, `quote_kind` |
| GET | `/bonds/yields` | Latest government bond yields. Filters: `country`, `provider` |
| GET | `/indicators` | Economic indicators with their latest value. Filters: `country`, `provider`, `frequency`, `enabled` |
| GET | `/indicators/{code}/observations` | Values of one indicator (`start`, `end`, `include_revisions`) |
| GET | `/providers` | Providers, their rate limits and health |
| GET | `/collectors/status` | Collection jobs: schedule, last run, outcome, next run |
| GET | `/collectors/executions` | Run history, newest first. Filters: `job`, `status` |
| GET | `/analytics/performance` | Each series' latest daily close with its returns over 1 week, 1 month, 3 months, YTD and 1 year, moving averages and volatility. Filters: `symbol`, `asset_type`, `provider`, `list` (a watchlist or group); `currency` adds the close converted |
| GET | `/analytics/daily` | Daily closes of one instrument with daily return, moving averages and volatility (`instrument_id`; `observation_type`, `provider`, `currency`, `start`, `end`) |
| GET | `/analytics/returns` | Weekly or monthly returns of one instrument (`instrument_id`, `period=week\|month`; `provider`, `start`, `end`) |
| GET | `/analytics/relative` | Daily closes rebased to 100 (`instrument_id`, repeatable, and/or `list`; `provider`, `start`, `end`) |
| GET | `/analytics/spreads`, `/analytics/spreads/{name}` | Yield spreads of the seed file, latest and history, in points and basis points |
| GET | `/analytics/yield-curves` | Each curve's yields by maturity, with a week, a month and a year earlier. Filter: `curve` |
| GET | `/watchlists`, `/watchlists/{name}` | Watchlists and their instruments, in order |
| GET | `/groups`, `/groups/{name}` | Instrument groups, their members and equal-weighted performance |
| GET | `/portfolios`, `/portfolios/{name}` | Portfolios: totals, and each holding's value, cost, profit and weight in the base currency |
| GET | `/portfolios/{name}/history` | A portfolio's value and cost on every day (`start`, `end`) |
| GET | `/quality/issues` | Data-quality issues, most recently seen first. Filters: `kind`, `status`, `provider`, `symbol`, `start`, `end` (last seen; default the last 7 days) |
| POST | `/collectors/{job}/run` | Run a job now (requires `X-API-Key`; see [Collecting Data](#collecting-data)) |

Conventions:

- **Pages:** lists return `{"items": [...], "limit": 100, "offset": 0, "has_more": false}`. `limit` is at most 1000. Fetch the next page with `offset` = `offset` + `limit`.
- **Values:** sent as strings (`"1.1052"`), so no precision is lost.
- **Timestamps:** ISO 8601 in UTC with a `Z`. `start` is inclusive and `end` exclusive; a timestamp without an offset is read as UTC.
- **Time series:** returned oldest first. Default ranges are 30 days for price history, 90 days for candles, 10 years for indicators, 2 years of periods for `/analytics/returns` and 1 year for the other analytics and portfolio history.
- **Analytics:** calculated from stored daily closes, one per instrument, provider and UTC day (the daily candle, else the day's last value), dated by the start of the day. Returns are fractions (`"0.05"` is 5 %); rates and yields change in percentage points instead, which `measured_in` says. Nothing is estimated: without a close or an exchange rate, the value is empty.
- **Several providers:** values from different providers are never merged. Each comes back as its own item, with its `provider`, `freshness` (`real_time`, `delayed`, `end_of_day`) and `quote_kind` (`traded`, `indicative`, `reference`).
- **Errors:** `{"error": {"code": "...", "message": "...", "details": {...}}}`. For example, `instrument_not_found` (404), `unknown_provider` (422), `invalid_time_range` (422), `validation_error` (422).

Every endpoint except `/health` needs a signed-in user: a browser session from the login page, or an API token. Without one the API answers `401` (`authentication_required`), and `/docs` sends you to the login page.

Examples, with an API token (`python -m app.cli token create yourname laptop`):

```bash
export TOKEN=...   # printed once by `token create`
curl -H "Authorization: Bearer $TOKEN" "http://localhost:8000/api/v1/auth/me"
curl -H "Authorization: Bearer $TOKEN" "http://localhost:8000/api/v1/prices/latest?asset_type=crypto"
curl -H "Authorization: Bearer $TOKEN" "http://localhost:8000/api/v1/forex/rates?base=EUR&quote=USD"
curl -H "Authorization: Bearer $TOKEN" "http://localhost:8000/api/v1/analytics/performance?list=core&currency=EUR"
```

In Swagger UI (`/docs`), signing in first is enough; **Authorize** takes a token instead.

## Web Frontend

Open <http://localhost:8080/app/> (in production `https://DOMAIN/app/`) and sign in with your platform account. It shows the same data as Grafana, read through the REST API:

| Page | Shows |
| --- | --- |
| Overview | Key values, the largest moves, and whether data is arriving |
| Markets | Stocks, ETFs, crypto, forex and commodities, each with changes from a day to a year |
| Instrument | One instrument's prices, candles, moving averages and returns, per provider |
| Rates | Yield curves against earlier ones, yield spreads, money-market rates and bond yields |
| Economy | Economic indicators and their history |
| Compare | Several instruments rebased to 100 |
| Lists | Watchlists and groups |
| Portfolio | Value, cost, profit and holdings |
| System | Providers, jobs, runs and data-quality issues; "Run now" asks for `ADMIN_API_KEY` |

System metrics, firing alerts and custom queries are in Grafana only. The licensing note under [Grafana](#grafana) applies here too. Charts are drawn with TradingView's Lightweight Charts, whose logo on each chart is part of its licence terms.

## Grafana

Open <http://localhost:3000> and sign in with `GRAFANA_ADMIN_USER` and `GRAFANA_ADMIN_PASSWORD`. The dashboards are in the **Market Data** folder:

| Dashboard | Shows |
| --- | --- |
| Global Market Overview | Key values, relative performance and the latest value of everything tracked |
| Stock Market, ETF Monitor | Latest prices, daily change, price and performance charts, daily candles |
| Cryptocurrency Market | Prices, market capitalization, volume, supply and dominance; Binance exchange prices beside CoinGecko's averages |
| Forex Monitor | Market and ECB reference rates, side by side |
| Government Bond Yields | Yield curve and yield history of the US Treasury curve and the euro area curves; choose a curve and a provider |
| Interest Rates | €STR, ECB key rates, SOFR, EFFR, OBFR and the federal funds rate |
| Commodities | Spot gold price and daily candles; gold, silver and oil fund share prices |
| Economic Indicators | Latest values, history and revisions of each indicator |
| Collector Monitoring | Provider health, jobs, runs per hour, run durations, collection latency, failures |
| Data Quality | Open issues, gaps and their backfill, conflicts and spikes, provider comparison, suspect values, collection latency |
| System Monitoring | Availability of the backend, database, Prometheus and Alertmanager; firing alerts; API traffic, errors and latency |
| Provider Availability | Health, success rate, requests by outcome, latency, retries and rate limiting per provider |
| Collection Failures | Firing collection alerts, failed runs, time since each job's last success, errors |
| Market Analytics | Performance over standard horizons, relative performance, moving averages, monthly returns, closes converted into a chosen currency, yield spreads and the yield curve against earlier curves |
| Watchlists and Groups | A watchlist's instruments and their performance, and each group's equal-weighted performance |
| Portfolio | A portfolio's value, cost, profit, holdings, allocation and value history |

Every dashboard has:

- **Variables** to choose instruments, and a time range.
- **A data freshness table:** the age of the newest data, coloured by what is normal for that data.
- **The attribution its providers' licences require.**
- **Labels on every value:** values from different providers are shown separately, labelled real-time, delayed or end-of-day, and traded, indicative or reference.

How it is set up:

- **Read-only access:** Grafana connects as a read-only database role (`GRAFANA_DB_USER`), which the `migrate` service creates and updates on every start. The role can only read, and each query is stopped after 30 seconds.
- **Provisioning:** the datasource and dashboards are provisioned from `grafana/` at start-up. Changes made in the Grafana interface are not kept.
- **Generated dashboards:** the dashboards are generated by [scripts/build_dashboards.py](scripts/build_dashboards.py). To change one, edit the script and regenerate:

  ```bash
  python3 scripts/build_dashboards.py
  ```

  Grafana picks up the change within a minute. A test fails if the JSON and the script disagree.
- **Checking a running Grafana:** this runs every dashboard query through Grafana itself and reports any that fail:

  ```bash
  set -a; . ./.env; set +a; python3 scripts/check_dashboards.py
  ```

**Licensing:** Twelve Data's free plan is described as "internal non-display usage only". Whether showing its data on a personal dashboard is allowed is unresolved; see [docs/providers/twelve_data.md](docs/providers/twelve_data.md).

## Configuration

Application configuration is provided through environment variables, read from `.env` by Docker Compose.

| Variable | Default | Description |
| --- | --- | --- |
| `BIND_ADDRESS` | `127.0.0.1` | Host address the published ports bind to |
| `BACKEND_PORT` | `8000` | Host port for the FastAPI backend |
| `GRAFANA_PORT` | `3000` | Host port for Grafana |
| `FRONTEND_PORT` | `8080` | Host port for the web frontend |
| `FRONTEND_DAISYUI_PORT` | `8081` | Host port for the daisyUI version of the web frontend (development only) |
| `FRONTEND_COSS_PORT` | `8082` | Host port for the coss ui version of the web frontend (development only) |
| `POSTGRES_PORT` | `5432` | Host port for PostgreSQL |
| `POSTGRES_DB` | `marketdata` | Database name |
| `POSTGRES_USER` | `marketdata` | Database user |
| `POSTGRES_PASSWORD` | (empty) | Database owner's password (required). Used by migrations, the seed file, backups and the command line; the backend has its own role. |
| `POSTGRES_TEST_DB` | `marketdata_test` | Database used only by integration tests |
| `POSTGRES_HOST` | `localhost` | Database host; Docker Compose sets it to `db` for the backend |
| `LOG_LEVEL` | `INFO` | `DEBUG`, `INFO`, `WARNING`, `ERROR` or `CRITICAL` |
| `LOG_FORMAT` | `json` | `json` (one object per line) or `text` |
| `SCHEDULER_ENABLED` | `false` (`true` in the backend container) | Run the collection jobs on their schedules in this process. Enable it in one process only. |
| `ADMIN_API_KEY` | (empty) | Key for triggering a job through the API (`X-API-Key` header). Empty disables API triggers. |
| `SEED_FILE` | `backend/seed.toml` | Seed file to apply; in Docker, a path inside the backend image |
| `SESSION_HOURS` | `12` | How long a sign-in lasts |
| `LOGIN_MAX_FAILURES`, `LOGIN_LOCKOUT_MINUTES` | `5`, `15` | Failed logins in a row that lock an account, and for how long |
| `PORTFOLIO_FILE` | `portfolio/portfolio.toml` | Private portfolio holdings (see [Portfolio Tracking](#portfolio-tracking)); outside Docker only |
| `PORTFOLIO_DIR` | `./portfolio` | Host directory mounted read-only into `migrate`, holding `portfolio.toml` |
| `FRED_API_KEY` | (empty) | [FRED](https://fredaccount.stlouisfed.org/apikeys) API key. Required for FRED collection. |
| `COINGECKO_API_KEY` | (empty) | Optional [CoinGecko](https://www.coingecko.com/en/api) Demo key. Without it, CoinGecko's keyless API is used, at about 5 calls a minute. |
| `TWELVEDATA_API_KEY` | (empty) | [Twelve Data](https://twelvedata.com/pricing) API key. The free Basic plan is enough for the default instruments. Without it, Twelve Data collection fails and is reported as a provider failure. |
| `GRAFANA_ADMIN_USER` | `admin` | Grafana administrator user |
| `GRAFANA_ADMIN_PASSWORD` | (empty) | Grafana administrator password (required) |
| `GRAFANA_DB_USER` | `grafana_reader` | Read-only database role Grafana connects with |
| `GRAFANA_DB_PASSWORD` | (empty) | Its password (required). Changing it updates the role on the next start. |
| `BACKEND_DB_USER` | `marketdata_app` | The backend's database role: read, insert, update only |
| `BACKEND_DB_PASSWORD` | (empty) | Its password (required); kept up to date by `migrate` |
| `BACKUP_DIR` | `./backups` | Where the backup service writes database backups |
| `BACKUP_INTERVAL_HOURS` | `24` | Hours between backups |
| `BACKUP_KEEP` | `7` | Backups kept |
| `BACKUP_UID`, `BACKUP_GID` | `1000` | Owner of `BACKUP_DIR` on the host |
| `COMPRESS_AFTER_DAYS` | `30` | Compress market observations and candles older than this many days. Empty: never. |
| `OBSERVATION_RETENTION_DAYS` | (empty) | Drop market observations older than this many days, for good. Empty keeps everything. |
| `CANDLE_RETENTION_DAYS` | (empty) | The same for candles. Economic observations are never dropped. |
| `PROMETHEUS_PORT` | `9090` | Host port for Prometheus |
| `ALERTMANAGER_PORT` | `9093` | Host port for Alertmanager |
| `PROMETHEUS_RETENTION` | `15d` | How long Prometheus keeps metrics |

Database and Grafana credentials are applied when their volumes are first created; changing them later in `.env` does not alter an existing volume. The production-only settings (domain, HTTPS, the API account) are described in [docs/deployment.md](docs/deployment.md).

The storage settings are applied by the `migrate` service at every start (`python -m app.cli storage-policies`), so changing one and restarting is enough. A provider's timeouts, retries, rate limits and the name of its key variable are set in `backend/seed.toml`; adding a provider is described in [docs/providers/README.md](docs/providers/README.md). Credentials are read from the environment only and are never stored in the database.

Never commit API credentials or production secrets.

## Tracked Instruments

What the platform tracks is defined in [backend/seed.toml](backend/seed.toml): exchanges, providers, instruments, the symbol each provider uses for an instrument, and economic indicators. The file documents its own format.

- It is applied on every startup, and applying it again changes nothing.
- An entry is matched on its natural key and updated in place.
- Removing an entry does not delete it, because stored history refers to it. Set `enabled = false` to stop tracking something.
- An invalid file stops the startup, and the `migrate` service log says what is wrong.

After editing the file, rebuild and restart: `docker compose up -d --build`.

The file currently tracks:

- 7 US stocks, 9 ETFs (including the gold, silver and oil funds GLD, SLV and USO), 5 forex pairs and spot gold through Twelve Data;
- 10 cryptocurrencies through CoinGecko;
- 5 Tether-quoted crypto pairs through Binance;
- 14 euro reference exchange rates, €STR, two ECB key rates, 8 euro-area government yields and 7 euro-area economic indicators through the ECB;
- SOFR, EFFR and OBFR through the New York Fed;
- 11 US Treasury par yields through the US Treasury;
- 6 US Treasury yields, the effective federal funds rate and 6 US economic indicators through FRED (disabled).

Instruments carry metadata such as country, FIGI, ETF issuer and focus, pair base and quote, and yield-curve maturity. Each provider's share is sized to its free plan. To find the symbol a provider uses:

```bash
docker compose run --rm migrate python -m app.cli search twelve_data "apple"
```

## Authentication

Only signed-in users can use the API, its documentation and, in production, Grafana (PRD FR-017). There is no sign-up: an administrator creates accounts on the command line.

```bash
docker compose run --rm migrate python -m app.cli user add alice --admin   # asks for a password
docker compose run --rm migrate python -m app.cli user add bob             # a viewer
docker compose run --rm migrate python -m app.cli token create bob script --days 90
```

- **Browsers** sign in at `/auth/login` and out at `/auth/logout`; the web frontend uses the same session. A session lasts `SESSION_HOURS` (12).
- **Scripts** send a personal API token: `Authorization: Bearer <token>`. It is printed once and stored only as a hash.
- **Roles:** `viewer` and `admin` both read everything; `admin` also administers Grafana.
- **Lockout:** 5 failed logins in a row lock an account for 15 minutes. `user password NAME` sets a new password and unlocks it.
- **Grafana:** in production the proxy passes the signed-in user to Grafana, so there is one login for everything. In development Grafana keeps its own administrator login on localhost.

All commands (`user add|password|role|enable|disable|list`, `token create|revoke|list`) are listed in [docs/deployment.md](docs/deployment.md#accounts).

## Watchlists and Groups

Watchlists (`[[watchlists]]`, an ordered list of instruments to follow together) and groups (`[[groups]]`, instruments that belong together, with an equal-weighted performance) are defined in [backend/seed.toml](backend/seed.toml), like instruments, and are read-only in the API and Grafana. Yield spreads (`[[spreads]]`) are defined there too. A list removed from the file is disabled, not deleted.

## Portfolio Tracking

Holdings come from a private file, `portfolio/portfolio.toml`, which is git-ignored and must never be committed. Start from the example:

```bash
cp portfolio/portfolio.example.toml portfolio/portfolio.toml
chmod 644 portfolio/portfolio.toml   # the migrate container reads it as another user
```

The file is loaded at every start (`docker compose up`), and replaces every stored portfolio: a portfolio removed from the file is removed, and without the file there are none. To reload it without restarting the stack:

```bash
docker compose run --rm migrate python -m app.cli portfolio
```

Each holding names an instrument of the seed file, the provider whose daily closes value it, a quantity, a cost basis and its currency, and optionally an acquisition date. Values are converted into the portfolio's base currency at each day's exchange rate. This tracks value only: it does not trade, rebalance or advise. **Every signed-in user sees the holdings**, and they are included in database backups.

## Collecting Data

Collection runs automatically. The backend container runs a scheduler that starts each job defined under `[[jobs]]` in [backend/seed.toml](backend/seed.toml):

| Job | Schedule (UTC) |
| --- | --- |
| `twelve_data_listed_quotes` | Every 15 minutes, during New York trading hours |
| `twelve_data_forex_quotes` | Every 30 minutes |
| `twelve_data_commodity_quotes` | Every 30 minutes |
| `twelve_data_daily_candles` | Daily at 00:40, retried once after an hour if it fails |
| `coingecko_quotes` | Every 5 minutes |
| `coingecko_dominance` | Every 2 hours |
| `ecb_daily_quotes` | Daily at 16:00, with retry |
| `ecb_indicators` | Daily at 10:00, with retry |
| `binance_quotes` | Every minute |
| `binance_daily_candles` | Daily at 00:10, with retry |
| `nyfed_quotes` | Daily at 20:30, after the New York Fed's same-day revision window, with retry |
| `us_treasury_quotes` | Daily at 23:30, with retry |
| `data_quality_check` | Every 15 minutes; reads the database only (see [Data Quality](#data-quality)) |
| `twelve_data_backfill`, `coingecko_backfill`, `binance_backfill`, `ecb_backfill`, `nyfed_backfill`, `us_treasury_backfill` | Daily between 03:10 and 04:00, a few requests each |
| `fred_daily_quotes`, `fred_indicators` | Disabled until `FRED_API_KEY` is set and FRED's terms are settled |

When the seed file is applied, the jobs are checked against every provider's rate limits. A configuration that would exceed one stops the startup, and the `migrate` log names the provider and the jobs.

See the jobs, their last outcome and their next run:

```bash
docker compose run --rm migrate python -m app.cli jobs
```

Run a job now. From the command line:

```bash
docker compose run --rm migrate python -m app.cli run ecb_daily_quotes
```

Or through the API, with `ADMIN_API_KEY` set:

```bash
curl -X POST -H "X-API-Key: $ADMIN_API_KEY" http://localhost:8000/api/v1/collectors/ecb_daily_quotes/run
```

A job never runs twice at the same time. Every run is recorded in the `collector_execution` table with its trigger, status, record count and error.

Collections can also be run directly, outside the jobs and without execution history:

```bash
docker compose run --rm migrate python -m app.cli collect quotes twelve_data
docker compose run --rm migrate python -m app.cli collect candles twelve_data --interval 1day --days 30
docker compose run --rm migrate python -m app.cli collect quotes coingecko
docker compose run --rm migrate python -m app.cli collect history coingecko --days 90
docker compose run --rm migrate python -m app.cli collect quotes ecb
docker compose run --rm migrate python -m app.cli collect history ecb --days 365
docker compose run --rm migrate python -m app.cli collect indicators ecb
docker compose run --rm migrate python -m app.cli collect quotes fred
docker compose run --rm migrate python -m app.cli collect indicators fred
```

Each run uses provider credits:

- **Twelve Data:** 20 for quotes or candles of the default instruments. The free plan allows 8 a minute, so a run takes about two minutes.
- **CoinGecko:** 2 for current values and dominance, and 10 for history, one per coin. History is limited to the past 365 days and stops 2 days short of today, because CoinGecko may still revise recent values.

- **ECB:** no key and no published limit. A collection takes a few requests.
- **FRED:** one request per series, within 120 a minute.

CoinGecko's free plans require attribution ("Powered by CoinGecko") wherever its data is displayed, ECB data must cite the ECB as its source, and applications using the FRED API must show FRED's notice. FRED's terms also prohibit archiving its content, which is unresolved; see [docs/providers/fred.md](docs/providers/fred.md). Provider limits and licensing are documented in [docs/providers/](docs/providers/).

### Checking the External APIs

Check that every provider's API still delivers data:

```bash
docker compose run --rm migrate python -m app.cli check-providers
docker compose run --rm migrate python -m app.cli check-providers ecb us_treasury   # only these
```

After a code change, rebuild the image first (`docker compose build`).

For each provider of the seed file, each kind of import its adapter offers (quotes, candles, quote history, indicators) is requested once, for the first instrument or series mapped to it, and parsed as in collection. Nothing is stored. A passing check says that the API answers and its responses are understood, not that every symbol works.

Each line ends as `ok`, `empty` (answered without values), `failed`, or `skipped` (disabled, or its API key is not set). The command exits with 2 if anything is `empty` or `failed`, and with 1 if it could not run.

The requests are real and use quota: 2 Twelve Data credits and 3 CoinGecko calls for a full check. They are not retried. The command has its own rate limiter, which does not know what the running backend has used, so do not run it in a tight loop.

## Data Quality

The `data_quality_check` job looks for problems in the stored data every 15 minutes and records each one as an issue (PRD FR-012). It never changes or deletes a value.

| Issue | Meaning |
| --- | --- |
| `stale` | A series has nothing newer than its job allows: by default three intervals, or four days for a daily job. Market-hours series are checked only while their session runs. Closes when a newer value arrives. |
| `gap` | Two consecutive values are further apart than the job allows (`gap_after_minutes`; candles by default their interval), within the last 30 days of what the job collected. Closed by backfill. |
| `conflict` | A provider re-sent a stored value differently. The stored value is kept and marked suspect. |
| `spike` | A price moved more than 20 %, or a rate or yield more than 1 point, from the value before. The value is marked suspect. |
| `discrepancy` | Two providers' values of the same instrument at the same time differ by more than 2 % (or 0.1 points). Closes when they agree again. |

- **Backfill:** each provider's backfill job re-fetches a few gaps a day from the provider's history, within its rate budget. A gap is then `filled`, `no_data` (the provider has nothing for it, such as an exchange holiday) or `unrecoverable` (the provider has no history for that data, as for Binance prices).
- **Thresholds:** set per job in `backend/seed.toml` (`stale_after_minutes`, `gap_after_minutes`, `business_days_only`) and on the quality job (`spike_percent`, `spike_points`, `discrepancy_percent`, `discrepancy_points`).
- **Where to see them:** the Data Quality dashboard, `GET /api/v1/quality/issues`, and the `quality_status` of each observation in the API.

Run the checks now:

```bash
docker compose run --rm migrate python -m app.cli run data_quality_check
```

## Monitoring and Alerts

Prometheus scrapes the backend's metrics (`/metrics`) every 30 seconds and evaluates the alert rules; Alertmanager groups and routes the alerts. The alerts cover the backend and database being down, API errors, failing or overdue collection jobs, providers down, degraded, rate limited or out of budget, and stale data.

No notification channel is configured: alerts appear in Alertmanager, Prometheus and the System Monitoring and Collection Failures dashboards. [docs/monitoring.md](docs/monitoring.md) lists every metric and alert with what to do about it, and shows how to add email or webhook notifications.

Check the Prometheus and Alertmanager configuration and unit-test the alert rules (needs Docker):

```bash
scripts/check_monitoring.sh
```

## Backups

The `backup` service backs up the database once a day into `./backups` and keeps the last 7, each checked and checksummed; failures and missed backups raise alerts. Copy them off the machine. Restore one into a new database with `scripts/restore.sh FILE [DATABASE]`, and test the whole cycle with `scripts/test_backup_restore.sh`. The details, including restoring the live database, are in [docs/deployment.md](docs/deployment.md#backups).

## Restart and Recovery

- **Stored data** lives in the `db` volume and survives restarts and rebuilds. Only `docker compose down -v` deletes it.
- **Interrupted runs:** a job run cut off by a restart is left as `running`. At start-up the backend closes it as `failed`, with the error "interrupted: the process stopped before the run finished". The job's lock goes with the dead process's database connection, so the next run starts normally.
- **Schedules** come from the database at start-up, and every job resumes at its next scheduled time. Runs missed while the backend was down are not repeated; anything they would have collected that is still available shows up as a gap, which backfill re-fetches.
- **Rate limits** are counted in memory and start from zero after a restart. A provider that answers HTTP 429 pauses its requests until its allowance returns, and the startup budget check keeps planned daily and monthly use within quota.
- **Provider outages** are contained: the failing provider's runs are recorded as failed, its health goes from `degraded` to `down` after three failures in a row, and its series become stale. Other providers carry on. When it recovers, its health returns to `healthy`, the stale issues close, and the missed range is backfilled where the provider keeps history.

## Development Roadmap

See [ROADMAP.md](ROADMAP.md).

## Agent Instructions

AI coding agents must read:

- [AGENTS.md](AGENTS.md)
- [PRD.md](PRD.md)
- [SKILLS.md](SKILLS.md)
- [ROADMAP.md](ROADMAP.md)

Development must follow the roadmap sequentially.

## License

To be determined.
