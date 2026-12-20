@echo off
title vibe-hub: update
cd /d "%~dp0"
echo Updating Vibe Hub ...
git pull --ff-only
if errorlevel 1 (
  echo Could not update cleanly. Nothing was restarted.
  pause
  exit /b 1
)
echo Restarting the Hub ...
powershell -NoProfile -ExecutionPolicy Bypass -Command "Stop-ScheduledTask -TaskName VibeHub -ErrorAction SilentlyContinue; Get-CimInstance Win32_Process -Filter \"Name = 'node.exe'\" | Where-Object { $_.CommandLine -match 'bin.hub\.mjs' } | ForEach-Object { Stop-Process -Id $_.ProcessId -Force }; Start-Sleep -Seconds 2; Start-ScheduledTask -TaskName VibeHub"
echo Done. Reload the Hub page in about 15 seconds.
pause
