function Get-RagPython {
    param([string]$Root)
    $candidates = @('venv', '.venv', '.venv-local') | ForEach-Object {
        Join-Path $Root "RAG_Backend\$_\Scripts\python.exe"
    }
    # Optional official embedded runtime recovered locally; never downloaded by the launcher.
    $candidates += Join-Path $Root 'RAG_Backend\storage\python-test-runtime\python.exe'
    foreach ($candidate in $candidates) {
        if (Test-Path -LiteralPath $candidate) {
            try {
                & $candidate -c "import sys; assert sys.version_info[:2] in ((3, 11), (3, 12))" 2>$null
                if ($LASTEXITCODE -eq 0) { return $candidate }
            } catch { continue }
        }
    }
    throw 'No working backend Python environment. Run scripts\setup.ps1 first.'
}
