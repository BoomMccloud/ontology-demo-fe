#!/usr/bin/env bash
# Runs the Kai demo's tests. Unit tests need nothing; integration and e2e tests run against the real backend over a
# fresh test database, reset and seeded before each layer. See tests/README.md.
#   tests/stack/run.sh unit|integration|e2e|all [arguments for the layer's runner]
set -euo pipefail
cd "$(dirname "$0")/../.."
LAYER="${1:-all}"; [ $# -gt 0 ] && shift

export ONTALPHA_BE_DIR="${ONTALPHA_BE_DIR:-$(cd .. && pwd)/stock_ontology}"
export API_PORT="${API_PORT:-18700}" FE_PORT="${FE_PORT:-18701}"
export API_URL="http://127.0.0.1:$API_PORT" FE_ORIGIN="http://127.0.0.1:$FE_PORT"
export FE_URL="$FE_ORIGIN/kai-demo/"
LOGS="test-results/stack"; mkdir -p "$LOGS"

backend() { uv run --quiet --project "$ONTALPHA_BE_DIR" python tests/stack/backend.py "$@"; }
listening() { lsof -nP -t -iTCP:"$1" -sTCP:LISTEN 2>/dev/null || true; }

API_PID=""; FE_PID=""
stop_api() {
  [ -z "$API_PID" ] && return 0
  kill "$API_PID" 2>/dev/null || true; wait "$API_PID" 2>/dev/null || true
  local left; left="$(listening "$API_PORT")"; [ -n "$left" ] && kill $left 2>/dev/null || true  # the server uv started
  for _ in $(seq 1 40); do [ -z "$(listening "$API_PORT")" ] && break; sleep 0.25; done  # let it finish shutting down
  API_PID=""
}
stop_fe() { [ -n "$FE_PID" ] && { kill "$FE_PID" 2>/dev/null || true; wait "$FE_PID" 2>/dev/null || true; }; FE_PID=""; }
trap 'stop_fe; stop_api' EXIT

wait_for() {
  for _ in $(seq 1 80); do curl -sf -o /dev/null "$1" && return 0; sleep 0.5; done
  echo "Timed out waiting for $1; see $LOGS/" >&2; return 1
}
free_port() {
  if [ -n "$(listening "$1")" ]; then echo "Port $1 is in use; set API_PORT / FE_PORT to free ones." >&2; exit 1; fi
}
need_stack() {
  [ -d "$ONTALPHA_BE_DIR" ] || { echo "Backend not found at $ONTALPHA_BE_DIR; set ONTALPHA_BE_DIR." >&2; exit 1; }
  [ -n "${ONTOLOGY_TEST_DATABASE_URL:-}" ] || { echo "Set ONTOLOGY_TEST_DATABASE_URL (a local Postgres 17 + pgvector admin login)." >&2; exit 1; }
}

# A fresh backend: drop and recreate the test database, start the API over it, store the baseline seed.
fresh_backend() {
  stop_api; free_port "$API_PORT"
  backend reset >"$LOGS/reset.log" 2>&1 || { cat "$LOGS/reset.log" >&2; exit 1; }
  backend serve >"$LOGS/api.log" 2>&1 & API_PID=$!
  wait_for "$API_URL/v1/review-queue"
  backend seed >"$LOGS/seed.json" 2>"$LOGS/seed.log" || { cat "$LOGS/seed.log" >&2; exit 1; }
}

unit() { TZ=Asia/Taipei node --test "$@" kai-demo/tests/unit/*.test.mjs; }
integration() { need_stack; fresh_backend; TZ=Asia/Taipei node --test --test-concurrency=1 "$@" kai-demo/tests/integration/*.test.mjs; }
e2e() {
  need_stack; fresh_backend
  if [ -z "$FE_PID" ]; then free_port "$FE_PORT"; node tests/stack/serve.mjs >"$LOGS/fe.log" 2>&1 & FE_PID=$!; fi
  wait_for "$FE_URL"
  npx playwright test "$@"
}

case "$LAYER" in
  unit) unit "$@" ;;
  integration) integration "$@" ;;
  e2e) e2e "$@" ;;
  all) unit; integration; e2e "$@" ;;
  *) echo "usage: tests/stack/run.sh unit|integration|e2e|all [runner arguments]" >&2; exit 2 ;;
esac
