@echo off
title vibe-hub: boot menu switch setup
rem Needs administrator rights (to create three small Windows tasks). Asks Windows if it does not have them yet.
net session >nul 2>&1
if %errorlevel% neq 0 (
  powershell.exe -NoProfile -Command "Start-Process -FilePath '%~f0' -Verb RunAs"
  exit /b
)
where node >nul 2>&1
if %errorlevel% neq 0 (
  echo Node.js was not found. Run Install.cmd first.
  pause
  exit /b 1
)
node "%~dp0bin\boot-setup.mjs"
echo.
pause
