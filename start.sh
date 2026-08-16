#!/usr/bin/env bash
#
# Start both halves of Office Layout AI.
#
#   ./start.sh
#
# The frontend proxies /api to the backend on port 8000. Running only the
# frontend makes every button fail with an opaque 500, so this starts both and
# shuts both down together.

set -euo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
BACKEND_PORT="${BACKEND_PORT:-8000}"
FRONTEND_PORT="${FRONTEND_PORT:-5173}"

cleanup() {
  echo ""
  echo "Shutting down..."
  [[ -n "${BACKEND_PID:-}" ]] && kill "$BACKEND_PID" 2>/dev/null || true
  [[ -n "${FRONTEND_PID:-}" ]] && kill "$FRONTEND_PID" 2>/dev/null || true
  wait 2>/dev/null || true
}
trap cleanup EXIT INT TERM

# --- backend ---------------------------------------------------------------
cd "$ROOT/backend"

if [[ ! -d venv ]]; then
  echo "Creating Python virtualenv..."
  python3 -m venv venv
  ./venv/bin/pip install --quiet --upgrade pip
  ./venv/bin/pip install --quiet -r requirements.txt
fi

# Verify deps are actually present; a venv can exist but be incomplete.
if ! ./venv/bin/python -c "import fastapi, ezdxf, multipart" 2>/dev/null; then
  echo "Installing backend dependencies..."
  ./venv/bin/pip install --quiet -r requirements.txt
fi

echo "Starting backend on http://localhost:$BACKEND_PORT"
./venv/bin/python -m uvicorn app.main:app --port "$BACKEND_PORT" &
BACKEND_PID=$!

# Wait for it to answer before starting the frontend.
for _ in $(seq 1 40); do
  if curl -sf "http://localhost:$BACKEND_PORT/health" >/dev/null 2>&1; then
    echo "Backend ready."
    break
  fi
  if ! kill -0 "$BACKEND_PID" 2>/dev/null; then
    echo "Backend failed to start. See the output above."
    exit 1
  fi
  sleep 0.5
done

# --- frontend --------------------------------------------------------------
cd "$ROOT/frontend"

if [[ ! -d node_modules ]]; then
  echo "Installing frontend dependencies..."
  npm install
fi

echo "Starting frontend on http://localhost:$FRONTEND_PORT"
npm run dev -- --port "$FRONTEND_PORT" &
FRONTEND_PID=$!

echo ""
echo "─────────────────────────────────────────────"
echo "  App:      http://localhost:$FRONTEND_PORT"
echo "  API docs: http://localhost:$BACKEND_PORT/docs"
echo "  Ctrl-C to stop both."
echo "─────────────────────────────────────────────"
echo ""

wait
