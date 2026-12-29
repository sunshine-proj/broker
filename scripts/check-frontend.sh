#!/usr/bin/env bash
# Lint, type check, tests, generated API types and production build of the web
# frontend. Needs `npm ci` in frontend/ first. The checks run at the same time;
# the output of each is printed when all are done.
set -uo pipefail

cd "$(dirname "$0")/../frontend"

logs="$(mktemp -d)"
trap 'rm -rf "$logs"' EXIT
checks=(lint typecheck test api:check build)
pids=()
for check in "${checks[@]}"; do
    npm run --silent "$check" > "$logs/$check" 2>&1 &
    pids+=($!)
done

failures=0
for i in "${!checks[@]}"; do
    if wait "${pids[$i]}"; then
        echo "ok    ${checks[$i]}"
    else
        echo "FAIL  ${checks[$i]}"
        cat "$logs/${checks[$i]}"
        failures=$((failures + 1))
    fi
done
exit $((failures > 0))
