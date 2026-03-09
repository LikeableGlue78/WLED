
@echo off
:: ─────────────────────────────────────────────────────────────
::  WLED Dev Launcher  —  double-click to start developing
::
::  Starts the WLED simulator + file watcher and opens the
::  app in your default browser.
::
::  Configuration (edit below or set environment variables):
::    PORT         Server port           (default: 8080)
::    LED_COUNT    Simulated LED count   (default: 60)
::    AUDIO        Audio simulation      (set to 1 to enable)
::    LIVEVIEW     Liveview frames       (set to 1 to enable)
:: ─────────────────────────────────────────────────────────────
title WLED Development Server

:: Change to project root (the folder this script lives in)
cd /d "%~dp0"

:: ── Optional: uncomment to customise ──
:: set PORT=8080
:: set LED_COUNT=144
:: set AUDIO=1
:: set LIVEVIEW=1

:: Open browser automatically
set OPEN_BROWSER=1

:: Start combined dev environment (server + file watcher)
call node tools/dev-start.js
pause
