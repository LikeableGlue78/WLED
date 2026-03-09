@echo off
title WLED Development Server
cd /d "%~dp0"
call npm run dev:serve
pause
