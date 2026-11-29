param([Parameter(Mandatory=$true)][string]$Root, [Parameter(Mandatory=$true)][string]$Archive, [int]$ServerPID, [string]$ExpectedVersion, [string]$ExpectedSha256, [switch]$NoRestart)
$ErrorActionPreference = 'Stop'
$Root = [IO.Path]::GetFullPath($Root)
$Archive = [IO.Path]::GetFullPath($Archive)
if (-not $Archive.StartsWith(($Root + '\data\update-'), [StringComparison]::OrdinalIgnoreCase)) { throw 'Invalid staging directory' }
$stage = Split-Path -Parent $Archive
$log = Join-Path $Root 'data\update.log'
$extract = Join-Path $stage 'extracted'
$backup = Join-Path $stage 'backup'
$managed = @('server.js','package.json','app','scripts','extensions','docs','tests','README.md','CHANGELOG.md','LICENSE','NOTICE.md','SECURITY.md','install.cmd','install.ps1','uninstall.ps1')
$changed = New-Object 'System.Collections.Generic.List[string]'
$newFiles = New-Object 'System.Collections.Generic.List[string]'
$resultPath = Join-Path $Root 'data\update-result.json'
$result = @{ target = $ExpectedVersion; state = 'failed'; message = 'Update failed. See the local update log for details.' }
function Write-UpdateResult {
  $result.completedAt = [DateTime]::UtcNow.ToString('o')
  $tempResult = Join-Path $stage 'result.json'
  [IO.File]::WriteAllText($tempResult, ($result | ConvertTo-Json -Compress), (New-Object System.Text.UTF8Encoding($false)))
  Copy-Item -LiteralPath $tempResult -Destination $resultPath -Force
}
try {
  Add-Content -LiteralPath $log -Value "$(Get-Date): Installer started. Staged package: $Archive"
  if ($ExpectedSha256) {
    $stream = [IO.File]::OpenRead($Archive)
    $sha = [Security.Cryptography.SHA256]::Create()
    try { $actual = [BitConverter]::ToString($sha.ComputeHash($stream)).Replace('-','') }
    finally { $stream.Dispose(); $sha.Dispose() }
    if ($ExpectedSha256 -notmatch '^[a-fA-F0-9]{64}$' -or $actual -ine $ExpectedSha256) { throw 'Package checksum does not match the verified download.' }
  }
  Add-Type -AssemblyName System.IO.Compression.FileSystem
  $zip = [IO.Compression.ZipFile]::OpenRead($Archive)
  try {
    $bytes = 0
    foreach ($entry in $zip.Entries) {
      $bytes += $entry.Length
      if ($bytes -gt 500MB) { throw 'Expanded release exceeds limit' }
      $destination = [IO.Path]::GetFullPath((Join-Path $extract $entry.FullName))
      if (-not $destination.StartsWith(($extract + '\'), [StringComparison]::OrdinalIgnoreCase)) { throw 'Unsafe ZIP entry' }
    }
  } finally { $zip.Dispose() }
  [IO.Compression.ZipFile]::ExtractToDirectory($Archive, $extract)
  $sources = @(Get-ChildItem -LiteralPath $extract -Filter 'package.json' -Recurse | Where-Object { Test-Path -LiteralPath (Join-Path $_.Directory.FullName 'server.js') })
  if ($sources.Count -ne 1) { throw 'Release must contain exactly one Seneschal application' }
  $source = $sources[0].Directory.FullName
  $package = Get-Content -Raw -LiteralPath $sources[0].FullName | ConvertFrom-Json
  if ($package.name -ne 'seneschal-ai' -or -not (Test-Path -LiteralPath (Join-Path $source 'app\index.html'))) { throw 'Invalid release layout' }
  if ($ExpectedVersion -and ($ExpectedVersion -replace '^v','') -ne $package.version) { throw 'Package version does not match the requested release.' }
  $result.target = 'v' + $package.version
  $process = if ($ServerPID -gt 0) { Get-Process -Id $ServerPID -ErrorAction SilentlyContinue } else { $null }
  if ($process) { if (-not $process.WaitForExit(30000)) { throw 'Seneschal did not stop; no files changed' } }
  New-Item -ItemType Directory -Path $backup | Out-Null
  # Complete every backup before replacing the first application file.
  foreach ($name in $managed) {
    $from = Join-Path $source $name
    $target = Join-Path $Root $name
    if ((Test-Path -LiteralPath $from) -and (Test-Path -LiteralPath $target)) { Copy-Item -LiteralPath $target -Destination (Join-Path $backup $name) -Recurse }
  }
  foreach ($name in $managed) {
    $from = Join-Path $source $name
    if (-not (Test-Path -LiteralPath $from)) { continue }
    $target = Join-Path $Root $name
    $changed.Add($name)
    if ((Get-Item -LiteralPath $from).PSIsContainer) {
      New-Item -ItemType Directory -Force -Path $target | Out-Null
      foreach ($file in (Get-ChildItem -LiteralPath $from -File -Recurse -Force)) {
        $relative = $file.FullName.Substring($from.Length).TrimStart('\','/')
        $destination = [IO.Path]::GetFullPath((Join-Path $target $relative))
        if (-not $destination.StartsWith(($target + '\'), [StringComparison]::OrdinalIgnoreCase)) { throw 'Invalid application file destination' }
        if (-not (Test-Path -LiteralPath $destination)) { $newFiles.Add($destination) }
        New-Item -ItemType Directory -Force -Path (Split-Path -Parent $destination) | Out-Null
        Copy-Item -LiteralPath $file.FullName -Destination $destination -Force
      }
    } else {
      if (-not (Test-Path -LiteralPath $target)) { $newFiles.Add($target) }
      Copy-Item -LiteralPath $from -Destination $target -Force
    }
  }
  $installed = Get-Content -Raw -LiteralPath (Join-Path $Root 'package.json') | ConvertFrom-Json
  if ($installed.version -ne $package.version) { throw 'Installed version does not match the package.' }
  Add-Content -LiteralPath $log -Value "$(Get-Date): Updated to $($package.version). Backup: $backup"
  $result.state = 'installed'
  $result.message = 'Application files installed. Seneschal starts again to confirm the new version.'
} catch {
  $failure = $_.Exception.Message
  $rollbackFailed = $false
  foreach ($file in $newFiles) {
    if ($file.StartsWith(($Root + '\'), [StringComparison]::OrdinalIgnoreCase) -and (Test-Path -LiteralPath $file -PathType Leaf)) {
      try { Remove-Item -LiteralPath $file -Force } catch { $rollbackFailed = $true }
    }
  }
  foreach ($name in $changed) {
    $saved = Join-Path $backup $name
    $target = Join-Path $Root $name
    if (Test-Path -LiteralPath $saved) { try { Copy-Item -LiteralPath $saved -Destination $Root -Recurse -Force } catch { $rollbackFailed = $true } }
  }
  Add-Content -LiteralPath $log -Value "$(Get-Date): Update failed: $failure. Backup: $backup. Rollback incomplete: $rollbackFailed"
  if ($rollbackFailed) { $result.message = 'Update failed and rollback needs attention. The backup and update log are preserved.' }
  else { $result.message = 'Update could not be installed. The previous version and local data were preserved. See the local update log for details.' }
} finally {
  Write-UpdateResult
  if (-not $NoRestart) { Start-Process powershell.exe -ArgumentList @('-NoProfile','-ExecutionPolicy','Bypass','-File', ('"' + (Join-Path $Root 'scripts\launch.ps1') + '"')) -WindowStyle Hidden }
}
