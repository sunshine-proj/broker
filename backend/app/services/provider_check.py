"""Checks that every external API the platform imports from still delivers data.

For each enabled provider of the seed file, every kind of import its adapter
offers is tried once, with one sample symbol, through the same adapter code that
collection uses. Nothing is stored and the database is not used.

The requests are real and count against the provider's quota. This process has
its own rate limiter, which does not know what a running backend has used.
"""

from collections.abc import Awaitable, Callable, Sequence
from dataclasses import dataclass
from datetime import datetime, timedelta
from enum import StrEnum

from app.models import Provider as ProviderRow
from app.models.enums import CandleInterval
from app.providers.base import Capability, Provider
from app.providers.errors import ProviderConfigurationError, ProviderError
from app.providers.factory import ProviderFactory
from app.schemas.seed import SeedFile, SeedProvider

# How far back each check asks. Long enough to span weekends and holidays, and,
# for indicators, to contain a value of an annual series published late.
_CANDLE_WINDOW = timedelta(days=14)
_HISTORY_WINDOW = timedelta(days=14)
_INDICATOR_WINDOW = timedelta(days=3 * 365)

# The capabilities that import data; symbol search does not.
_IMPORTS = (
    Capability.QUOTES,
    Capability.CANDLES,
    Capability.QUOTE_HISTORY,
    Capability.INDICATORS,
)


class CheckStatus(StrEnum):
    OK = "ok"
    # The request succeeded but delivered no values.
    EMPTY = "empty"
    FAILED = "failed"
    # Not tried: nothing was sent to the provider.
    SKIPPED = "skipped"


@dataclass(frozen=True)
class CheckResult:
    provider: str
    # None when the whole provider was skipped.
    capability: Capability | None
    symbol: str | None
    status: CheckStatus
    detail: str

    @property
    def is_problem(self) -> bool:
        return self.status in (CheckStatus.EMPTY, CheckStatus.FAILED)


async def check_providers(
    seed: SeedFile,
    factory: ProviderFactory,
    *,
    adapters: dict[str, type[Provider]],
    now: datetime,
    only: Sequence[str] = (),
) -> list[CheckResult]:
    """Try every import of every provider in `seed`, or of those named in `only`."""
    results: list[CheckResult] = []
    for provider in seed.providers:
        if only and provider.name not in only:
            continue
        results += await _check_provider(seed, provider, factory, adapters, now)
    return results


async def _check_provider(
    seed: SeedFile,
    provider: SeedProvider,
    factory: ProviderFactory,
    adapters: dict[str, type[Provider]],
    now: datetime,
) -> list[CheckResult]:
    def whole(status: CheckStatus, detail: str) -> list[CheckResult]:
        return [CheckResult(provider.name, None, None, status, detail)]

    if not provider.enabled:
        return whole(CheckStatus.SKIPPED, "provider is disabled")
    adapter_class = adapters.get(provider.name)
    if adapter_class is None:
        return whole(CheckStatus.FAILED, "no adapter is implemented")

    # No retries: a check reports what one request gets, and spends no more quota.
    configuration = provider.configuration.model_copy(update={"max_retries": 0})
    row = ProviderRow(
        name=provider.name,
        base_url=provider.base_url,
        enabled=True,
        configuration=configuration.model_dump(mode="json"),
    )
    try:
        adapter = factory.build(row)
    except ProviderConfigurationError as exc:
        # Typically an API key that is not set.
        return whole(CheckStatus.SKIPPED, exc.message)

    instrument = next(
        (
            item.providers[provider.name]
            for item in seed.instruments
            if item.enabled and provider.name in item.providers
        ),
        None,
    )
    series = next(
        (
            item.provider_series_code
            for item in seed.indicators
            if item.enabled and item.provider == provider.name
        ),
        None,
    )

    results = []
    for capability in _IMPORTS:
        if capability not in adapter_class.capabilities:
            continue
        symbol = series if capability is Capability.INDICATORS else instrument
        if symbol is None:
            results.append(
                CheckResult(
                    provider.name,
                    capability,
                    None,
                    CheckStatus.SKIPPED,
                    "the seed file has nothing to ask for",
                )
            )
            continue
        results.append(
            await _check(provider.name, capability, symbol, _request(adapter, capability, now))
        )
    return results


def _request(
    adapter: Provider, capability: Capability, now: datetime
) -> Callable[[str], Awaitable[Sequence[object]]]:
    if capability is Capability.QUOTES:
        return lambda symbol: adapter.fetch_quotes([symbol])
    if capability is Capability.CANDLES:
        return lambda symbol: adapter.fetch_candles(
            symbol, CandleInterval.DAY_1, now - _CANDLE_WINDOW, now
        )
    if capability is Capability.QUOTE_HISTORY:
        return lambda symbol: adapter.fetch_quote_history(symbol, now - _HISTORY_WINDOW, now)
    return lambda symbol: adapter.fetch_indicator(symbol, now - _INDICATOR_WINDOW, now)


async def _check(
    provider: str,
    capability: Capability,
    symbol: str,
    request: Callable[[str], Awaitable[Sequence[object]]],
) -> CheckResult:
    try:
        values = await request(symbol)
    except ProviderError as exc:
        # The message never contains a credential or a full URL.
        return CheckResult(
            provider,
            capability,
            symbol,
            CheckStatus.FAILED,
            f"{type(exc).__name__}: {exc.message}",
        )
    status = CheckStatus.OK if values else CheckStatus.EMPTY
    return CheckResult(provider, capability, symbol, status, f"{len(values)} values")
