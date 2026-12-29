#!/usr/bin/env python3
"""Write the REST API's OpenAPI schema to frontend/openapi.json.

The web frontend's TypeScript types are generated from this file, so a change
to the API shows up as a type error there. After changing an endpoint or a
response model, run (with the backend's environment):

    python scripts/export_openapi.py            # write the file
    python scripts/export_openapi.py --check    # fail if it is out of date
    cd frontend && npm run api:types            # regenerate the types

Needs no database and no .env.
"""

import argparse
import json
import sys
from pathlib import Path

REPOSITORY = Path(__file__).resolve().parents[1]
OUTPUT = REPOSITORY / "frontend" / "openapi.json"
sys.path.insert(0, str(REPOSITORY / "backend"))


def render() -> str:
    from app.config.settings import Settings
    from app.main import create_app

    settings = Settings(
        _env_file=None, postgres_db="none", postgres_user="none", postgres_password="none"
    )
    return json.dumps(create_app(settings).openapi(), indent=2, ensure_ascii=False) + "\n"


def main() -> int:
    parser = argparse.ArgumentParser(description="Export the OpenAPI schema for the frontend")
    parser.add_argument("--check", action="store_true", help="only compare with the file")
    parser.add_argument("--stdout", action="store_true", help="print instead of writing")
    args = parser.parse_args()
    text = render()
    if args.stdout:
        sys.stdout.write(text)
    elif args.check:
        if not OUTPUT.is_file() or OUTPUT.read_text() != text:
            print(f"{OUTPUT.relative_to(REPOSITORY)} is out of date; run this without --check.")
            return 1
    else:
        OUTPUT.write_text(text)
    return 0


if __name__ == "__main__":
    sys.exit(main())
