# Mini Poker installer for Windows. No admin rights needed.
#   irm https://mini-poker.up.railway.app/install.ps1 | iex
# Installs into %USERPROFILE%\.mini-poker (Node.js too, if needed) and adds the
# commands `mini poker`, `minipoker` and `mini-poker`.
$ErrorActionPreference = 'Stop'
[Net.ServicePointManager]::SecurityProtocol = [Net.SecurityProtocolType]::Tls12

$Root = Join-Path $env:USERPROFILE '.mini-poker'
$App = Join-Path $Root 'app'
$Bin = Join-Path $Root 'bin'
$NodeVersion = 'v22.12.0'

Write-Host ''
Write-Host '  ♠ ♥  MINI POKER  ♦ ♣' -ForegroundColor Yellow
Write-Host "  Installing Texas Hold'em & Blackjack for your terminal..." -ForegroundColor DarkGray
Write-Host ''
New-Item -ItemType Directory -Force -Path $Root, $App, $Bin | Out-Null

# Node.js: use the installed one if new enough, otherwise a private copy
$Node = $null
$sys = Get-Command node -ErrorAction SilentlyContinue
if ($sys) {
  try { $major = [int]((& node -p "process.versions.node.split('.')[0]") 2>$null) } catch { $major = 0 }
  if ($major -ge 18) { $Node = $sys.Source }
}
$private = Join-Path $Root 'node\node.exe'
if (-not $Node -and (Test-Path $private)) { $Node = $private }
if (-not $Node) {
  $arch = if ($env:PROCESSOR_ARCHITECTURE -eq 'ARM64') { 'arm64' } else { 'x64' }
  Write-Host "  - Downloading Node.js $NodeVersion (one time only)..."
  $zip = Join-Path $env:TEMP "node-$NodeVersion.zip"
  Invoke-WebRequest -UseBasicParsing "https://nodejs.org/dist/$NodeVersion/node-$NodeVersion-win-$arch.zip" -OutFile $zip
  $tmp = Join-Path $env:TEMP "node-$NodeVersion-extract"
  if (Test-Path $tmp) { Remove-Item -Recurse -Force $tmp }
  Expand-Archive $zip -DestinationPath $tmp
  $nodeDir = Join-Path $Root 'node'
  if (Test-Path $nodeDir) { Remove-Item -Recurse -Force $nodeDir }
  Move-Item (Get-ChildItem $tmp | Select-Object -First 1).FullName $nodeDir
  Remove-Item $zip, $tmp -Recurse -Force -ErrorAction SilentlyContinue
  $Node = $private
}
$NodeDir = Split-Path $Node
$Npm = Join-Path $NodeDir 'npm.cmd'
if (-not (Test-Path $Npm)) { $Npm = (Get-Command npm.cmd -ErrorAction SilentlyContinue).Source }

Write-Host '  - Installing the game...'
$env:Path = "$NodeDir;$env:Path"
& $Npm install --prefix $App --no-audit --no-fund --loglevel=error https://mini-poker.up.railway.app/mini-poker.tgz | Out-Null
if ($LASTEXITCODE -ne 0) { & $Npm install --prefix $App --no-audit --no-fund --loglevel=error mini-poker@latest | Out-Null }
if ($LASTEXITCODE -ne 0) { Write-Host "  Couldn't install the game. Check your internet connection." -ForegroundColor Red; return }
[string][DateTimeOffset]::UtcNow.ToUnixTimeSeconds() | Set-Content (Join-Path $Root '.last-update')

# Launcher: starts instantly, updates quietly once a day
$launcher = @"
@echo off
setlocal
set "ROOT=%USERPROFILE%\.mini-poker"
set "NODE=$Node"
if not exist "%NODE%" set "NODE=node"
powershell -NoProfile -WindowStyle Hidden -Command "`$f='%ROOT%\.last-update'; `$n=[DateTimeOffset]::UtcNow.ToUnixTimeSeconds(); `$l=0; if (Test-Path `$f) { `$l=[int64](Get-Content `$f) }; if (`$n - `$l -gt 86400) { Set-Content `$f `$n; Start-Process -WindowStyle Hidden -FilePath '$Npm' -ArgumentList 'install','--prefix','%ROOT%\app','--no-audit','--no-fund','--loglevel=silent','https://mini-poker.up.railway.app/mini-poker.tgz' }" >nul 2>&1
"%NODE%" "%ROOT%\app\node_modules\mini-poker\bin\mini-poker.js" %*
"@
foreach ($name in 'mini-poker', 'minipoker', 'mini') { Set-Content -Encoding ASCII (Join-Path $Bin "$name.cmd") $launcher }

# Add to the user's PATH (no admin needed)
$userPath = [Environment]::GetEnvironmentVariable('Path', 'User')
if (-not $userPath) { $userPath = '' }
if ($userPath -notlike "*$Bin*") { [Environment]::SetEnvironmentVariable('Path', ($userPath.TrimEnd(';') + ";$Bin").TrimStart(';'), 'User') }
$env:Path = "$Bin;$env:Path"

$version = & $Node -p "require('$($App -replace '\\','/')/node_modules/mini-poker/package.json').version"
Write-Host ''
Write-Host "  Mini Poker $version is installed!" -ForegroundColor Green
Write-Host ''
Write-Host '  Open a NEW PowerShell window and type:'
Write-Host ''
Write-Host '      mini poker' -ForegroundColor Yellow
Write-Host ''
Write-Host '  (minipoker and mini-poker work too. It updates itself automatically.)' -ForegroundColor DarkGray
Write-Host ''
