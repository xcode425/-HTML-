$ErrorActionPreference = 'Stop'
$projectDirectory = Split-Path -Parent $PSScriptRoot
$workbenchUrl = 'http://127.0.0.1:3000/'

function Test-WorkbenchServer {
    try {
        $response = Invoke-WebRequest -Uri $workbenchUrl -UseBasicParsing -TimeoutSec 1
        return $response.StatusCode -eq 200
    } catch {
        return $false
    }
}

if (-not (Test-WorkbenchServer)) {
    $nodeCommand = Get-Command node -ErrorAction SilentlyContinue
    $nodePath = if ($nodeCommand) { $nodeCommand.Source } else { $null }
    if (-not $nodePath) {
        $candidate = Join-Path $env:USERPROFILE '.cache\codex-runtimes\codex-primary-runtime\dependencies\node\bin\node.exe'
        if (Test-Path -LiteralPath $candidate) { $nodePath = $candidate }
    }
    if (-not $nodePath) { throw 'Node.js was not found.' }

    $vitePath = Join-Path $projectDirectory 'node_modules\vite\bin\vite.js'
    if (-not (Test-Path -LiteralPath $vitePath)) { throw 'Project dependencies were not found.' }
    $arguments = '"' + $vitePath + '" --host 127.0.0.1 --port 3000'
    Start-Process -FilePath $nodePath -ArgumentList $arguments -WorkingDirectory $projectDirectory -WindowStyle Hidden | Out-Null

    $ready = $false
    for ($attempt = 0; $attempt -lt 40; $attempt++) {
        Start-Sleep -Milliseconds 250
        if (Test-WorkbenchServer) { $ready = $true; break }
    }
    if (-not $ready) { throw 'The workbench server did not become available on port 3000.' }
}

Start-Process $workbenchUrl | Out-Null
