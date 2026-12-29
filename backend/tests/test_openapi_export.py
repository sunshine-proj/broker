"""The web frontend's copy of the API schema matches the API (PRD FR-018)."""

import subprocess
import sys
from pathlib import Path

REPOSITORY = Path(__file__).resolve().parents[2]


def test_the_frontends_api_schema_is_up_to_date() -> None:
    result = subprocess.run(
        [sys.executable, REPOSITORY / "scripts" / "export_openapi.py", "--check"],
        capture_output=True,
        text=True,
    )

    assert result.returncode == 0, result.stdout + result.stderr
