$ErrorActionPreference = 'Stop'

$repoRoot = Split-Path -Parent $PSScriptRoot
$toolsRoot = Join-Path $repoRoot 'tools'
$localBin = Join-Path $toolsRoot 'bin'

New-Item -ItemType Directory -Force -Path $localBin | Out-Null

function Download-File {
  param(
    [Parameter(Mandatory = $true)][string] $Url,
    [Parameter(Mandatory = $true)][string] $OutFile
  )

  curl.exe -L -o $OutFile $Url
}

$jqPath = Join-Path $localBin 'jq.exe'
if (-not (Test-Path $jqPath)) {
  Download-File `
    -Url 'https://github.com/jqlang/jq/releases/download/jq-1.8.1/jq-windows-amd64.exe' `
    -OutFile $jqPath
}

$ghPath = Join-Path $localBin 'gh.exe'
if (-not (Test-Path $ghPath)) {
  $ghZip = Join-Path $toolsRoot 'gh.zip'
  $extractDir = Join-Path $toolsRoot 'gh-extract'

  Download-File `
    -Url 'https://github.com/cli/cli/releases/download/v2.92.0/gh_2.92.0_windows_amd64.zip' `
    -OutFile $ghZip

  if (Test-Path $extractDir) {
    Remove-Item -LiteralPath $extractDir -Recurse -Force
  }

  Expand-Archive -Path $ghZip -DestinationPath $extractDir -Force
  $downloadedGh = Get-ChildItem -Path $extractDir -Recurse -Filter gh.exe | Select-Object -First 1
  if ($null -eq $downloadedGh) {
    throw 'Downloaded GitHub CLI archive did not contain gh.exe.'
  }

  Copy-Item -Path $downloadedGh.FullName -Destination $ghPath -Force
  Remove-Item -LiteralPath $ghZip -Force
  Remove-Item -LiteralPath $extractDir -Recurse -Force
}

Write-Host 'Installed local helper tools:'
& $jqPath --version
& $ghPath --version
