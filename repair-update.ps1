[CmdletBinding()]
param([string]$InstallDirectory = (Join-Path $env:LOCALAPPDATA 'Seneschal'), [switch]$Interactive, [switch]$ConfirmRepair)
$ErrorActionPreference = 'Stop'
$source = $PSScriptRoot
if ($Interactive) {
  Write-Host 'Seneschal - repair an existing installation without reinstalling Node, WSL or OpenCode.' -ForegroundColor Cyan
  $choice = Read-Host "Existing Seneschal installation folder [$InstallDirectory]"
  if ($choice) { $InstallDirectory = $choice.Trim().Trim('"') }
}
$root = [IO.Path]::GetFullPath($InstallDirectory).TrimEnd('\','/')
if ($root -ieq $source -or $source.StartsWith(($root+'\'),[StringComparison]::OrdinalIgnoreCase)) { throw 'Extract the new release into a separate folder, outside the installed application.' }
if (-not (Test-Path -LiteralPath (Join-Path $root 'server.js') -PathType Leaf)) { throw 'Select the existing Seneschal application folder (the folder containing server.js).' }
$old = Get-Content -Raw -LiteralPath (Join-Path $root 'package.json') | ConvertFrom-Json
$new = Get-Content -Raw -LiteralPath (Join-Path $source 'package.json') | ConvertFrom-Json
if ($old.name -ne 'seneschal-ai' -or $new.name -ne 'seneschal-ai') { throw 'Not a Seneschal installation or release.' }
if ($Interactive) {
  Write-Host "Repair $($old.version) to $($new.version) in $root."
  Write-Host 'Finish active tasks first. The verified Seneschal Windows host may be stopped; local data, WSL and OpenCode configuration stay unchanged.'
  $ConfirmRepair = (Read-Host 'Type REPAIR to continue') -ceq 'REPAIR'
}
if (-not $ConfirmRepair) { throw 'Repair was not confirmed. Nothing changed.' }
. (Join-Path $source 'scripts\restart-seneschal.ps1')
$hostProcess = Get-SeneschalHost $root
if ($hostProcess) { Stop-SeneschalHost $hostProcess }
if (Get-SeneschalHost $root) { throw 'Seneschal is still running. Nothing was installed.' }
$data = Join-Path $root 'data'
New-Item -ItemType Directory -Force -Path $data | Out-Null
$stage = Join-Path $data ('update-repair-' + [guid]::NewGuid().ToString('N'))
New-Item -ItemType Directory -Path $stage | Out-Null
$archive = Join-Path $stage 'release.zip'
# Package only release-managed data, never the user's existing settings or histories.
Add-Type -AssemblyName System.IO.Compression.FileSystem
$bundle = Join-Path $stage 'repair-source'
New-Item -ItemType Directory -Path $bundle | Out-Null
foreach ($name in @('server.js','package.json','app','scripts','extensions','docs','tests','README.md','CHANGELOG.md','LICENSE','NOTICE.md','SECURITY.md','install.cmd','install.ps1','uninstall.ps1')) {
  $from = Join-Path $source $name
  if (Test-Path -LiteralPath $from) { Copy-Item -LiteralPath $from -Destination (Join-Path $bundle $name) -Recurse }
}
[IO.Compression.ZipFile]::CreateFromDirectory($bundle,$archive)
& (Join-Path $source 'scripts\apply-update.ps1') -Root $root -Archive $archive -ExpectedVersion ('v'+$new.version) -NoRestart
$result = Get-Content -Raw -LiteralPath (Join-Path $data 'update-result.json') | ConvertFrom-Json
if ($result.state -ne 'installed') { throw $result.message }
Write-Host 'Repair completed. Open your existing Seneschal desktop shortcut. Future updates can be installed from Settings.' -ForegroundColor Green
