#!/usr/bin/env bash
# Cleanly stops the background CNC Slice server on macOS
set -euo pipefail

APP_DIR="$(cd "$(dirname "$0")" && pwd)"
PID_FILE="$APP_DIR/.cnc-slice.pid"
STOPPED=0

notify() {
  osascript -e "display notification \"$1\" with title \"CNC Slice\"" >/dev/null 2>&1 || true
}

if [ -f "$PID_FILE" ]; then
  SAVED_PID="$(cut -d: -f1 "$PID_FILE" 2>/dev/null || true)"
  SAVED_PORT="$(cut -d: -f2 "$PID_FILE" 2>/dev/null || echo 5173)"

  if [ -n "$SAVED_PID" ] && kill -0 "$SAVED_PID" 2>/dev/null; then
    # Kill child vite process(es) + wrapper cleanly
    pkill -TERM -P "$SAVED_PID" 2>/dev/null || true
    kill -TERM "$SAVED_PID" 2>/dev/null || true
    STOPPED=1
  fi

  # Also ensure nothing remains listening on the saved port
  if [ -n "$SAVED_PORT" ]; then
    PORT_PIDS="$(lsof -tiTCP:"$SAVED_PORT" -sTCP:LISTEN 2>/dev/null || true)"
    if [ -n "$PORT_PIDS" ]; then
      echo "$PORT_PIDS" | xargs kill -TERM 2>/dev/null || true
      STOPPED=1
    fi
  fi

  rm -f "$PID_FILE"
else
  # Fallback: if started manually on 5173 and serving CNC Slice, stop it cleanly
  if curl -sf --max-time 1 "http://localhost:5173" 2>/dev/null | grep -qi "CNC Slice"; then
    PORT_PIDS="$(lsof -tiTCP:5173 -sTCP:LISTEN 2>/dev/null || true)"
    if [ -n "$PORT_PIDS" ]; then
      echo "$PORT_PIDS" | xargs kill -TERM 2>/dev/null || true
      STOPPED=1
    fi
  fi
fi

if [ "$STOPPED" -eq 1 ]; then
  notify "CNC Slice server stopped."
  echo "CNC Slice server stopped."
else
  notify "CNC Slice was not running."
  echo "CNC Slice was not running."
fi
