#!/usr/bin/env bash
# Double-click launcher for CNC Slice on macOS
set -euo pipefail

APP_DIR="$(cd "$(dirname "$0")" && pwd)"
cd "$APP_DIR"

# Ensure Homebrew / nvm / fnm / Volta Node paths are loaded in Finder/GUI launches
export PATH="/opt/homebrew/bin:/usr/local/bin:$HOME/.volta/bin:$HOME/.fnm/current/bin:$PATH"
if [ -d "$HOME/.nvm/versions/node" ]; then
  LATEST_NVM="$(ls -1d "$HOME/.nvm/versions/node/"* 2>/dev/null | sort -V | tail -n 1 || true)"
  if [ -n "$LATEST_NVM" ]; then
    export PATH="$LATEST_NVM/bin:$PATH"
  fi
fi

PID_FILE="$APP_DIR/.cnc-slice.pid"
LOG_FILE="$APP_DIR/.cnc-slice.log"
PORT=5173
NO_OPEN=0
if [ "${1:-}" = "--no-open" ]; then
  NO_OPEN=1
fi

open_browser() {
  if [ "$NO_OPEN" -eq 0 ]; then
    open "$1"
  fi
}

notify() {
  osascript -e "display notification \"$1\" with title \"CNC Slice\"" >/dev/null 2>&1 || true
}

alert_error() {
  osascript -e "display alert \"CNC Slice Could Not Start\" message \"$1\" as critical" >/dev/null 2>&1 || true
  echo "ERROR: $1" >&2
}

is_cnc_slice_on_port() {
  local p="$1"
  curl -sf --max-time 1 "http://localhost:${p}" 2>/dev/null | grep -qi "CNC Slice"
}

port_in_use() {
  local p="$1"
  lsof -nP -iTCP:"$p" -sTCP:LISTEN >/dev/null 2>&1
}

# 1. If CNC Slice is already running on its saved port or 5173, just open the browser!
if [ -f "$PID_FILE" ]; then
  SAVED_PORT="$(cut -d: -f2 "$PID_FILE" 2>/dev/null || echo 5173)"
  if is_cnc_slice_on_port "${SAVED_PORT:-5173}"; then
    open_browser "http://localhost:${SAVED_PORT:-5173}"
    exit 0
  fi
fi

if is_cnc_slice_on_port 5173; then
  open_browser "http://localhost:5173"
  exit 0
fi

# 2. Check Node / npm
if ! command -v npm >/dev/null 2>&1; then
  alert_error "Node.js / npm was not found. Install Node.js (e.g. brew install node) and try again."
  exit 1
fi

# 3. Pick a free port starting at 5173
while port_in_use "$PORT"; do
  PORT=$((PORT + 1))
  if [ "$PORT" -gt 5190 ]; then
    alert_error "Could not find a free local port between 5173 and 5190."
    exit 1
  fi
done

# 4. Install dependencies automatically on first run
if [ ! -d "$APP_DIR/node_modules" ]; then
  notify "Installing dependencies (first-time setup)..."
  npm install >> "$LOG_FILE" 2>&1
fi

# 5. Start Vite cleanly in the background
: > "$LOG_FILE"
nohup npm run dev -- --port "$PORT" --strictPort --host localhost >> "$LOG_FILE" 2>&1 < /dev/null &
SERVER_PID=$!
echo "${SERVER_PID}:${PORT}" > "$PID_FILE"

# 6. Wait until server responds, then open browser cleanly
READY=0
for _ in $(seq 1 80); do
  if is_cnc_slice_on_port "$PORT"; then
    READY=1
    break
  fi
  if ! kill -0 "$SERVER_PID" 2>/dev/null; then
    break
  fi
  sleep 0.25
done

if [ "$READY" -eq 1 ]; then
  open_browser "http://localhost:${PORT}"
  notify "Running at http://localhost:${PORT}"
  exit 0
else
  rm -f "$PID_FILE"
  alert_error "Server failed to start. Check .cnc-slice.log inside $APP_DIR for details."
  exit 1
fi
