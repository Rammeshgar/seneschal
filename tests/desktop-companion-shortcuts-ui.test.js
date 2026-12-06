'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const root = path.join(__dirname, '..');
const native = fs.readFileSync(path.join(root, 'scripts', 'desktop-companion.ps1'), 'utf8');
const app = fs.readFileSync(path.join(root, 'app', 'app.js'), 'utf8');
const xaml = native.slice(native.indexOf('[xml]$xaml'), native.indexOf('$window = [Windows.Markup.XamlReader]'));
const nativeIntent = native.slice(native.indexOf('function Write-NavigationIntent('), native.indexOf('function End-PoseTransition'));
const nativeFeedback = native.slice(native.indexOf('function Show-NavigationFeedback('), native.indexOf('function Write-NavigationIntent('));
const nativeVisibility = native.slice(native.indexOf('function Publish-Visibility('), native.indexOf('function Recover-OwnWindow'));
const webIntent = app.slice(app.indexOf('  function consumeDesktopCompanionShortcut()'), app.indexOf('  async function refreshAll('));

test('native companion has named Talk, Review and Open controls, with a pending-only Review state', () => {
  assert.match(xaml, /x:Name="TalkCompanion"[^>]+AutomationProperties.Name="Talk"/);
  assert.match(xaml, /x:Name="ApprovalCompanion"[^>]+IsEnabled="False"[^>]+AutomationProperties.Name="Review approvals"/);
  assert.match(xaml, /x:Name="OpenCompanion"[^>]+AutomationProperties.Name="Open Seneschal"/);
  assert.match(xaml, /ToolTipService.ShowOnDisabled/);
  assert.match(native, /\$approvalButton.IsEnabled = \[bool\]\(\$state -eq 'awaiting-approval' -and -not \$stale\)/);
  assert.match(native, /SetHelpText\(\$approvalButton, \(Get-ShortcutLabel/);
  assert.match(native, /SetName\(\$approvalButton, \(Get-ShortcutLabel 'approvals'\)\)/);
  assert.ok(xaml.indexOf('x:Name="TalkCompanion"') > xaml.indexOf('x:Name="MoveResizeSurface"'));
});

test('native shortcuts write only a fixed one-view marker on click; they do not activate any tools', () => {
  assert.match(native, /\$navigationPath = Join-Path \$lease 'navigation.json'/);
  assert.match(native, /\$navigationPending = Join-Path \$lease 'navigation.pending'/);
  assert.match(nativeIntent, /\$intent -notin @\('approvals','workspace'\)/);
  assert.match(nativeIntent, /\$intent -eq 'approvals' -and \(-not \$approvalButton.IsEnabled -or \$script:displayState -ne 'awaiting-approval' -or \$script:stale\)/);
  assert.match(nativeIntent, /\$json = @\{version=1; intent=\$intent; issuedAt=\$now\} \| ConvertTo-Json -Compress/);
  assert.match(nativeIntent, /MoveFileEx\(\$navigationPending, \$navigationPath, 9\)/);
  assert.doesNotMatch(nativeIntent, /\b(?:Start-Process|Invoke-WebRequest|Invoke-RestMethod)\b/i);
  assert.doesNotMatch(native, /\$talkButton.Add_Click\(\{ Write-NavigationIntent/,'Talk must never launch a browser window');
  assert.match(native, /\$talkButton.Add_Click\(\{ Begin-TalkTurn \}\)/,'Talk starts the native one-turn interaction');
  assert.match(native, /\$approvalButton.Add_Click\(\{ Write-NavigationIntent 'approvals' \}\)/);
  assert.match(native, /\$openButton.Add_Click\(\{ Write-NavigationIntent 'workspace' \}\)/);
  assert.equal((native.match(/Write-NavigationIntent '/g) || []).length, 2, 'only Open and Review produce a navigation intent');
});

test('a desktop click forces actual visibility publication before an atomic navigation request', () => {
  assert.match(nativeVisibility, /Publish-Visibility\(\[switch\]\$Force\)/);
  assert.match(nativeVisibility, /\[SeneschalPassiveWindow\]::IsShown\(\$script:windowHandle\)/);
  assert.match(nativeVisibility, /-not \$Force -and -not \$changed -and \$now - \$script:lastVisibilityAt -lt 2000/);
  const publish = nativeIntent.indexOf('Publish-Visibility -Force');
  const request = nativeIntent.indexOf('MoveFileEx($navigationPending, $navigationPath, 9)');
  assert.ok(publish >= 0 && request > publish);
  assert.match(nativeIntent, /if \(-not \$script:shown -or \$script:lastVisibilityAt -lt \$attemptAt\) \{ Finish-NavigationFeedback 'notVisible'; return \}/);
  assert.match(xaml, /x:Name="TalkCompanion"[^>]+Content="Talk"/);
  assert.match(xaml, /x:Name="HintText"[^>]+TextWrapping="Wrap"[^>]+AutomationProperties.LiveSetting="Polite"/);
});

test('native navigation feedback is bounded, matched to the click, and never claims the window or microphone is active', () => {
  assert.match(native, /\$navigationResultPath = Join-Path \$lease 'navigation-result.json'/);
  assert.match(nativeFeedback, /\$length -le 0 -or \$length -gt 192/);
  assert.match(nativeFeedback, /\$names.Count -ne 4/);
  assert.match(nativeFeedback, /\$value.status -cnotin @\('requested','not-visible','rate-limited','approval-changed','launch-failed','stale'\)/);
  assert.match(nativeFeedback, /\$value.intent -cne \$script:navigationIntent -or \$value.issuedAt -ne \$script:navigationIssuedAt/);
  assert.match(nativeIntent, /\$script:navigationIntent = \$intent[\s\S]*?\$script:navigationIssuedAt = \$now[\s\S]*?Show-NavigationFeedback 'opening'[\s\S]*?\$navigationFeedbackTimer.Start\(\)/);
  assert.match(nativeFeedback, /\$navigationWaitClock.ElapsedMilliseconds -ge 10000[\s\S]*?Finish-NavigationFeedback 'noResponse'/);
  assert.match(nativeFeedback, /function Finish-NavigationFeedback[\s\S]*?\$navigationFeedbackTimer.Stop\(\)[\s\S]*?Show-NavigationFeedback \$key/);
  assert.match(native, /requestedVoice = 'Browser requested\. Choose Talk in Seneschal\.'/);
  assert.match(native, /noResponse = 'Host did not respond\. Try again\.'/);
  assert.doesNotMatch(nativeFeedback, /Write-NavigationIntent|Start-Process|Invoke-WebRequest|Invoke-RestMethod/);
});

function browserFixture({ hash = '#companion=voice', protocol = 'http:', hostname = '127.0.0.1', remote = false,
  minimized = false, approvalPending = false, popoverSupported = true, actualTalkControl = true } = {}) {
  const calls = [];
  const location = { hash, protocol, hostname, pathname: '/', search: '?fixture=1' };
  const element = name => ({ scrollIntoView: () => calls.push(name + ':scroll'), focus: () => calls.push(name + ':focus') });
  let open = false;
  const voicePanel = { matches: selector => { assert.equal(selector, ':popover-open'); return open; } };
  if (popoverSupported) voicePanel.showPopover = () => { open = true; calls.push('popover'); };
  const map = { '#voiceButton': element('voice'), '#voiceOptionsPanel': voicePanel, '#conversationNotices': element('review') };
  const els = { form: { classList: { contains: value => value === 'minimized' && minimized } }, talk: actualTalkControl ? element('talk') : null, permissionDock: { ...element('permission'), hidden: !approvalPending } };
  const state = { fixture: true };
  const history = { state, replaceState(value, title, next) { assert.equal(value, state); calls.push('history:' + next); location.hash = ''; } };
  const context = {
    location, history, document: { body: { classList: { contains: value => value === 'remote-client' && remote } } }, els,
    $: key => map[key], setComposerMinimized: value => calls.push('minimized:' + value),
    revealInspectorSection: key => calls.push('section:' + key), toast: value => calls.push('toast:' + value)
  };
  vm.runInNewContext(webIntent + '\nconsumeDesktopCompanionShortcut();', context);
  return { calls, location, repeat: () => vm.runInNewContext('consumeDesktopCompanionShortcut();', context) };
}

test('voice navigation restores composer and focuses an explicit Talk control exactly once', () => {
  const f = browserFixture({ minimized: true });
  assert.deepEqual(f.calls, ['minimized:false', 'popover', 'talk:scroll', 'talk:focus',
    'toast:Choose Talk to begin. The shortcut did not start your microphone.', 'history:/?fixture=1']);
  assert.equal(f.location.hash, '');
  f.repeat();
  assert.equal(f.calls.length, 6);
  const old = browserFixture({ popoverSupported: false });
  assert.deepEqual(old.calls.slice(0, 2), ['voice:scroll','voice:focus']);
  const pending = browserFixture({ approvalPending: true });
  assert.ok(!pending.calls.includes('popover'));
  assert.deepEqual(pending.calls.slice(0, 2), ['voice:scroll','voice:focus']);
});

test('approval navigation shows the existing pending review region, never a decision button', () => {
  const f = browserFixture({ hash: '#companion=approvals', approvalPending: true });
  assert.deepEqual(f.calls, ['permission:scroll', 'review:focus', 'history:/?fixture=1']);
  const noApproval = browserFixture({ hash: '#companion=approvals' });
  assert.deepEqual(noApproval.calls, ['section:permissions', 'toast:No pending approval is visible here. Open the conversation with the waiting request.', 'history:/?fixture=1']);
  assert.doesNotMatch(webIntent, /\.(?:click|submit|start)\(|replyPermission\(|toggleConversationMode\(|startConversation|mediaDevices|\bfetch\(/);
});

test('remote, malformed or unavailable shortcut targets leave the browser state untouched', () => {
  const cases = [
    { remote: true }, { hostname: 'other.example' }, { hostname: 'localhost' }, { protocol: 'https:' },
    { hash: '#companion=allow' }, { hash: '#companion=voice&approve=true' }, { hash: '#other' }, { actualTalkControl: false }
  ];
  for (const options of cases) assert.deepEqual(browserFixture(options).calls, []);
});

test('desktop hint is consumed only after successful workspace refresh and cannot break refresh recovery', () => {
  const refresh = app.slice(app.indexOf('  async function refreshAll('), app.indexOf('  function bindVoiceControls'));
  assert.match(refresh, /history.replaceState\(\{\}, "", location.pathname \+ location.hash\)/);
  assert.match(refresh, /await refreshDirectoryData\(\);[\s\S]*?await refreshMessages\(\);[\s\S]*?setConnection\("online", "Live"\);[\s\S]*?try \{ consumeDesktopCompanionShortcut\(\); \} catch/);
  assert.equal((app.match(/consumeDesktopCompanionShortcut\(\);/g) || []).length, 1);
});
