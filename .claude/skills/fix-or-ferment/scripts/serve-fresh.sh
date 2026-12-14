#!/usr/bin/env bash
# Serves app/ for manual and scripted verification.
#
#   start [port]   start on an unused port (random if omitted); last line is "PORT=<n>"
#   stop <port>    stop the server listening on that port
#
# A FRESH PORT EVERY TIME. Lesson scripts are injected with createElement('script') and are
# served from browser cache even on a hard reload; a different port is a different cache key,
# which removes the variable instead of arguing about it. tools/serve.mjs sends
# Cache-Control: no-store and emits no Last-Modified/ETag.
set -uo pipefail
# NN_ROOT lets this be aimed at a throwaway copy (mutation-proof.mjs); a /tmp copy has no .git.
cd "${NN_ROOT:-$(git rev-parse --show-toplevel)}" || exit 1

taken() { lsof -nP -iTCP:"$1" -sTCP:LISTEN -t >/dev/null 2>&1; }

case "${1:-start}" in
  stop)
    port="${2:?usage: serve-fresh.sh stop <port>}"
    pid=$(lsof -nP -iTCP:"$port" -sTCP:LISTEN -t 2>/dev/null)
    [ -n "$pid" ] && kill $pid && echo "stopped server on $port" || echo "nothing listening on $port"
    ;;
  start)
    port="${2:-0}"
    if [ "$port" = "0" ]; then
      port=$(( 8100 + RANDOM % 800 ))
      while taken "$port"; do port=$(( 8100 + RANDOM % 800 )); done
    fi
    log="${TMPDIR:-/tmp}/nn-serve-$port.log"
    nohup npm run serve -- "$port" > "$log" 2>&1 &
    # Readiness MUST carry a delay. A bare retry loop spins through every attempt before the
    # server binds, then reports every page as unreachable.
    if ! curl -s --retry 20 --retry-delay 1 --retry-connrefused -o /dev/null "http://127.0.0.1:$port/"; then
      echo "RED: server did not come up on $port; log follows" >&2; cat "$log" >&2; exit 1
    fi
    echo "serving http://127.0.0.1:$port/  (Cache-Control: no-store)  log: $log"
    echo "PORT=$port"
    ;;
  *) echo "usage: serve-fresh.sh [start [port]] | stop <port>" >&2; exit 2 ;;
esac
