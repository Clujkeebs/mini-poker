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
if (-not $Npm) { Write-Host "  Couldn't find npm next to Node.js. Install Node.js 18+ from nodejs.org and try again." -ForegroundColor Red; return }

Write-Host '  - Installing the game...'
$env:Path = "$NodeDir;$env:Path"
& $Npm install --prefix $App --no-audit --no-fund --loglevel=error https://mini-poker.up.railway.app/mini-poker.tgz | Out-Null
if ($LASTEXITCODE -ne 0) { & $Npm install --prefix $App --no-audit --no-fund --loglevel=error mini-poker@latest | Out-Null }
if ($LASTEXITCODE -ne 0) { Write-Host "  Couldn't install the game. Check your internet connection." -ForegroundColor Red; return }
[string][DateTimeOffset]::UtcNow.ToUnixTimeSeconds() | Set-Content (Join-Path $Root '.last-update')

# Updater: like the Mac/Linux launcher, compare with the server's /version on every
# launch and update right away. It finds node/npm at run time, so nothing user-specific
# (paths with spaces or accents) has to be baked into the .cmd file.
$updater = @'
$ErrorActionPreference = 'SilentlyContinue'
$ProgressPreference = 'SilentlyContinue'
[Net.ServicePointManager]::SecurityProtocol = [Net.SecurityProtocolType]::Tls12
$root = Join-Path $env:USERPROFILE '.mini-poker'
$npm = Join-Path $root 'node\npm.cmd'
if (-not (Test-Path $npm)) { $npm = (Get-Command npm.cmd -ErrorAction SilentlyContinue).Source }
if (-not $npm) { exit }
$have = '0'
try { $have = (Get-Content -Raw (Join-Path $root 'app\node_modules\mini-poker\package.json') | ConvertFrom-Json).version } catch {}
$latest = ''
try {
  $c = (Invoke-WebRequest -UseBasicParsing -TimeoutSec 3 'https://mini-poker.up.railway.app/version').Content
  if ($c -is [byte[]]) { $c = [Text.Encoding]::UTF8.GetString($c) }
  $latest = ([string]$c).Trim()
} catch {}
# only a real version number counts (a captive portal or error page returns HTML)
if ($latest -notmatch '^\d+\.\d+\.\d+[0-9A-Za-z.+-]*$' -or $latest -eq $have) { exit }
# after a failed update, wait an hour before trying again
$failFile = Join-Path $root '.update-failed'
$now = [DateTimeOffset]::UtcNow.ToUnixTimeSeconds()
$failed = 0; try { $failed = [int64](Get-Content $failFile) } catch {}
if ($now - $failed -lt 3600) { exit }
Write-Host ''
Write-Host "  Updating Mini Poker $have -> $latest..."
$env:Path = (Split-Path $npm) + ';' + $env:Path
& $npm install --prefix (Join-Path $root 'app') --no-audit --no-fund --loglevel=error "https://mini-poker.up.railway.app/mini-poker.tgz?v=$latest" *> $null
if ($LASTEXITCODE -eq 0) { Remove-Item $failFile -ErrorAction SilentlyContinue; Write-Host '  Updated!' }
else { Set-Content $failFile $now; Write-Host '  (update failed, starting the version you have)' }
'@
Set-Content -Encoding UTF8 (Join-Path $Root 'update.ps1') $updater

# Launcher. No -WindowStyle Hidden here: run from a console window, that hides the
# console itself, game and all.
$launcher = @'
@echo off
setlocal
set "ROOT=%USERPROFILE%\.mini-poker"
set "NODE=%ROOT%\node\node.exe"
if not exist "%NODE%" set "NODE=node"
powershell -NoProfile -ExecutionPolicy Bypass -File "%ROOT%\update.ps1"
"%NODE%" "%ROOT%\app\node_modules\mini-poker\bin\mini-poker.js" %*
'@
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
