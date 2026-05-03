$ErrorActionPreference = 'Stop'

param(
  [string] $Subreddit = 'LighthouseLab',
  [string] $App = ''
)

Write-Host 'Checking Lighthouse scaffold before first install...'
npm.cmd run typecheck
npm.cmd run lint
npm.cmd run build

Write-Host ''
Write-Host 'Uploading app. If prompted for browser/OAuth, complete the Reddit flow.'
devvit upload --copy-paste --verbose

Write-Host ''
if ($App.Length -gt 0) {
  Write-Host "Installing $App to r/$Subreddit..."
  devvit install $Subreddit $App
} else {
  Write-Host "Installing working-directory app to r/$Subreddit..."
  devvit install $Subreddit
}

Write-Host ''
Write-Host "Starting playtest for r/$Subreddit..."
devvit playtest $Subreddit --show-timestamps
