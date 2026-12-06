$ErrorActionPreference = 'Stop'
$repoDirectory = [IO.Path]::GetFullPath((Join-Path $PSScriptRoot '..'))
$sourceFiles = @('scripts/private-access-policy.cjs', 'scripts/private-access-gateway.cjs', 'scripts/private-access.cjs', 'scripts/phone-access-control.cjs', 'app/phone-access.js', 'app/phone-access.css', 'app/private-access.css', 'app/private-access.js', 'app/activity.js', 'app/app.js', 'app/index.html', 'server.js', 'tests/private-access.test.js', 'scripts/verify-private-access.ps1', 'scripts/moli-mcp.cjs', 'tests/moli.test.js')
$sourceFiles += @('app/questions.js', 'app/questions.css', 'tests/questions.test.js')
$sourceFiles += @('scripts/activity-server.js', 'tests/activity-startup.test.js')
$sourceFiles += @('scripts/backup-files.cjs', 'scripts/backup-worker.cjs', 'scripts/backup-manager.cjs', 'scripts/backup-opencode.ps1', 'tests/backups.test.js')
$sourceFiles += @('scripts/nvidia-speech.cjs', 'app/nvidia-speech.js', 'app/styles.css', 'tests/nvidia-speech.test.js')
$sourceFiles += @('app/ares.js', 'app/ares-scene.js', 'app/ares.css', 'app/assets/ares/ares.glb', 'app/assets/ares/three.module.js', 'app/assets/ares/GLTFLoader.js', 'app/assets/ares/BufferGeometryUtils.js', 'app/assets/ares/THREE-LICENSE.txt', 'tests/ares.test.js')
$sourceFiles += @('app/assets/ares/ares-atelier.glb')
$sourceFiles += @('app/wallpapers.js', 'app/wallpapers.css', 'app/wallpapers/legacy-worlds.js', 'app/wallpapers/citylight-world.js', 'app/wallpapers/afterlight-worlds.js', 'app/wallpapers/afterlight-engine.js', 'tests/wallpapers-host.test.js')
$sourceFiles += @('tests/wallpapers-host-fixture.cjs', 'tests/original-motion-controls.test.js')
$sourceFiles += @('app/pairing.js')
$sourceFiles += @('app/workspace-controls.js','app/workspace-controls.css')
$sourceFiles += @('scripts/desktop-companion.cjs','scripts/desktop-companion.ps1','scripts/desktop-companion-assets/manifest.json','tests/desktop-companion.test.js','tests/header-desktop-companion.test.js')
$sourceFiles += @('tests/desktop-companion-shortcuts.test.js','tests/desktop-companion-shortcuts-ui.test.js')
$sourceFiles += @('tests/desktop-companion-launcher.test.js')
$sourceFiles += @('scripts/focus-workspace-window.ps1')
$sourceFiles += @('scripts/desktop-talk.cjs','scripts/desktop-companion-talk.cs','tests/desktop-talk-app.test.js','tests/desktop-talk.test.js')
$sourceFiles += @('scripts/desktop-companion-assets/speaking-mouth.png')
$sourceFiles += @('tests/desktop-companion-talk-native.test.js')
$sourceFiles += @(@('idle','working','reading','researching','building','planning','using-tools','tool-finished','awaiting-approval','awaiting-answer','turn-ended','error','retrying','reconnecting','listening','speaking','preparing-voice','thinking','mic-muted') | ForEach-Object { "scripts/desktop-companion-assets/$_.png" })
$sourceFiles += @('app/workspace-layout.js', 'app/workspace-layout.css', 'app/guide.js', 'app/appearance.js', 'app/extensions-schema.js', 'app/creator.js', 'app/creator.css', 'scripts/extensions-manager.cjs', 'tests/extensions.test.js')
$sourceFiles += @('scripts/local-settings.cjs', 'scripts/opencode-location.cjs', 'scripts/project-desk-feed.cjs', 'scripts/project-desk-usage.cjs')
$sourceFiles += @('app/approval-review.js','app/approval-review.css','app/memory.js','app/memory.css','scripts/memory-store.cjs','scripts/memory-integration.cjs','tests/approval-review.test.js','tests/memory-store.test.js','tests/memory-integration.test.js')
$sourceFiles += @('tests/approval-policy-display.test.js')
$sourceFiles += @('scripts/unattended-documents.cjs','app/unattended-documents.js','app/unattended-documents.css','tests/unattended-documents.test.js','tests/unattended-route.test.js','tests/unattended-ui.test.js')
$sourceFiles += @('scripts/task-reference-scope.cjs','app/task-reference-scope.js','app/task-reference-scope.css','tests/task-reference-scope.test.js','tests/task-reference-route.test.js','tests/task-reference-ui.test.js')
$sourceFiles += @('scripts/qualification-tests.zip')
$image = 'node:22-bookworm-slim'
$dockerPath = (Get-Command docker.exe -ErrorAction Stop).Source
$containerId = $null
$clientProcess = $null

function Assert-RegularFile([string] $filePath) {
  $item = Get-Item -LiteralPath $filePath -Force
  if ($item.PSIsContainer -or ($item.Attributes -band [IO.FileAttributes]::ReparsePoint)) { throw 'Verification requires ordinary source files, not links.' }
  if ($filePath.Contains('"') -or $filePath.Contains("`n") -or $filePath.Contains(',')) { throw 'Unsupported source path for an isolated mount.' }
}

function Restore-PackagedQualificationTests {
  # Older update scripts copied scripts/ but not tests/. The verified release
  # carries the exact fixture set inside scripts/ so upgrades from those builds
  # still have the required files. Never overwrite a developer's Git checkout.
  if (Test-Path -LiteralPath (Join-Path $repoDirectory '.git')) { return }
  $bundle = Join-Path $repoDirectory 'scripts\qualification-tests.zip'
  Assert-RegularFile $bundle
  if ((Get-Item -LiteralPath $bundle).Length -gt 5MB) { throw 'Unexpected qualification fixture bundle size.' }
  $testDirectory = Join-Path $repoDirectory 'tests'
  if (-not (Test-Path -LiteralPath $testDirectory)) { New-Item -ItemType Directory -Path $testDirectory | Out-Null }
  $testFolder = Get-Item -LiteralPath $testDirectory -Force
  if (-not $testFolder.PSIsContainer -or ($testFolder.Attributes -band [IO.FileAttributes]::ReparsePoint)) { throw 'Qualification tests require an ordinary local folder.' }
  Add-Type -AssemblyName System.IO.Compression.FileSystem
  $zip = [IO.Compression.ZipFile]::OpenRead($bundle)
  try {
    $backup = $null
    foreach ($name in @($sourceFiles | Where-Object { $_ -match '^tests/[A-Za-z0-9_.-]+$' })) {
      $entry = $zip.GetEntry($name)
      if (-not $entry -or $entry.Length -gt 2MB) { throw "Missing or oversized bundled fixture: $name" }
      $target = Join-Path $repoDirectory $name
      $temp = Join-Path $testDirectory ('.qualification-' + [guid]::NewGuid().ToString('N') + '.tmp')
      try {
        [IO.Compression.ZipFileExtensions]::ExtractToFile($entry,$temp,$false)
        $existing = Get-Item -LiteralPath $target -Force -ErrorAction SilentlyContinue
        if ($existing) {
          Assert-RegularFile $target
          if ((Get-FileHash -LiteralPath $target).Hash -eq (Get-FileHash -LiteralPath $temp).Hash) { continue }
          if (-not $backup) {
            $data = Join-Path $repoDirectory 'data'
            New-Item -ItemType Directory -Force -Path $data | Out-Null
            if ((Get-Item -LiteralPath $data).Attributes -band [IO.FileAttributes]::ReparsePoint) { throw 'Qualification backup directory cannot be a link.' }
            $backup = Join-Path $data ('qualification-fixture-backup-' + [guid]::NewGuid().ToString('N'))
            New-Item -ItemType Directory -Path $backup | Out-Null
          }
          Copy-Item -LiteralPath $target -Destination (Join-Path $backup ([IO.Path]::GetFileName($target)))
        }
        Move-Item -LiteralPath $temp -Destination $target -Force
      } finally {
        if (Test-Path -LiteralPath $temp) { Remove-Item -LiteralPath $temp -Force }
      }
    }
  } finally { $zip.Dispose() }
  if ($backup) { Write-Host 'Updated packaged qualification fixtures; previous fixture files retained in local data.' }
}

try {
  # Never pull an image or start Docker Desktop as a side effect of verification.
  $null = & $dockerPath version --format '{{.Server.Version}}'
  if ($LASTEXITCODE -ne 0) { throw 'Docker is not running or this session cannot access it. Open Docker Desktop, then retry.' }
  $null = & $dockerPath image inspect $image --format '{{.Id}}'
  if ($LASTEXITCODE -ne 0) { throw 'The required official Node image is not installed. No download was attempted. Arrange a trusted image before retrying.' }
  Restore-PackagedQualificationTests
  $containerName = 'seneschal-private-check-' + [Guid]::NewGuid().ToString('N')
  $initialHashes = @{}
  $arguments = @('create', '--pull=never', '--name', $containerName, '--label', 'seneschal.private-check=true', '--user=65534:65534', '--network=none', '--read-only', '--cap-drop=ALL', '--security-opt=no-new-privileges', '--memory=256m', '--memory-swap=256m', '--cpus=1', '--pids-limit=64', '--ulimit', 'nofile=64:64', '--ulimit', 'fsize=1048576:1048576', '--log-driver=none', '--tmpfs', '/scratch:rw,noexec,nosuid,nodev,size=16m,mode=1777', '--workdir', '/scratch')
  foreach ($name in $sourceFiles) {
    $absolute = [IO.Path]::GetFullPath((Join-Path $repoDirectory $name))
    Assert-RegularFile $absolute
    $initialHashes[$name] = (Get-FileHash -LiteralPath $absolute -Algorithm SHA256).Hash.ToLowerInvariant()
    $arguments += @('--mount', "type=bind,source=$absolute,target=/code/$name,readonly")
  }
  # Only these new files are mounted. No real data, project folder, credentials, or Docker socket.
  # PID 1 is a trusted image watchdog: its exit tears down the entire process namespace.
  $arguments += @('--entrypoint=/usr/bin/timeout', $image, '--signal=KILL', '55s', 'env', '-i', 'PATH=/usr/local/bin:/usr/bin:/bin', 'HOME=/scratch', 'TMPDIR=/scratch', 'XDG_CACHE_HOME=/scratch', 'node', '--test', '--test-reporter=spec', '/code/tests/private-access.test.js', '/code/tests/moli.test.js', '/code/tests/questions.test.js', '/code/tests/activity-startup.test.js', '/code/tests/backups.test.js', '/code/tests/nvidia-speech.test.js', '/code/tests/ares.test.js', '/code/tests/wallpapers-host.test.js', '/code/tests/original-motion-controls.test.js', '/code/tests/extensions.test.js','/code/tests/approval-review.test.js','/code/tests/memory-store.test.js','/code/tests/memory-integration.test.js','/code/tests/desktop-companion.test.js','/code/tests/header-desktop-companion.test.js','/code/tests/approval-policy-display.test.js','/code/tests/unattended-documents.test.js','/code/tests/unattended-route.test.js','/code/tests/unattended-ui.test.js','/code/tests/task-reference-scope.test.js','/code/tests/task-reference-route.test.js','/code/tests/task-reference-ui.test.js')
  $arguments += @('/code/tests/desktop-companion-shortcuts.test.js','/code/tests/desktop-companion-shortcuts-ui.test.js')
  $arguments += @('/code/tests/desktop-companion-launcher.test.js')
  $arguments += @('/code/tests/desktop-talk-app.test.js','/code/tests/desktop-talk.test.js')
  $arguments += @('/code/tests/desktop-companion-talk-native.test.js')
  $created = & $dockerPath @arguments
  if ($LASTEXITCODE -ne 0 -or $created -notmatch '^[a-f0-9]{64}$') { throw 'Isolated fixture container could not be created.' }
  $containerId = $created.Trim()
  $priorProofPath = Join-Path $repoDirectory 'data/private-access-qualification.json'
  if (Test-Path -LiteralPath $priorProofPath) {
    Assert-RegularFile $priorProofPath
    if ((Get-Item -LiteralPath (Split-Path $priorProofPath -Parent)).Attributes -band [IO.FileAttributes]::ReparsePoint) { throw 'Qualification output directory cannot be a link.' }
    $proofBackupPath = $priorProofPath + '.before-' + [Guid]::NewGuid().ToString('N')
    Move-Item -LiteralPath $priorProofPath -Destination $proofBackupPath
    Write-Host 'Previous qualification retained as a local .before-* backup; this run must pass to qualify access again.'
  }
  $info = New-Object Diagnostics.ProcessStartInfo
  $info.FileName = $dockerPath
  $info.Arguments = 'start --attach ' + $containerId
  $info.UseShellExecute = $false
  $info.CreateNoWindow = $true
  $info.WindowStyle = [Diagnostics.ProcessWindowStyle]::Hidden
  $info.RedirectStandardOutput = $true
  $info.RedirectStandardError = $true
  $clientProcess = New-Object Diagnostics.Process
  $clientProcess.StartInfo = $info
  $null = $clientProcess.Start()
  $outBuffer = New-Object char[] 4096
  $errBuffer = New-Object char[] 4096
  $outTask = $clientProcess.StandardOutput.ReadAsync($outBuffer, 0, $outBuffer.Length)
  $errTask = $clientProcess.StandardError.ReadAsync($errBuffer, 0, $errBuffer.Length)
  $output = New-Object Text.StringBuilder
  $watch = [Diagnostics.Stopwatch]::StartNew()
  while ($null -ne $outTask -or $null -ne $errTask -or -not $clientProcess.HasExited) {
    if ($watch.ElapsedMilliseconds -gt 60000) { throw 'Fixture verification exceeded its 60-second limit.' }
    if ($null -ne $outTask -and $outTask.IsCompleted) {
      $count = $outTask.GetAwaiter().GetResult()
      if ($count -eq 0) { $outTask = $null } else { $null = $output.Append($outBuffer, 0, $count); $outTask = $clientProcess.StandardOutput.ReadAsync($outBuffer, 0, $outBuffer.Length) }
    }
    if ($null -ne $errTask -and $errTask.IsCompleted) {
      $count = $errTask.GetAwaiter().GetResult()
      if ($count -eq 0) { $errTask = $null } else { $null = $output.Append($errBuffer, 0, $count); $errTask = $clientProcess.StandardError.ReadAsync($errBuffer, 0, $errBuffer.Length) }
    }
    if ($output.Length -gt 65536) { throw 'Fixture output exceeded its 64 KiB limit.' }
    Start-Sleep -Milliseconds 50
  }
  $clientProcess.WaitForExit()
  $containerExit = & $dockerPath inspect --format '{{.State.ExitCode}}' $containerId
  if ($LASTEXITCODE -ne 0 -or $clientProcess.ExitCode -ne 0 -or $containerExit -ne '0' -or $output.ToString() -notmatch '(?m)^.*\bfail 0\s*$') { Write-Host $output.ToString(); throw 'Fixture checks failed. Private access remains unqualified.' }
  $hashes = @{}
  foreach ($name in $sourceFiles) {
    $hashes[$name] = (Get-FileHash -LiteralPath (Join-Path $repoDirectory $name) -Algorithm SHA256).Hash.ToLowerInvariant()
    if ($hashes[$name] -ne $initialHashes[$name]) { throw 'Source changed during verification. No qualification record was written; retry on stable files.' }
  }
  $dataDirectory = Join-Path $repoDirectory 'data'
  if (-not (Test-Path -LiteralPath $dataDirectory)) { $null = New-Item -ItemType Directory -Path $dataDirectory }
  if ((Get-Item -LiteralPath $dataDirectory).Attributes -band [IO.FileAttributes]::ReparsePoint) { throw 'Qualification output directory cannot be a link.' }
  $proofPath = Join-Path $dataDirectory 'private-access-qualification.json'
  if (Test-Path -LiteralPath $proofPath) { Assert-RegularFile $proofPath }
  $proof = @{ version = 1; result = 'passed'; environment = 'docker-network-none-readonly'; checkedAt = [DateTime]::UtcNow.ToString('o'); hashes = $hashes }
  [IO.File]::WriteAllText($proofPath, ($proof | ConvertTo-Json -Depth 4), (New-Object Text.UTF8Encoding $false))
  Write-Host $output.ToString()
  Write-Host 'Synthetic checks passed. This does not claim actual phone, voice, engine-approval or recovery qualification.'
} finally {
  if ($containerId) { $null = & $dockerPath rm --force $containerId }
  if ($clientProcess) { if (-not $clientProcess.HasExited) { $clientProcess.Kill() }; $clientProcess.Dispose() }
}
