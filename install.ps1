[CmdletBinding()]
param(
  [string]$WslDistribution,
  [string]$InstallDirectory = (Join-Path $env:LOCALAPPDATA 'Seneschal'),
  [string]$NodePath,
  [string]$OpenCodePath,
  [switch]$Interactive,
  [switch]$CheckOnly
)

$ErrorActionPreference = 'Stop'
$source = $PSScriptRoot

if ($env:OS -ne 'Windows_NT') { throw 'Seneschal currently supports Windows only.' }
. (Join-Path $source 'scripts\setup-prerequisites.ps1')
$saved = Read-SeneschalSettings $InstallDirectory
$manualPrerequisites = $Interactive -or $PSBoundParameters.ContainsKey('WslDistribution') -or $PSBoundParameters.ContainsKey('NodePath') -or $PSBoundParameters.ContainsKey('OpenCodePath') -or $saved.openCodeExecutable
if (-not $NodePath) { $NodePath = $saved.nodeExecutable }
if (-not $WslDistribution) { $WslDistribution = $saved.wslDistribution }
if ($Interactive) {
  Write-Host 'Seneschal setup - use your existing tools' -ForegroundColor Cyan
  try { $NodePath = Resolve-SeneschalNode $NodePath } catch { Write-Host $_.Exception.Message -ForegroundColor Yellow }
  do {
    $NodePath = Read-SeneschalLocation '1. Windows Node.js' $NodePath 'Enter the node.exe path or its folder. For a new installation: https://nodejs.org/' $env:ProgramFiles 'Node.js (node.exe)|node.exe'
    try { $NodePath = Resolve-SeneschalNode $NodePath; break } catch { Write-Host $_.Exception.Message -ForegroundColor Yellow }
  } while ($true)
} else { $NodePath = Resolve-SeneschalNode $NodePath }
if (-not (Get-Command wsl.exe -ErrorAction SilentlyContinue)) { throw 'WSL is required. Install it from Windows Features or run: wsl --install' }

function Invoke-WslText {
  param(
    [Parameter(Mandatory = $true)][string[]]$WslArguments,
    [Parameter(Mandatory = $true)][string]$Operation,
    [switch]$AllowEmpty
  )

  $result = @(& wsl.exe @WslArguments 2>&1)
  $exitCode = $LASTEXITCODE
  $text = (($result | ForEach-Object { [string]$_ }) -join "`n").Replace([string][char]0, '').Trim()
  if ($exitCode -ne 0) {
    $detail = if ($text) { $text } else { "WSL exited with code $exitCode and returned no details." }
    throw "Could not $Operation. $detail Restart WSL, then run this installer again."
  }
  if (-not $AllowEmpty -and [string]::IsNullOrWhiteSpace($text)) {
    throw "Could not $Operation because WSL returned no information. Restart WSL, then run this installer again."
  }
  return $text
}

$distributionText = Invoke-WslText -WslArguments @('--list', '--quiet') -Operation 'list WSL distributions'
$distributions = @($distributionText -split '\r?\n' | ForEach-Object { $_.Trim() } | Where-Object { $_ -and $_ -notin @('docker-desktop','docker-desktop-data') })
if (-not $WslDistribution) {
  if ('Ubuntu' -in $distributions) { $WslDistribution = 'Ubuntu' }
  elseif ($distributions.Count -eq 1) { $WslDistribution = $distributions[0] }
}
if ($Interactive) {
  Write-Host '2. Linux / WSL distribution' -ForegroundColor Cyan
  for ($i=0; $i -lt $distributions.Count; $i++) { Write-Host "  $($i+1). $($distributions[$i])" }
  if (-not $distributions.Count) { throw 'Install and open a Linux distribution first (wsl --install -d Ubuntu).' }
  do {
    $choice = Read-Host "Distribution name or number [$WslDistribution]"
    if ($choice -eq 'q') { throw 'Setup canceled before installing Seneschal.' }
    $index = 0
    if ([int]::TryParse($choice, [ref]$index) -and $index -ge 1 -and $index -le $distributions.Count) { $WslDistribution = $distributions[$index-1] }
    elseif ($choice) { $WslDistribution = $choice.Trim() }
    if ($WslDistribution -notin $distributions) { Write-Host 'Choose one of the installed distributions.' -ForegroundColor Yellow }
  } until ($WslDistribution -in $distributions)
}
if ($WslDistribution -notin $distributions) {
  throw "WSL distribution '$WslDistribution' was not found. Available: $($distributions -join ', ')"
}

$linuxHome = Invoke-WslText -WslArguments @('-d', $WslDistribution, '--', 'sh', '-lc', 'printf %s "$HOME"') -Operation "read the home folder from $WslDistribution"
if (-not $linuxHome.StartsWith('/')) { throw "Could not determine the home folder in $WslDistribution." }
if (-not $OpenCodePath -and $saved.wslDistribution -eq $WslDistribution) { $OpenCodePath = $saved.openCodeExecutable }
if (-not $OpenCodePath) {
  $OpenCodePath = Invoke-WslText -WslArguments @('-d', $WslDistribution, '--', 'bash', '-ic', 'command -v opencode || true') -Operation "find OpenCode in $WslDistribution" -AllowEmpty
  $OpenCodePath = ($OpenCodePath -split '\r?\n' | Where-Object { $_.StartsWith('/') -and $_.EndsWith('/opencode') } | Select-Object -Last 1)
  if (-not $OpenCodePath) {
    foreach ($candidate in @("$linuxHome/.opencode/bin/opencode", "$linuxHome/.local/bin/opencode", '/usr/local/bin/opencode', '/usr/bin/opencode')) {
      & wsl.exe -d $WslDistribution -- test -x $candidate
      if ($LASTEXITCODE -eq 0) { $OpenCodePath = $candidate; break }
    }
  }
}
do {
  if ($Interactive) {
    $OpenCodePath = Read-SeneschalLocation '3. Linux OpenCode' $OpenCodePath "Enter the OpenCode executable or folder inside $WslDistribution. Use a Linux path or its WSL Explorer path. Installation: https://opencode.ai/docs/" "\\wsl.localhost\$WslDistribution" 'OpenCode (opencode)|opencode'
  }
  try {
    if (-not $OpenCodePath) { throw 'OpenCode was not detected. Install it in the selected Linux distribution or enter its path.' }
    $OpenCodePath = Convert-SeneschalOpenCodePath $OpenCodePath $WslDistribution
    & wsl.exe -d $WslDistribution -- test -d $OpenCodePath
    if ($LASTEXITCODE -eq 0) { $OpenCodePath += '/opencode' }
    if (-not $OpenCodePath.EndsWith('/opencode')) { throw 'Select the OpenCode executable or the folder containing it.' }
    $engineVersion = Invoke-WslText -WslArguments @('-d', $WslDistribution, '--', $OpenCodePath, '--version') -Operation 'test the selected OpenCode executable'
    if ($engineVersion -notmatch '\b\d+\.\d+\.\d+\b') { throw 'OpenCode did not return a recognizable version.' }
    break
  } catch {
    if (-not $Interactive) { throw }
    Write-Host $_.Exception.Message -ForegroundColor Yellow
  }
} while ($true)
Write-Host "Detected and checked Node.js, $WslDistribution and OpenCode $engineVersion." -ForegroundColor Green
if ($CheckOnly) { return }

New-Item -ItemType Directory -Force -Path $InstallDirectory | Out-Null
foreach ($folder in @('app', 'config', 'docs', 'extensions', 'scripts', 'tests')) {
  $from = Join-Path $source $folder
  if (Test-Path -LiteralPath $from) {
    $to = Join-Path $InstallDirectory $folder
    New-Item -ItemType Directory -Force -Path $to | Out-Null
    Copy-Item -Recurse -Force -Path (Join-Path $from '*') -Destination $to
  }
}
foreach ($file in @('server.js', 'package.json', 'LICENSE', 'NOTICE.md', 'README.md', 'SECURITY.md', 'CONTRIBUTING.md', 'CHANGELOG.md')) {
  $from = Join-Path $source $file
  if (Test-Path -LiteralPath $from) { Copy-Item -Force -LiteralPath $from -Destination $InstallDirectory }
}

$data = Join-Path $InstallDirectory 'data'
New-Item -ItemType Directory -Force -Path $data | Out-Null
$legacyInstall = Join-Path $env:LOCALAPPDATA 'OpenCodeAtelier'
$legacyData = Join-Path $legacyInstall 'data'
if ((Test-Path -LiteralPath $legacyData) -and ($legacyData -ne $data)) {
  foreach ($legacyItem in @('instructions', 'instruction-backups', 'settings.json')) {
    $from = Join-Path $legacyData $legacyItem
    $to = Join-Path $data $legacyItem
    if ((Test-Path -LiteralPath $from) -and -not (Test-Path -LiteralPath $to)) {
      Copy-Item -Recurse -Force -LiteralPath $from -Destination $to
    }
  }
}

$legacyBrowserRuntime = Join-Path $legacyInstall 'browser-runtime'
$browserRuntime = Join-Path $InstallDirectory 'browser-runtime'
if ((Test-Path -LiteralPath $legacyBrowserRuntime) -and -not (Test-Path -LiteralPath $browserRuntime)) {
  Copy-Item -Recurse -Force -LiteralPath $legacyBrowserRuntime -Destination $browserRuntime
}
$browserLauncherSource = Join-Path $source 'scripts\start-playwright-mcp.cmd'
$browserLauncher = Join-Path $browserRuntime 'start-playwright-mcp.cmd'
if ((Test-Path -LiteralPath $browserRuntime) -and (Test-Path -LiteralPath $browserLauncherSource)) {
  Copy-Item -Force -LiteralPath $browserLauncherSource -Destination $browserLauncher
}
$legacyBlenderLauncher = Join-Path $legacyInstall 'scripts\start-blender-mcp.cmd'
$blenderLauncher = Join-Path $InstallDirectory 'scripts\start-blender-mcp.cmd'
if ((Test-Path -LiteralPath $legacyBlenderLauncher) -and -not (Test-Path -LiteralPath $blenderLauncher)) {
  Copy-Item -Force -LiteralPath $legacyBlenderLauncher -Destination $blenderLauncher
}
foreach ($legacyArchive in @('browser-artifacts', 'instruction-update-backup-20260815-123201')) {
  $from = Join-Path $legacyData $legacyArchive
  $to = Join-Path $data "legacy-$legacyArchive"
  if ((Test-Path -LiteralPath $from) -and -not (Test-Path -LiteralPath $to)) {
    Copy-Item -Recurse -Force -LiteralPath $from -Destination $to
  }
}
$settingsPath = Join-Path $data 'settings.json'
$settings = @{}
if (Test-Path -LiteralPath $settingsPath) {
  try {
    $parsedSettings = Get-Content -Raw -LiteralPath $settingsPath | ConvertFrom-Json
    if ($parsedSettings) {
      foreach ($property in $parsedSettings.PSObject.Properties) { $settings[$property.Name] = $property.Value }
    }
  } catch {
    Copy-Item -Force -LiteralPath $settingsPath -Destination "$settingsPath.invalid-backup"
  }
}
$settings['wslDistribution'] = $WslDistribution
$settings['nodeExecutable'] = $NodePath
$settings['openCodeExecutable'] = $OpenCodePath
$settings['wslLinuxHome'] = $linuxHome
$settings['launchDirectory'] = "$linuxHome/projects"
[IO.File]::WriteAllText($settingsPath, ($settings | ConvertTo-Json), [Text.UTF8Encoding]::new($false))

$homeParts = $linuxHome.TrimStart('/').Split('/')
$wslHome = Join-Path "\\wsl.localhost\$WslDistribution" ($homeParts -join '\')
$openCodeConfig = Join-Path $wslHome '.config\opencode'
New-Item -ItemType Directory -Force -Path $openCodeConfig | Out-Null
foreach ($file in @('AGENTS.md', 'GENERAL.md')) {
  $target = Join-Path $openCodeConfig $file
  $sourceConfig = Join-Path $source "config\$file"
  if (-not (Test-Path -LiteralPath $target)) {
    Copy-Item -LiteralPath $sourceConfig -Destination $target
  } elseif ($file -eq 'AGENTS.md') {
    $existingAgent = Get-Content -Raw -LiteralPath $target
    if ($existingAgent -match '(?im)^# Digital Servant\s*$|You are Digital Servant') {
      $backup = Join-Path $openCodeConfig 'AGENTS.before-seneschal.md'
      if (-not (Test-Path -LiteralPath $backup)) { Copy-Item -LiteralPath $target -Destination $backup }
      Copy-Item -Force -LiteralPath $sourceConfig -Destination $target
    }
  }
}
$openCodeJson = Join-Path $openCodeConfig 'opencode.json'
if (-not (Test-Path -LiteralPath $openCodeJson)) {
  Copy-Item -LiteralPath (Join-Path $source 'config\opencode.template.json') -Destination $openCodeJson
}
if (Test-Path -LiteralPath $openCodeJson) {
  $openCodeText = Get-Content -Raw -LiteralPath $openCodeJson
  $legacyForward = $legacyInstall.Replace('\', '/')
  $installForward = $InstallDirectory.Replace('\', '/')
  $updatedOpenCodeText = $openCodeText.Replace($legacyForward, $installForward).Replace('Digital Servant planning mode', 'Seneschal planning mode').Replace('Digital Servant build mode', 'Seneschal build mode')
  if ($updatedOpenCodeText -ne $openCodeText) {
    Copy-Item -Force -LiteralPath $openCodeJson -Destination "$openCodeJson.before-seneschal"
    [IO.File]::WriteAllText($openCodeJson, $updatedOpenCodeText, [Text.UTF8Encoding]::new($false))
  }
  try { Get-Content -Raw -LiteralPath $openCodeJson | ConvertFrom-Json | Out-Null } catch { throw "The migrated OpenCode configuration is not valid JSON. The backup is at $openCodeJson.before-seneschal" }
}

$desktop = [Environment]::GetFolderPath('Desktop')
$shortcutPath = Join-Path $desktop 'Seneschal.lnk'
$shell = New-Object -ComObject WScript.Shell
$shortcut = $shell.CreateShortcut($shortcutPath)
$shortcut.TargetPath = Join-Path $env:WINDIR 'System32\WindowsPowerShell\v1.0\powershell.exe'
$shortcut.Arguments = '-NoProfile -ExecutionPolicy Bypass -WindowStyle Hidden -File "' + (Join-Path $InstallDirectory 'scripts\launch.ps1') + '"'
$shortcut.WorkingDirectory = $InstallDirectory
$shortcut.IconLocation = (Join-Path $InstallDirectory 'app\favicon.ico') + ',0'
$shortcut.Description = 'Open Seneschal'
$shortcut.Save()

$migrationVerified = $true
if ((Test-Path -LiteralPath $legacyBrowserRuntime) -and -not (Test-Path -LiteralPath (Join-Path $browserRuntime 'start-playwright-mcp.cmd'))) { $migrationVerified = $false }
if ((Test-Path -LiteralPath $legacyBlenderLauncher) -and -not (Test-Path -LiteralPath $blenderLauncher)) { $migrationVerified = $false }
if ((Test-Path -LiteralPath $openCodeJson) -and ((Get-Content -Raw -LiteralPath $openCodeJson).Contains($legacyInstall.Replace('\', '/')))) { $migrationVerified = $false }

if ($migrationVerified -and -not $manualPrerequisites -and -not $NodePath.StartsWith($legacyInstall + '\', [StringComparison]::OrdinalIgnoreCase)) {
  foreach ($obsoleteDesktopItem in @(
    'Digital Servant.lnk',
    'Open AI Workspace.lnk',
    'Seneschal v0.2.1 Beta',
    'Seneschal v0.2.1 Beta 2',
    'Seneschal v0.2.1 Beta 3',
    'Seneschal v0.2.1 Beta 4',
    'Seneschal v0.2.1 Beta 5',
    'Seneschal v0.2.1 Beta 6',
    'Seneschal v0.2.1 Beta 7',
    'Seneschal v0.2.1 Beta 8',
    'Seneschal v0.2.1 Beta 9',
    'Seneschal v0.2.1 Beta 10',
    'Seneschal v0.2.1 Beta 11',
    'Seneschal v0.2.1 Beta 12',
    'seneschal-v0.2.0-beta.1.zip',
    'seneschal-v0.2.1-beta.1.zip',
    'seneschal-v0.2.1-beta.2.zip',
    'seneschal-v0.2.1-beta.3.zip',
    'seneschal-v0.2.1-beta.4.zip',
    'seneschal-v0.2.1-beta.5.zip',
    'seneschal-v0.2.1-beta.6.zip',
    'seneschal-v0.2.1-beta.7.zip',
    'seneschal-v0.2.1-beta.8.zip',
    'seneschal-v0.2.1-beta.9.zip',
    'seneschal-v0.2.1-beta.10.zip',
    'seneschal-v0.2.1-beta.11.zip',
    'seneschal-v0.2.1-beta.12.zip'
  )) {
    $obsoletePath = Join-Path $desktop $obsoleteDesktopItem
    if (Test-Path -LiteralPath $obsoletePath) { Remove-Item -Recurse -Force -LiteralPath $obsoletePath }
  }
  if ((Test-Path -LiteralPath $legacyInstall) -and ($legacyInstall -ne $InstallDirectory)) {
    try { Remove-Item -Recurse -Force -LiteralPath $legacyInstall } catch { Write-Warning "The legacy installation is still in use and could not be removed: $legacyInstall" }
  }
}

Write-Host ''
Write-Host 'Seneschal is installed.' -ForegroundColor Green
Write-Host "Location: $InstallDirectory"
Write-Host "Desktop shortcut: $shortcutPath"
Write-Host 'Your local instructions and compatible OpenCode configuration were preserved.'
Write-Host 'Legacy Digital Servant agent text was backed up and migrated to Seneschal when detected.'
if ($migrationVerified) { Write-Host 'Legacy Browser/Blender paths were migrated where applicable.' }
Write-Host 'Open the app from the Seneschal desktop shortcut.'
