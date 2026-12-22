@echo off
cd /d "%~dp0"
powershell.exe -NoProfile -NonInteractive -File "%~dp0outputs\HomeReturn\start.ps1"
if errorlevel 1 pause
