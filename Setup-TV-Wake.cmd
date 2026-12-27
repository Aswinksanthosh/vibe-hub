@echo off
cd /d "%~dp0"
where node >nul 2>&1
if errorlevel 1 (
  echo Node.js not found. Run Install.cmd first.
  pause
  exit /b 1
)
node "%~dp0bin\tv-wake.mjs" --setup
echo.
pause
