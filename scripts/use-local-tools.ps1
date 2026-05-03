$ErrorActionPreference = 'Stop'

$repoRoot = Split-Path -Parent $PSScriptRoot
$localBin = Join-Path $repoRoot 'tools\bin'

if (-not (Test-Path $localBin)) {
  throw "Local tools folder not found: $localBin. Run scripts\install-local-tools.ps1 first."
}

$pathParts = $env:Path -split ';'
if ($pathParts -notcontains $localBin) {
  $env:Path = "$localBin;$env:Path"
}

Write-Host "Added local Lighthouse tools to this PowerShell session: $localBin"
