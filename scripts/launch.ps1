$ErrorActionPreference = 'Stop'

$root = Split-Path -Parent $PSScriptRoot
$data = Join-Path $root 'data'
$log = Join-Path $data 'launcher.log'
$runLog = Join-Path $data "launcher-$PID.log"
New-Item -ItemType Directory -Force -Path $data | Out-Null
Add-Content -Encoding utf8 -LiteralPath $log -Value "[$(Get-Date -Format 'yyyy-MM-dd HH:mm:ss')] Starting Seneschal (launcher $PID)"

try {
  $reaInstaller = Join-Path $PSScriptRoot 'install-rea-skill.ps1'
  if (Test-Path -LiteralPath $reaInstaller) {
    try { & $reaInstaller -InstallDirectory $root *>> $runLog }
    catch { Add-Content -Encoding utf8 -LiteralPath $runLog -Value "REA skill installation deferred: $($_.Exception.Message)" }
  }
  # Keep this launcher alive while Node exits for an update. A one-run
  # token prevents a stale request from a previous launcher being applied.
  while ($true) {
    $setup = Join-Path $PSScriptRoot 'setup-prerequisites.ps1'
    if (Test-Path -LiteralPath $setup) {
      . $setup
      $settings = Read-SeneschalSettings $root
      $node = Resolve-SeneschalNode $settings.nodeExecutable
    } else {
      $node = (Get-Command node.exe -CommandType Application -ErrorAction Stop | Select-Object -First 1).Source
    }
    $token = [guid]::NewGuid().ToString('N')
    $env:SENESCHAL_UPDATE_LAUNCHER_TOKEN = $token
    Push-Location $root
    try {
      # PowerShell 5.1 treats native stderr warnings as errors; use the exit code.
      $ErrorActionPreference = 'Continue'
      try {
        & $node (Join-Path $root 'server.js') *>> $runLog
        $exitCode = $LASTEXITCODE
      } finally { $ErrorActionPreference = 'Stop' }
    } finally { Pop-Location }
    if ($exitCode -ne 0) { throw "Seneschal exited with code $exitCode." }
    $requestFile = Join-Path $data 'update-request.json'
    if (-not (Test-Path -LiteralPath $requestFile -PathType Leaf)) { break }
    try { $request = Get-Content -Raw -LiteralPath $requestFile | ConvertFrom-Json } catch { break }
    if ($request.schema -ne 1 -or $request.token -cne $token) { break }
    $archive = [IO.Path]::GetFullPath([string]$request.archive)
    if (-not $archive.StartsWith(($root + '\data\update-'), [StringComparison]::OrdinalIgnoreCase) -or [IO.Path]::GetFileName($archive) -ne 'release.zip') { throw 'Invalid update staging path.' }
    $stage = Split-Path -Parent $archive
    Move-Item -LiteralPath $requestFile -Destination (Join-Path $stage 'accepted-request.json')
    Add-Content -Encoding utf8 -LiteralPath $log -Value "[$(Get-Date -Format 'yyyy-MM-dd HH:mm:ss')] Applying verified update $($request.target)"
    & (Join-Path $PSScriptRoot 'apply-update.ps1') -Root $root -Archive $archive -ServerPID 0 -ExpectedVersion ([string]$request.target) -ExpectedSha256 ([string]$request.sha256) -NoRestart
    # Start the service again even when the installer rolled back. The UI
    # reads the durable result and confirms the actually running version.
  }
} catch {
  Add-Content -Encoding utf8 -LiteralPath $runLog -Value $_.Exception.Message
  Add-Content -Encoding utf8 -LiteralPath $log -Value "[$(Get-Date -Format 'yyyy-MM-dd HH:mm:ss')] Launch failed; see $runLog"
  Add-Type -AssemblyName PresentationFramework
  $started = (Test-Path -LiteralPath $runLog) -and (Select-String -LiteralPath $runLog -Pattern 'Seneschal: http' -Quiet)
  $failureTitle = if ($started) { 'Seneschal stopped unexpectedly' } else { 'Seneschal could not start' }
  [System.Windows.MessageBox]::Show(
    "$failureTitle. Details were saved to $runLog",
    $failureTitle
  ) | Out-Null
  exit 1
}
