#!/usr/bin/env bash
# V5 — starts a fresh server, runs the sweep, stops the server it started.
set -uo pipefail
DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
OUT=$("$DIR/serve-fresh.sh" start) || { echo "$OUT" >&2; exit 1; }
echo "$OUT" | sed '$d'
PORT=$(echo "$OUT" | tail -1 | cut -d= -f2)
NN_PORT="$PORT" node "$DIR/page-sweep.mjs"; rc=$?
"$DIR/serve-fresh.sh" stop "$PORT" >/dev/null 2>&1
exit $rc
