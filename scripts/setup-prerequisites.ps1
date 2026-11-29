function Resolve-SeneschalNode([string]$Location) {
  if (-not $Location) {
    $command = Get-Command node.exe -CommandType Application -ErrorAction SilentlyContinue | Select-Object -First 1
    if ($command) { $Location = $command.Source }
    else {
      $standard = Join-Path $env:ProgramFiles 'nodejs\node.exe'
      if (Test-Path -LiteralPath $standard -PathType Leaf) { $Location = $standard }
    }
  }
  if (-not $Location) { throw 'Node.js 20 or newer is required on Windows: https://nodejs.org/' }
  $Location = $Location.Trim().Trim('"')
  if (Test-Path -LiteralPath $Location -PathType Container) { $Location = Join-Path $Location 'node.exe' }
  if (-not (Test-Path -LiteralPath $Location -PathType Leaf) -or [IO.Path]::GetFileName($Location) -ine 'node.exe') {
    throw 'Select the Windows node.exe file or its containing folder.'
  }
  $resolved = (Get-Item -LiteralPath $Location).FullName
  $version = (& $resolved --version | Out-String).Trim()
  if ($LASTEXITCODE -ne 0 -or $version -notmatch '^v([0-9]+)\.' -or [int]$Matches[1] -lt 20) {
    throw 'The selected executable must be Node.js version 20 or newer.'
  }
  return $resolved
}

function Read-SeneschalSettings([string]$Root) {
  $file = Join-Path $Root 'data\settings.json'
  if (Test-Path -LiteralPath $file) {
    try { return ([IO.File]::ReadAllText($file) | ConvertFrom-Json) } catch { return $null }
  }
  return $null
}

function Read-SeneschalLocation([string]$Label, [string]$Default, [string]$Hint, [string]$BrowseRoot, [string]$Filter) {
  Write-Host $Hint -ForegroundColor DarkCyan
  $value = Read-Host "$Label [$Default] (browse / q to cancel)"
  if ($value -eq 'q') { throw 'Setup canceled before installing Seneschal.' }
  if ($value -eq 'browse') {
    Add-Type -AssemblyName System.Windows.Forms
    $dialog = New-Object System.Windows.Forms.OpenFileDialog
    try {
      $dialog.Title = $Label
      $dialog.Filter = $Filter
      $dialog.InitialDirectory = $BrowseRoot
      if ($dialog.ShowDialog() -eq 'OK') { return $dialog.FileName }
    } finally { $dialog.Dispose() }
    return $Default
  }
  if ([string]::IsNullOrWhiteSpace($value)) { return $Default }
  return $value.Trim().Trim('"')
}

function Convert-SeneschalOpenCodePath([string]$Location, [string]$Distribution) {
  $Location = $Location.Trim().Trim('"')
  foreach ($prefix in @("\\wsl.localhost\$Distribution\", ('\\wsl$\' + $Distribution + '\'))) {
    if ($Location.StartsWith($prefix, [StringComparison]::OrdinalIgnoreCase)) {
      $Location = '/' + $Location.Substring($prefix.Length).Replace('\', '/')
      break
    }
  }
  if ($Location.StartsWith('/') -and $Location -notmatch '[\x00-\x1f]') { return $Location.TrimEnd('/') }
  throw "Select OpenCode inside $Distribution using its Linux path, e.g. /home/user/.opencode/bin/opencode."
}
