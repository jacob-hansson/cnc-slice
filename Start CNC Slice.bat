@echo off
title CNC Slice Launcher
cd /d "%~dp0"

where npm >nul 2>nul
if errorlevel 1 (
  echo Node.js / npm was not found. Please install Node.js LTS from https://nodejs.org
  pause
  exit /b 1
)

if not exist "node_modules" (
  echo Installing dependencies for first run...
  call npm install
)

powershell -NoProfile -Command "try { $r = Invoke-WebRequest -UseBasicParsing -TimeoutSec 1 http://127.0.0.1:5173; if ($r.Content -match 'CNC Slice') { exit 0 } else { exit 1 } } catch { exit 1 }"
if %errorlevel%==0 (
  start "" "http://localhost:5173"
  exit /b 0
)

start "CNC Slice Server" /min cmd /c "npm run dev -- --port 5173 --strictPort --host 127.0.0.1"

for /L %%i in (1,1,40) do (
  powershell -NoProfile -Command "try { $r = Invoke-WebRequest -UseBasicParsing -TimeoutSec 1 http://127.0.0.1:5173; if ($r.Content -match 'CNC Slice') { exit 0 } else { exit 1 } } catch { exit 1 }"
  if not errorlevel 1 (
    start "" "http://localhost:5173"
    exit /b 0
  )
  timeout /t 1 /nobreak >nul
)

echo CNC Slice did not respond in time. Check the minimized CNC Slice Server window.
pause
