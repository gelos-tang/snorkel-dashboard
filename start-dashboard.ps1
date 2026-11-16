$ErrorActionPreference = 'Stop'

$nodePath = Join-Path $env:USERPROFILE '.cache\codex-runtimes\codex-primary-runtime\dependencies\node\bin\node.exe'
$serverPath = Join-Path $PSScriptRoot 'lan-server.cjs'
$logPath = Join-Path $PSScriptRoot 'dashboard-server.log'
$errorLogPath = Join-Path $PSScriptRoot 'dashboard-server-error.log'

try {
    if (-not (Test-Path -LiteralPath $nodePath)) {
        $nodeCommand = Get-Command node.exe -ErrorAction SilentlyContinue
        if (-not $nodeCommand) { throw 'Node runtime missing' }
        $nodePath = $nodeCommand.Source
    }
    if (-not (Test-Path -LiteralPath $serverPath)) { throw "Dashboard server missing: $serverPath" }
    $existing = Get-NetTCPConnection -LocalPort 8765 -State Listen -ErrorAction SilentlyContinue
    if ($existing) { exit 0 }
    $server = Start-Process -FilePath $nodePath -ArgumentList $serverPath -WorkingDirectory $PSScriptRoot -WindowStyle Hidden -RedirectStandardOutput $logPath -RedirectStandardError $errorLogPath -PassThru
    Start-Sleep -Seconds 2
    if ($server.HasExited) { throw "Dashboard server exited with code $($server.ExitCode)" }
    exit 0
} catch {
    "$(Get-Date -Format o) $($_.Exception.Message)" | Out-File -LiteralPath $logPath -Append -Encoding utf8
    exit 1
}
