$ErrorActionPreference = 'Stop'

$repoRoot = Split-Path -Parent $PSScriptRoot
$localBin = Join-Path $repoRoot 'tools\bin'

if (Test-Path $localBin) {
  $pathParts = $env:Path -split ';'
  if ($pathParts -notcontains $localBin) {
    $env:Path = "$localBin;$env:Path"
  }
}

function Require-Command {
  param(
    [Parameter(Mandatory = $true)][string] $Name,
    [Parameter(Mandatory = $false)][string] $InstallHint = ''
  )

  $cmd = Get-Command $Name -ErrorAction SilentlyContinue
  if ($null -eq $cmd) {
    if ($InstallHint.Length -gt 0) {
      throw "Missing required command '$Name'. $InstallHint"
    }
    throw "Missing required command '$Name'."
  }

  return $cmd.Source
}

function Write-Check {
  param(
    [Parameter(Mandatory = $true)][string] $Name,
    [Parameter(Mandatory = $true)][string] $Value
  )

  Write-Host ("{0}: {1}" -f $Name, $Value)
}

$nodeVersion = (& node -v).Trim()
$nodeMajor = [int]($nodeVersion.TrimStart('v').Split('.')[0])
if ($nodeMajor -lt 22) {
  throw "Node.js 22+ required; found $nodeVersion."
}
Write-Check 'Node' $nodeVersion

$npmVersion = (& npm.cmd -v).Trim()
Write-Check 'npm' $npmVersion

$devvitPath = Require-Command 'devvit' 'Run: npm.cmd install -g devvit'
$devvitVersion = (& devvit --version).Trim()
Write-Check 'Devvit CLI' "$devvitVersion ($devvitPath)"

$whoami = (& devvit whoami).Trim()
Write-Check 'Devvit auth' $whoami

$curlPath = Require-Command 'curl.exe'
Write-Check 'curl' $curlPath

$jqPath = Require-Command 'jq' 'Run: powershell -ExecutionPolicy Bypass -File scripts\install-local-tools.ps1'
$jqVersion = (& jq --version).Trim()
Write-Check 'jq' "$jqVersion ($jqPath)"

$ghPath = Require-Command 'gh' 'Run: powershell -ExecutionPolicy Bypass -File scripts\install-local-tools.ps1'
$ghVersion = (& gh --version | Select-Object -First 1).Trim()
Write-Check 'GitHub CLI' "$ghVersion ($ghPath)"

$gitVersion = (& git --version).Trim()
Write-Check 'Git' $gitVersion

$codeCmd = Get-Command code.cmd -ErrorAction SilentlyContinue
if ($null -ne $codeCmd) {
  Write-Check 'VS Code CLI' $codeCmd.Source
} else {
  Write-Host 'VS Code CLI: not found. Install VS Code or add code.cmd to PATH.'
}

$redisCli = Get-Command redis-cli -ErrorAction SilentlyContinue
if ($null -ne $redisCli) {
  Write-Check 'redis-cli' $redisCli.Source
} else {
  Write-Host 'redis-cli: not installed (optional for Phase 0).'
}

Write-Host 'Phase 0 Task 0.2 toolchain checks completed.'
