@echo off
setlocal
cd /d "%~dp0outputs\HomeReturn"
set NO_OPEN=
powershell.exe -NoProfile -NonInteractive -Command "$node=(Get-Command node.exe -ErrorAction SilentlyContinue).Source; if(!$node){$node=Join-Path $env:LOCALAPPDATA 'SmartCastHomeReturn\runtime\node-v24.20.0-win-x64\node.exe'}; if(!(Test-Path -LiteralPath $node) -or [int](& $node -p 'parseInt(process.versions.node)') -lt 24){Write-Host 'This standalone preview needs Node.js 24 or later. Nothing was installed.';exit 1}; Start-Process -FilePath $node -ArgumentList 'try.cjs' -WorkingDirectory (Get-Location).Path -WindowStyle Hidden"
if errorlevel 1 pause
