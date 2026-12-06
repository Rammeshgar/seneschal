'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { execFileSync } = require('node:child_process');

const root = path.join(__dirname, '..');
const nativeFile = path.join(root, 'scripts', 'desktop-companion.ps1');
const helperFile = path.join(root, 'scripts', 'desktop-companion-talk.cs');
const native = fs.readFileSync(nativeFile,'utf8');
const helper = fs.readFileSync(helperFile,'utf8');
const part = (start,end) => native.slice(native.indexOf(start),native.indexOf(end,native.indexOf(start)+start.length));

test('desktop Talk starts a single native turn; opening/review are separate navigation actions', () => {
  assert.match(native,/x:Name="TalkCompanion"[^>]+Content="Talk"/);
  assert.match(native,/\$talkButton\.Add_Click\(\{ Begin-TalkTurn \}\)/);
  assert.doesNotMatch(native,/\$talkButton\.Add_Click\(\{ Write-NavigationIntent/);
  assert.match(native,/\$openButton\.Add_Click\(\{ Write-NavigationIntent 'workspace' \}\)/);
  assert.match(native,/\$approvalButton\.Add_Click\(\{ Write-NavigationIntent 'approvals' \}\)/);
  const start = part('function Begin-TalkTurn {','function Update-TalkFeedback {');
  assert.match(start,/if \(\$script:talkId\) \{ Stop-TalkTurn 'stopped'; return \}/);
  assert.match(start,/\[SeneschalPassiveWindow\]::IsShown\(\$script:windowHandle\)/);
  assert.match(start,/Write-TalkCommand 'start'/);
  assert.doesNotMatch(start,/SeneschalDesktop(?:Dictation|WaveCapture)|Write-NavigationIntent|Start-Process/);
});

test('native recording waits for exact correlated host acceptance; playback is one turn and never relistens', () => {
  const reader = part('function Read-TalkState {','function Write-TalkBytesAtomically');
  assert.match(reader,/\$value\.id -cne \$script:talkId/);
  assert.match(reader,/\$value\.stage -cnotin @\('listening','processing','speaking','completed','error','cancelled'\)/);
  assert.match(reader,/\$value\.provider -cnotin @\('windows','nvidia'\)/);
  const updater = part('function Update-TalkFeedback {',"$talkTimer.Add_Tick");
  assert.match(updater,/\$state\.stage -eq 'listening' -and \$script:talkPhase -eq 'preparing'/);
  assert.match(updater,/if \(\$script:talkProvider -eq 'windows'\) \{ \$script:talkCapture = \[SeneschalDesktopDictation\]::new/);
  assert.match(updater,/\[SeneschalDesktopWaveCapture\]::new\(\)/);
  assert.match(updater,/\$state\.stage -eq 'speaking' -and \$script:talkPhase -eq 'submitted'/);
  assert.match(updater,/Write-TalkCommand 'done'; \$script:talkPhase='finishing'/);
  assert.doesNotMatch(updater,/Begin-TalkTurn|Write-TalkCommand 'start'/);
  assert.match(native,/Add_IsVisibleChanged\(\{ if \(-not \$window\.IsVisible\) \{ End-CompanionGeometry; Stop-TalkTurn 'stopped' \} \}\)/);
  assert.match(native,/\$window\.Add_Closed\(\{[\s\S]*?Dispose-TalkAudio[\s\S]*?Remove-TalkArtifacts \$script:talkLastId -Closing/);
});

test('native capture is bounded local dictation or explicit NVIDIA PCM, with no autonomous capture or networking', () => {
  assert.match(helper,/SpeechRecognitionEngine\.InstalledRecognizers\(\)/);
  assert.match(helper,/RecognizeAsync\(RecognizeMode\.Single\)/);
  assert.match(helper,/ElapsedMilliseconds\s*>=\s*20000/);
  assert.match(helper,/MaxBytes = 640000/);
  assert.match(helper,/channels=1, samples=16000, average=32000, align=2, bits=16/);
  assert.match(helper,/waveInReset\(handle\)/);
  assert.match(helper,/SpeakAsyncCancelAll\(\)/);
  assert.match(helper,/player\.Stop\(\)/);
  assert.doesNotMatch(helper,/HttpClient|WebRequest|Process\.Start|RecognizeMode\.Multiple|SpeakSsml/);
  assert.match(native,/\$wave\.Length -gt 640044/);
  assert.match(native,/Join-Path \$lease \('talk-' \+ \$script:talkId \+ '-reply\.wav'\)/);
  assert.match(native,/\[IO\.FileMode\]::CreateNew/);
});

test('Windows native audio helper compiles and validates PCM without contacting any hardware', {skip:process.platform!=='win32'}, () => {
  const quote = value => `'${value.replace(/'/g,"''")}'`;
  const powershell = path.join(process.env.SystemRoot || 'C:\\Windows','System32','WindowsPowerShell','v1.0','powershell.exe');
  const program = `
    $ErrorActionPreference='Stop'; Add-Type -AssemblyName System.Speech;
    $speech=[System.Speech.Recognition.SpeechRecognitionEngine].Assembly.Location;
    Add-Type -Path ${quote(helperFile)} -ReferencedAssemblies @('System.dll','System.Core.dll',$speech);
    $mem=[IO.MemoryStream]::new(); $writer=[IO.BinaryWriter]::new($mem);
    $writer.Write([byte[]]@(82,73,70,70));$writer.Write([int]32036);$writer.Write([byte[]]@(87,65,86,69,102,109,116,32));
    $writer.Write([int]16);$writer.Write([uint16]1);$writer.Write([uint16]1);$writer.Write([int]16000);$writer.Write([int]32000);$writer.Write([uint16]2);$writer.Write([uint16]16);
    $writer.Write([byte[]]@(100,97,116,97));$writer.Write([int]32000);$writer.Write([byte[]]::new(32000));
    $wave=$mem.ToArray();$writer.Dispose();$duration=[SeneschalDesktopSpeechPlayback]::WaveDuration($wave);
    $silent=[SeneschalDesktopSpeechPlayback]::WaveMotion($wave);
    for($i=44+1280;$i -lt 44+2560;$i+=2){$wave[$i+1]=32};
    $motion=[SeneschalDesktopSpeechPlayback]::WaveMotion($wave);
    $wave[20]=2;$rejected=$false;try{[void][SeneschalDesktopSpeechPlayback]::WaveDuration($wave)}catch{$rejected=$true};
    @{duration=$duration;rejected=$rejected;frames=$silent.Count;motion=@($motion[0],$motion[1],$motion[2]);silentPeak=($silent|Measure-Object -Maximum).Maximum}|ConvertTo-Json -Compress
  `;
  const outcome = JSON.parse(execFileSync(powershell,['-NoProfile','-NonInteractive','-Command',program],{encoding:'utf8',timeout:20000,windowsHide:true}));
  assert.equal(outcome.duration,1150);assert.equal(outcome.rejected,true);
  assert.equal(outcome.frames,25);assert.equal(outcome.silentPeak,0);
  assert.deepEqual(outcome.motion,[0,1,0]);
});
