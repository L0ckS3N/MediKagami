@echo off
chcp 65001 >nul
setlocal EnableExtensions
cd /d "%~dp0"

where node >nul 2>nul
if errorlevel 1 (
  echo [ERROR] Node.js not found. Please install Node.js 22.5+ or 24 first.
  echo Download: https://nodejs.org/
  pause
  exit /b 1
)

node scripts\setup.mjs %*
set EXIT_CODE=%errorlevel%

if "%~1"=="" (
  echo.
  pause
)
exit /b %EXIT_CODE%
