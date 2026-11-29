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
  . (Join-Path $PSScriptRoot 'setup-prerequisites.ps1')
  $settings = Read-SeneschalSettings $root
  $node = Resolve-SeneschalNode $settings.nodeExecutable
  Push-Location $root
  try {
    # PowerShell 5.1 treats native stderr warnings as errors; use the exit code.
    $ErrorActionPreference = 'Continue'
    try {
      & $node (Join-Path $root 'server.js') *>> $runLog
      $exitCode = $LASTEXITCODE
    } finally { $ErrorActionPreference = 'Stop' }
  } finally {
    Pop-Location
  }
  if ($exitCode -ne 0) { throw "Seneschal exited with code $exitCode." }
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
