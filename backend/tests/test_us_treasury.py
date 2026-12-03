"""US Treasury adapter, against feeds recorded from home.treasury.gov.

The fixtures under tests/fixtures/us_treasury/ are unmodified XML feeds,
recorded 2026-11-17 from the former month queries and, for December 2026,
2026-12-03 from the current-month file. The year files the adapter reads have
the same format. No test calls the network.
"""

from datetime import UTC, datetime
from decimal import Decimal
from pathlib import Path

import httpx
import pytest

from app.config.settings import Settings
from app.models.enums import AssetType, Freshness, JobKind, ObservationType, QuoteKind
from app.providers.base import Capability
from app.providers.errors import ProviderConfigurationError, ProviderResponseError
from app.providers.factory import ADAPTERS
from app.providers.us_treasury import UsTreasuryProvider
from app.services.seed import load_seed_file
from tests.providers_support import make_client

pytestmark = pytest.mark.anyio

FIXTURES = Path(__file__).parent / "fixtures" / "us_treasury"
NOW = datetime(2026, 11, 17, 7, tzinfo=UTC)


def recorded(name: str) -> httpx.Response:
    return httpx.Response(200, content=(FIXTURES / name).read_bytes())


EMPTY = "yield_curve_empty.xml"


class Api:
    """Answers by the year asked for and records the requests.

    A year maps to a fixture, or to None for HTTP 404; other years are empty.
    """

    def __init__(self, years: dict[int, str | None] | None = None) -> None:
        self.years = years or {}
        self.requests: list[httpx.Request] = []

    def __call__(self, request: httpx.Request) -> httpx.Response:
        self.requests.append(request)
        name = self.years.get(self.asked()[-1], EMPTY)
        return httpx.Response(404) if name is None else recorded(name)

    def asked(self) -> list[int]:
        return [
            int(request.url.path.removesuffix(".xml").rsplit("-", 1)[1])
            for request in self.requests
        ]


def provider(api: Api, now: datetime = NOW) -> UsTreasuryProvider:
    return UsTreasuryProvider(make_client(api), clock=lambda: now)


def day(text: str) -> datetime:
    return datetime.fromisoformat(text).replace(tzinfo=UTC)


async def test_latest_par_yields_are_daily_reference_yields() -> None:
    api = Api({2026: "yield_curve_202611.xml"})

    quotes = await provider(api).fetch_quotes(["BC_10YEAR", "BC_1MONTH"])

    ten_year = [(q.observed_at, q.value) for q in quotes if q.provider_symbol == "BC_10YEAR"]
    # The last five business days published.
    assert ten_year == [
        (day("2026-11-09"), Decimal("4.88")),
        (day("2026-11-10"), Decimal("4.98")),
        (day("2026-11-12"), Decimal("5.10")),
        (day("2026-11-13"), Decimal("5.15")),
        (day("2026-11-16"), Decimal("5.12")),
    ]
    for quote in quotes:
        assert quote.observation_type is ObservationType.YIELD
        assert (quote.unit, quote.currency) == ("percent", None)
        assert (quote.freshness, quote.quote_kind) == (Freshness.END_OF_DAY, QuoteKind.REFERENCE)
    assert [q.value for q in quotes if q.provider_symbol == "BC_1MONTH"][-1] == Decimal("4.10")


async def test_current_values_read_this_years_file() -> None:
    api = Api({2026: "yield_curve_202611.xml"})

    await provider(api).fetch_quotes(["BC_10YEAR"])

    (request,) = api.requests
    assert request.url.path.endswith("/daily-treasury-rate-archives/par-yield-curve-rates-2026.xml")
    assert not request.url.query


async def test_early_in_the_year_the_year_before_fills_in() -> None:
    api = Api({2027: "yield_curve_202612.xml", 2026: "yield_curve_202611.xml"})

    quotes = await provider(api, datetime(2027, 1, 4, tzinfo=UTC)).fetch_quotes(["BC_10YEAR"])

    assert api.asked() == [2027, 2026]
    assert len(quotes) == 5
    assert quotes[-1].observed_at == day("2026-12-02")


async def test_in_january_a_missing_new_year_file_is_not_a_failure() -> None:
    api = Api({2027: None, 2026: "yield_curve_202611.xml"})

    quotes = await provider(api, datetime(2027, 1, 1, tzinfo=UTC)).fetch_quotes(["BC_10YEAR"])

    assert len(quotes) == 5


@pytest.mark.parametrize(
    ("now", "years"),
    [
        (NOW, {2026: None}),
        (datetime(2027, 1, 4, tzinfo=UTC), {2027: None, 2026: None}),
    ],
)
async def test_a_missing_file_is_otherwise_an_error(
    now: datetime, years: dict[int, str | None]
) -> None:
    with pytest.raises(ProviderResponseError, match="404"):
        await provider(Api(years), now).fetch_quotes(["BC_10YEAR"])


async def test_a_maturity_not_yet_quoted_is_left_out() -> None:
    # The 4-month bill was first quoted in 2022.
    api = Api({2021: "yield_curve_202110.xml"})

    quotes = await provider(api, datetime(2021, 10, 31, tzinfo=UTC)).fetch_quotes(
        ["BC_4MONTH", "BC_10YEAR"]
    )

    assert {q.provider_symbol for q in quotes} == {"BC_10YEAR"}


async def test_history_reads_whole_years_and_keeps_the_range() -> None:
    api = Api({2026: "yield_curve_202611.xml"})

    quotes = await provider(api).fetch_quote_history(
        "BC_10YEAR", day("2026-11-05"), day("2026-11-10")
    )

    assert [q.observed_at for q in quotes] == [
        day("2026-11-05"),
        day("2026-11-06"),
        day("2026-11-09"),
    ]
    assert api.asked() == [2026]


async def test_history_across_years_asks_for_each() -> None:
    api = Api()

    await provider(api).fetch_quote_history("BC_10YEAR", day("2024-12-30"), day("2026-01-01"))

    assert api.asked() == [2024, 2025]


async def test_an_empty_feed_is_an_empty_result() -> None:
    assert await provider(Api()).fetch_quotes(["BC_10YEAR"]) == []


@pytest.mark.parametrize(
    "body",
    [
        "not xml",
        "<html><body>maintenance</body></html>",
        '<feed xmlns="http://www.w3.org/2005/Atom"><entry><content/></entry></feed>',
    ],
)
async def test_unexpected_documents_are_response_errors(body: str) -> None:
    client = make_client(lambda request: httpx.Response(200, text=body))

    with pytest.raises(ProviderResponseError):
        await UsTreasuryProvider(client, clock=lambda: NOW).fetch_quotes(["BC_10YEAR"])


async def test_symbols_must_be_feed_fields() -> None:
    with pytest.raises(ProviderConfigurationError, match="BC_10YEAR"):
        await provider(Api()).fetch_quotes(["DGS10"])


async def test_a_file_from_the_new_website_is_read() -> None:
    api = Api({2026: "yield_curve_202612.xml"})

    quotes = await provider(api, datetime(2026, 12, 3, tzinfo=UTC)).fetch_quote_history(
        "BC_10YEAR", day("2026-12-01"), day("2026-12-02")
    )

    assert [q.observed_at for q in quotes] == [day("2026-12-01")]


def test_adapter_is_registered_and_plans_two_requests() -> None:
    assert ADAPTERS["us_treasury"] is UsTreasuryProvider
    assert UsTreasuryProvider.capabilities == {Capability.QUOTES, Capability.QUOTE_HISTORY}
    assert UsTreasuryProvider.planned_credits(JobKind.QUOTES, ["BC_1MONTH", "BC_10YEAR"]) == 2


def test_shipped_seed_configures_the_us_treasury(settings: Settings) -> None:
    seed = load_seed_file(settings.seed_file)
    (treasury,) = [p for p in seed.providers if p.name == "us_treasury"]
    assert treasury.configuration.auth.type == "none"

    tracked = [i for i in seed.instruments if "us_treasury" in i.providers]
    assert len(tracked) == 11
    for instrument in tracked:
        assert instrument.asset_type is AssetType.GOVERNMENT_BOND_YIELD
        assert instrument.metadata is not None
        assert instrument.metadata["country"] == "US"
        assert instrument.metadata["curve"] == "US Treasury"
        assert instrument.symbol == f"US{instrument.metadata['maturity']}"
