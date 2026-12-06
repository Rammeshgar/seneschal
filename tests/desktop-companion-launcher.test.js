'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const { EventEmitter } = require('node:events');

// Test the production launcher with inert child-process and timer doubles.
// Loading server.js itself would start a real local workspace.
const source = fs.readFileSync(path.join(__dirname, '..', 'server.js'), 'utf8');
const production = source.slice(source.indexOf('function focusWorkspaceWindow('), source.indexOf('function openRunningWorkspace('));

function fixture({ brave = true, throwOnSpawn = false, platform = 'linux' } = {}) {
  const calls = [], timers = [], warnings = [];
  const context = {
    host: '127.0.0.1', publicPort: 4196, workspaceToken: 'fixture-workspace-key',
    installDirectory: 'C:\\Fixture', path: path.win32, process: { platform, env: { LOCALAPPDATA: 'C:\\Fixture\\AppData' } },
    fs: { existsSync: () => brave }, console: { warn: message => warnings.push(message) },
    spawn(executable, args, options) {
      if (throwOnSpawn) throw Error('fixture launch failure');
      const child = new EventEmitter();
      const call = { executable, args: Array.from(args), options: { ...options }, child, unref: false };
      child.unref = () => { call.unref = true; };
      child.kill = () => { call.killed = true; };
      calls.push(call);
      return child;
    },
    setTimeout(callback, ms) {
      const timer = { callback, ms, active: true, unreferenced: false, unref() { this.unreferenced = true; } };
      timers.push(timer);
      return timer;
    },
    clearTimeout(timer) { if (timer) timer.active = false; }
  };
  vm.createContext(context);
  vm.runInContext(production, context);
  return { launch: context.launchWorkspaceBrowser, calls, timers, warnings };
}

test('explicit desktop navigation falls back to a visible Brave window with a fixed destination', async () => {
  const f = fixture();
  for (const [intent, fragment] of [['voice', '#companion=voice'], ['approvals', '#companion=approvals'], ['workspace', '']]) {
    const result = f.launch(intent, { companion: true });
    await Promise.resolve();
    const call = f.calls.at(-1);
    assert.match(call.executable, /\\Brave-Browser\\Application\\brave\.exe$/i);
    assert.deepEqual(call.args, ['--new-window', `http://127.0.0.1:4196/?access=fixture-workspace-key${fragment}`]);
    assert.deepEqual(call.options, { detached: true, stdio: 'ignore', windowsHide: false });
    assert.equal(call.unref, true);
    call.child.emit('spawn');
    assert.equal(await result, true);
    assert.equal(f.timers.at(-1).active, false);
  }
  for (const intent of ['approve', 'https://fixture.invalid', 'voice#injection', null]) assert.equal(await f.launch(intent, { companion: true }), false);
  assert.equal(f.calls.length, 3, 'unrecognized intents cannot spawn a process');
  assert.deepEqual(f.warnings, []);
});

test('Open Seneschal reuses a Windows workspace without launching a browser when the search succeeds', async () => {
  const f = fixture({ platform: 'win32' });
  const result = f.launch('workspace', { companion: true });
  assert.match(f.calls[0].executable, /\\powershell\.exe$/i);
  assert.deepEqual(f.calls[0].args.slice(-3), ['C:\\Fixture\\scripts\\focus-workspace-window.ps1', '-Port', '4196']);
  assert.ok(f.calls[0].args.every(arg => !arg.includes('fixture-workspace-key')));
  f.calls[0].child.emit('exit', 0);
  assert.equal(await result, true);
  assert.equal(f.calls.length, 1);
});

test('a missing workspace or a stalled Windows search falls back once', async () => {
  for (const timeout of [false, true]) {
    const f = fixture({ platform: 'win32' });
    const result = f.launch('workspace', { companion: true });
    if (timeout) { f.timers[0].callback(); assert.equal(f.calls[0].killed, true); }
    else f.calls[0].child.emit('exit', 2);
    await Promise.resolve();
    assert.equal(f.calls.length, 2);
    assert.equal(f.calls[1].args[0], '--new-window');
    f.calls[1].child.emit('spawn');
    assert.equal(await result, true);
  }
});

test('normal launch and default-browser fallback retain existing arguments and hidden console only', async () => {
  const f = fixture();
  const ordinary = f.launch();
  assert.deepEqual(f.calls[0].args, ['http://127.0.0.1:4196/?access=fixture-workspace-key']);
  assert.equal(f.calls[0].options.windowsHide, true);
  f.calls[0].child.emit('spawn');
  assert.equal(await ordinary, true);

  const fallback = fixture({ brave: false });
  const result = fallback.launch('voice', { companion: true });
  assert.equal(fallback.calls[0].executable, 'cmd.exe');
  assert.deepEqual(fallback.calls[0].args, ['/d', '/s', '/c', 'start', '', 'http://127.0.0.1:4196/?access=fixture-workspace-key#companion=voice']);
  assert.deepEqual(fallback.calls[0].options, { detached: true, stdio: 'ignore', windowsHide: true });
  fallback.calls[0].child.emit('spawn');
  assert.equal(fallback.timers[0].active, true, 'the intermediary shell spawn is not the final dispatch result');
  fallback.calls[0].child.emit('exit', 0);
  assert.equal(await result, true);

  const normalFallback = fixture({ brave: false });
  const normalResult = normalFallback.launch();
  normalFallback.calls[0].child.emit('spawn');
  assert.equal(await normalResult, true, 'ordinary launcher still acknowledges spawning the default-browser intermediary');
});

test('launch acknowledgement is bounded and returns false on child error, timeout, or synchronous failure', async () => {
  const failed = fixture();
  const rejected = failed.launch('voice', { companion: true });
  failed.calls[0].child.emit('error', Error('fixture process error'));
  assert.equal(await rejected, false);
  assert.equal(failed.timers[0].active, false);
  assert.equal(failed.warnings.length, 1);
  assert.doesNotMatch(failed.warnings[0], /fixture process error|fixture-workspace-key/);

  const timed = fixture();
  const pending = timed.launch('workspace', { companion: true });
  await Promise.resolve();
  assert.equal(timed.timers[0].ms, 3000);
  assert.equal(timed.timers[0].unreferenced, true);
  timed.timers[0].callback();
  assert.equal(await pending, false);
  timed.calls[0].child.emit('spawn');
  assert.equal(await pending, false, 'a late event never rewrites the settled result');
  assert.equal(timed.warnings.length, 1);

  const thrown = fixture({ throwOnSpawn: true });
  assert.equal(await thrown.launch(), false, 'ordinary callers can safely ignore the nonrejecting promise');
  assert.equal(thrown.warnings.length, 1);

  const shellFailed = fixture({ brave: false });
  const shellResult = shellFailed.launch('voice', { companion: true });
  shellFailed.calls[0].child.emit('spawn');
  shellFailed.calls[0].child.emit('exit', 1);
  assert.equal(await shellResult, false);
  assert.equal(shellFailed.warnings.length, 1);
});
