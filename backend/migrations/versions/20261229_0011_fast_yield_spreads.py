"""Evaluate each leg of a yield spread on its own (PRD FR-014).

Revision ID: 0011
Revises: 0010
Create Date: 2026-12-29

v_yield_spread joined v_daily_close with itself, and the planner compared
every series with every other before it applied the spread's two legs: with a
year of history the newest spreads took minutes. Reading each leg in its own
LATERAL subquery (OFFSET 0 keeps the planner from merging them back into one
join) limits the work to the two series of a spread. The columns and rows are
unchanged.
"""

from collections.abc import Sequence

from alembic import op

revision: str = "0011"
down_revision: str | Sequence[str] | None = "0010"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None

COLUMNS = """
        SELECT s.name, s.title, a.day,
               a.symbol AS long_symbol, a.provider AS long_provider, a.close AS long_value,
               b.symbol AS short_symbol, b.provider AS short_provider, b.close AS short_value,
               a.close - b.close AS spread,
               (a.close - b.close) * 100 AS spread_bp
          FROM yield_spread s
"""

FAST = f"""
        CREATE OR REPLACE VIEW v_yield_spread AS
        {COLUMNS}
         CROSS JOIN LATERAL (
               SELECT d.day, d.symbol, d.provider, d.close
                 FROM v_daily_close d
                WHERE d.instrument_id = s.long_instrument_id
                  AND d.provider_id = s.long_provider_id
                  AND d.observation_type = primary_observation_type(d.asset_type)
               OFFSET 0) a
          JOIN LATERAL (
               SELECT d.day, d.symbol, d.provider, d.close
                 FROM v_daily_close d
                WHERE d.instrument_id = s.short_instrument_id
                  AND d.provider_id = s.short_provider_id
                  AND d.observation_type = primary_observation_type(d.asset_type)
               OFFSET 0) b ON b.day = a.day
         WHERE s.enabled
"""

# As created by revision 0009.
ORIGINAL = f"""
        CREATE OR REPLACE VIEW v_yield_spread AS
        {COLUMNS}
          JOIN v_daily_close a
            ON a.instrument_id = s.long_instrument_id AND a.provider_id = s.long_provider_id
           AND a.observation_type = primary_observation_type(a.asset_type)
          JOIN v_daily_close b
            ON b.instrument_id = s.short_instrument_id AND b.provider_id = s.short_provider_id
           AND b.observation_type = primary_observation_type(b.asset_type)
           AND b.day = a.day
         WHERE s.enabled
"""


def upgrade() -> None:
    op.execute(FAST)


def downgrade() -> None:
    op.execute(ORIGINAL)
