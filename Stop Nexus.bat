@echo off
rem Stop the Nexus that "Start Nexus.bat" started for your profile, for example to open the
rem same workspace in the desktop app instead. Extra arguments go to the stop script, for example:
rem   "Stop Nexus.bat" --try
setlocal
title Stop Nexus
cd /d "%~dp0"
node scripts/stop.mjs %*
timeout /t 4 >nul
endlocal
