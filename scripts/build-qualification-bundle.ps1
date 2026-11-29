$ErrorActionPreference = 'Stop'
$root = [IO.Path]::GetFullPath((Join-Path $PSScriptRoot '..'))
$source = [IO.File]::ReadAllText((Join-Path $PSScriptRoot 'verify-private-access.ps1'))
$names = @([regex]::Matches($source,"'(?<name>tests/[A-Za-z0-9_.-]+\.(?:js|cjs))'") | ForEach-Object { $_.Groups['name'].Value } | Sort-Object -Unique)
if ($names.Count -lt 10 -or 'tests/memory-integration.test.js' -notin $names -or 'tests/approval-review.test.js' -notin $names) { throw 'Qualification fixture manifest is incomplete.' }
$target = Join-Path $PSScriptRoot 'qualification-tests.zip'
$temp = Join-Path $PSScriptRoot ('.qualification-bundle-' + [guid]::NewGuid().ToString('N') + '.zip')
# Build from the staged Git tree so line endings and contents exactly match
# the release archive. Stage any changed tests before invoking this script.
$tree = (& git -C $root write-tree | Out-String).Trim()
if ($LASTEXITCODE -ne 0 -or $tree -notmatch '^[a-f0-9]{40,64}$') { throw 'Stage the qualification source files in Git first.' }
& git -C $root archive --format=zip "--output=$temp" $tree -- @names
if ($LASTEXITCODE -ne 0) { throw 'Could not package the staged qualification fixtures.' }
Move-Item -LiteralPath $temp -Destination $target -Force
Write-Host "Packaged $($names.Count) qualification fixtures."
