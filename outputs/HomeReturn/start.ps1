param([switch]$PrepareOnly)
$ErrorActionPreference = 'Stop'
$ProgressPreference = 'SilentlyContinue'
$dashboard = 'http://127.0.0.1:50690'
function Test-LookoutReady {
    try {
        $state = Invoke-RestMethod "$dashboard/state" -TimeoutSec 2
        return $null -ne $state.saved
    } catch { return $false }
}
if (!$PrepareOnly -and (Test-LookoutReady)) {
    Start-Process $dashboard
    exit 0
}

Set-Location -LiteralPath (Join-Path $PSScriptRoot '..\..')
$node = (Get-Command node.exe -ErrorAction SilentlyContinue).Source
if (!$node -or [int](& $node -p 'parseInt(process.versions.node)') -lt 24) {
    # Keep the runtime private to this user. Never change PATH outside this process.
    $runtime = Join-Path $env:LOCALAPPDATA 'SmartCastHomeReturn\runtime'
    $version = 'node-v24.20.0-win-x64'
    $node = Join-Path $runtime "$version\node.exe"
    if (!(Test-Path -LiteralPath $node)) {
        Write-Host 'Getting Lookout ready for the first time. Downloading Node.js for Windows...'
        New-Item -ItemType Directory -Force -Path $runtime | Out-Null
        $archive = Join-Path $runtime "$version.zip"
        Invoke-WebRequest -UseBasicParsing -Uri "https://nodejs.org/dist/v24.20.0/$version.zip" -OutFile $archive
        if ((Get-FileHash -LiteralPath $archive -Algorithm SHA256).Hash -ne '6cac9ffbca8f6a47091e4b5c772e0606049c3871cb67d900c0cedde630e545ba') {
            throw 'The Node.js download did not pass verification. Reopen Lookout to try again.'
        }
        & tar.exe -xf $archive -C $runtime
        if ($LASTEXITCODE) { throw 'Could not unpack Node.js. Check available disk space.' }
        Remove-Item -LiteralPath $archive
    }
}
$bin = Split-Path -Parent $node
$env:Path = "$bin;$env:Path"
& $node -e "for(const name of Object.keys(require('./package.json').dependencies)){try{require.resolve(name)}catch{process.exit(1)}}"
if ($LASTEXITCODE) {
    Write-Host 'Preparing the controller and phone remote...'
    $npm = Join-Path $bin 'npm.cmd'
    if (Test-Path -LiteralPath 'node_modules') {
        & $npm install --no-save --ignore-scripts --no-audit --no-fund
    } else {
        & $npm ci --ignore-scripts --no-audit --no-fund
    }
    if ($LASTEXITCODE) { throw 'Check your internet connection and reopen Lookout to finish setup.' }
}
if ($PrepareOnly) { exit 0 }
$env:NO_OPEN = '1'
$process = Start-Process -FilePath $node -ArgumentList 'server.cjs' -WorkingDirectory $PSScriptRoot -WindowStyle Hidden -PassThru
for ($i=0; $i -lt 50; $i++) {
    Start-Sleep -Milliseconds 250
    if (Test-LookoutReady) {
        Start-Process $dashboard
        exit 0
    }
    if ($process.HasExited) { break }
}
throw 'Lookout could not start. Check whether another app is using port 50690.'
