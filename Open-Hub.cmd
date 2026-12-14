@echo off
title vibe-hub: open on this laptop
node "%~dp0bin\open-local.mjs"
if errorlevel 1 pause
