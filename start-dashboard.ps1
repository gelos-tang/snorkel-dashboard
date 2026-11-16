$ErrorActionPreference = 'Stop'

$nodePath = Join-Path $env:USERPROFILE '.cache\codex-runtimes\codex-primary-runtime\dependencies\node\bin\node.exe'
$serverPath = Join-Path $PSScriptRoot 'lan-server.cjs'
$logPath = Join-Path $PSScriptRoot 'dashboard-server.log'

try {
    if (-not (Test-Path -LiteralPath $nodePath)) {
        $nodeCommand = Get-Command node.exe -ErrorAction SilentlyContinue
        if (-not $nodeCommand) { throw 'Node runtime missing' }
        $nodePath = $nodeCommand.Source
    }
    if (-not (Test-Path -LiteralPath $serverPath)) { throw "Dashboard server missing: $serverPath" }
    & $nodePath $serverPath *>> $logPath
    exit $LASTEXITCODE
} catch {
    "$(Get-Date -Format o) $($_.Exception.Message)" | Out-File -LiteralPath $logPath -Append -Encoding utf8
    exit 1
}
