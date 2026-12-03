"""The external API check (`python -m app.cli check-providers`); no network."""

from collections.abc import Sequence
from datetime import UTC, datetime
from typing import Any

import httpx
import pytest

from app.config.settings import Settings
from app.providers.base import Capability, Provider
from app.providers.factory import ADAPTERS, ProviderFactory
from app.schemas.seed import SeedFile
from app.services.provider_check import CheckResult, CheckStatus, check_providers
from app.services.seed import load_seed_file

pytestmark = pytest.mark.anyio

NOW = datetime(2026, 12, 3, 12, 0, tzinfo=UTC)


class ExampleProvider(Provider):
    name = "example"
    capabilities = frozenset({Capability.QUOTES, Capability.INDICATORS, Capability.SYMBOL_SEARCH})

    async def fetch_quotes(self, symbols: Sequence[str], observation_types: Any = None) -> Any:
        return await self._client.get_json("/quotes", {"symbol": ",".join(symbols)})

    async def fetch_indicator(self, series_code: str, start: datetime, end: datetime) -> Any:
        return await self._client.get_json("/series", {"code": series_code})


def seed(**provider: Any) -> SeedFile:
    return SeedFile.model_validate(
        {
            "providers": [{"name": "example", "base_url": "https://api.example.test"} | provider],
            "instruments": [
                {
                    "symbol": "OLD",
                    "name": "Not tracked",
                    "asset_type": "stock",
                    "enabled": False,
                    "providers": {"example": "OLD"},
                },
                {
                    "symbol": "AAA",
                    "name": "First",
                    "asset_type": "stock",
                    "providers": {"example": "AAA.X"},
                },
            ],
            "indicators": [
                {
                    "code": "CPI",
                    "name": "Prices",
                    "unit": "percent",
                    "frequency": "monthly",
                    "provider": "example",
                    "provider_series_code": "CPI.M",
                }
            ],
        }
    )


async def run(
    settings: Settings, handler: Any, seed_file: SeedFile, **options: Any
) -> list[CheckResult]:
    factory = ProviderFactory(
        settings,
        http=httpx.AsyncClient(transport=httpx.MockTransport(handler)),
        adapters={"example": ExampleProvider},
    )
    try:
        return await check_providers(
            seed_file, factory, adapters={"example": ExampleProvider}, now=NOW, **options
        )
    finally:
        await factory.aclose()


async def test_each_import_is_tried_once_with_the_first_enabled_symbol(
    settings: Settings,
) -> None:
    requests: list[str] = []

    def handler(request: httpx.Request) -> httpx.Response:
        requests.append(f"{request.url.path}?{request.url.query.decode()}")
        return httpx.Response(200, json=[1, 2])

    results = await run(settings, handler, seed())

    # Symbol search imports nothing, so it is not checked.
    assert [(r.capability, r.symbol, r.status, r.detail) for r in results] == [
        (Capability.QUOTES, "AAA.X", CheckStatus.OK, "2 values"),
        (Capability.INDICATORS, "CPI.M", CheckStatus.OK, "2 values"),
    ]
    assert requests == ["/quotes?symbol=AAA.X", "/series?code=CPI.M"]


async def test_an_answer_without_values_is_a_problem(settings: Settings) -> None:
    results = await run(settings, lambda _: httpx.Response(200, json=[]), seed())

    assert {r.status for r in results} == {CheckStatus.EMPTY}
    assert all(r.is_problem for r in results)


@pytest.mark.parametrize(
    ("response", "error"),
    [
        (httpx.Response(500), "ProviderUnavailableError"),
        (httpx.Response(429), "ProviderRateLimitedError"),
        (httpx.Response(401), "ProviderAuthError"),
        (httpx.Response(200, text="<html>"), "ProviderResponseError"),
        (None, "request timed out"),
    ],
)
async def test_a_failure_is_reported_without_retries(
    settings: Settings, response: httpx.Response | None, error: str
) -> None:
    paths: list[str] = []

    def handler(request: httpx.Request) -> httpx.Response:
        paths.append(request.url.path)
        if request.url.path == "/series":
            return httpx.Response(200, json=[1])
        if response is None:
            raise httpx.ReadTimeout("slow", request=request)
        return response

    quotes, indicators = await run(settings, handler, seed())

    assert quotes.status is CheckStatus.FAILED
    assert error in quotes.detail
    assert paths.count("/quotes") == 1
    # One failure does not stop the remaining checks. After HTTP 429 without
    # Retry-After the provider is not paused here, so the next check runs too.
    assert indicators.status is CheckStatus.OK


async def test_a_provider_without_its_key_is_skipped_and_nothing_is_sent(
    settings: Settings, monkeypatch: pytest.MonkeyPatch
) -> None:
    monkeypatch.delenv("UNSET_EXAMPLE_API_KEY", raising=False)
    seed_file = seed(
        configuration={"auth": {"type": "query", "name": "key", "env": "UNSET_EXAMPLE_API_KEY"}}
    )

    def handler(request: httpx.Request) -> httpx.Response:
        raise AssertionError("no request expected")

    (result,) = await run(settings, handler, seed_file)

    assert result.status is CheckStatus.SKIPPED
    assert "UNSET_EXAMPLE_API_KEY" in result.detail
    assert not result.is_problem


async def test_disabled_and_unselected_providers_send_nothing(settings: Settings) -> None:
    def handler(request: httpx.Request) -> httpx.Response:
        raise AssertionError("no request expected")

    (disabled,) = await run(settings, handler, seed(enabled=False))
    assert disabled.status is CheckStatus.SKIPPED
    assert await run(settings, handler, seed(), only=["another"]) == []


def test_every_provider_of_the_seed_file_has_an_adapter_with_an_import(
    settings: Settings,
) -> None:
    for provider in load_seed_file(settings.seed_file).providers:
        assert ADAPTERS[provider.name].capabilities - {Capability.SYMBOL_SEARCH}, provider.name
