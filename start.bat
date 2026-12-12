@echo off
chcp 65001 >nul
setlocal EnableExtensions
cd /d "%~dp0"

set MODE=%~1
if "%MODE%"=="" (
  echo ============================================================
  echo    MediKagami Windows Launcher
  echo ============================================================
  echo   1. Local Dev Mode      ^(npm run dev^) [Default]
  echo   2. Local Prod Mode     ^(npm run build ^&^& npm run start^)
  echo   3. Docker Compose Up   ^(docker compose up -d --build^)
  echo   4. Run Setup Wizard    ^(setup.bat^)
  echo ============================================================
  set /p CHOICE=Select mode [1]: 
)
if "%MODE%"=="" (
  if "%CHOICE%"=="" set CHOICE=1
  if "%CHOICE%"=="1" set MODE=dev
  if "%CHOICE%"=="2" set MODE=prod
  if "%CHOICE%"=="3" set MODE=docker
  if "%CHOICE%"=="4" set MODE=setup
)

if /i "%MODE%"=="setup" (
  call "%~dp0setup.bat"
  exit /b %errorlevel%
)
if /i "%MODE%"=="docker" goto RUN_DOCKER
goto RUN_NODE

:RUN_DOCKER
where docker >nul 2>nul
if errorlevel 1 (
  echo [ERROR] Docker not found. Please install Docker Desktop first.
  pause
  exit /b 1
)
if not exist ".env" (
  echo [INFO] .env not found, initializing default config...
  where node >nul 2>nul
  if errorlevel 1 (
    copy /Y ".env.example" ".env" >nul
  ) else (
    node scripts\setup.mjs --defaults
  )
)
if not exist "data" mkdir data
echo Starting Docker Compose...
docker compose up -d --build
if errorlevel 1 (
  echo [ERROR] Docker Compose failed.
  pause
  exit /b 1
)
echo [OK] Container started! Visit http://localhost:3000
pause
exit /b 0

:RUN_NODE
where node >nul 2>nul
if errorlevel 1 (
  echo [ERROR] Node.js not found. Please install Node.js 22.5+ or 24.
  pause
  exit /b 1
)
if not exist "node_modules" (
  echo [INFO] Installing dependencies via npm install...
  call npm install
  if errorlevel 1 (
    echo [ERROR] npm install failed.
    pause
    exit /b 1
  )
)
if not exist ".env.local" (
  echo [INFO] Initializing default .env.local...
  node scripts\setup.mjs --defaults
)
if not exist "data" mkdir data
if /i "%MODE%"=="prod" goto RUN_PROD
echo Starting Next.js dev server on http://localhost:3000 ...
call npm run dev
exit /b %errorlevel%

:RUN_PROD
echo Building production bundle...
call npm run build
if errorlevel 1 (
  echo [ERROR] Build failed.
  pause
  exit /b 1
)
echo Starting Next.js production server on http://localhost:3000 ...
call npm run start
exit /b %errorlevel%
