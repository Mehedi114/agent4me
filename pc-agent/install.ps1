# Agent4Me PC Agent - Windows installer
# Right-click -> Run with PowerShell (or paste in Terminal)
$ErrorActionPreference = "Stop"
Write-Host "Agent4Me PC Agent - install" -ForegroundColor Cyan

# 1) Node.js if missing
if (-not (Get-Command node -ErrorAction SilentlyContinue)) {
  Write-Host "Node.js not found - installing LTS via winget..."
  winget install OpenJS.NodeJS.LTS --accept-source-agreements --accept-package-agreements
  $env:Path = [System.Environment]::GetEnvironmentVariable("Path","Machine") + ";" + [System.Environment]::GetEnvironmentVariable("Path","User")
}
Write-Host ("Node: " + (node -v))

# 2) setup (FFmpeg + HyperFrames + token + workspace)
Set-Location $PSScriptRoot
node setup.mjs

Write-Host ""
Write-Host "Install complete!" -ForegroundColor Green
Write-Host "Start:   node server.mjs --tunnel"
Write-Host "Then:    Agent4Me -> Settings -> PC Agent -> paste URL + token"
Read-Host "Press Enter to close"
