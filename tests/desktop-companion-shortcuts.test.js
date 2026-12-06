'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { EventEmitter } = require('node:events');
const { createDesktopCompanion, parseCommand } = require('../scripts/desktop-companion.cjs');
const { allowedRoute } = require('../scripts/private-access-policy.cjs');

const wait = ms => new Promise(resolve => setTimeout(resolve, ms));

function fixture(t, launchResult = () => undefined) {
  const folder = fs.mkdtempSync(path.join(os.tmpdir(), 'companion-navigation-unit-'));
  const assets = path.join(folder, 'assets');
  fs.mkdirSync(assets);
  const locations = { script: path.join(folder, 'helper.ps1'), executable: path.join(folder, 'helper.exe'), assets };
  for (const file of [locations.script, locations.executable, path.join(assets, 'manifest.json')]) fs.writeFileSync(file, 'fixture');
  let timeOffset = 0, directory;
  const opened = [];
  const now = () => Date.now() + timeOffset;
  const visibility = visible => fs.writeFileSync(path.join(directory, 'visibility.json'), JSON.stringify({ version: 1, visible, issuedAt: Date.now() }));
  const controller = createDesktopCompanion({
    root: folder, dataDirectory: folder, platform: 'win32', locations, now,
    startupTimeout: 2000, openWorkspace: intent => { opened.push(intent); return launchResult(intent); },
    launch(executable, args) {
      const child = new EventEmitter();
      child.killed = false; child.exitCode = null;
      child.kill = () => { child.killed = true; child.exitCode = 0; child.emit('exit', 0); };
      directory = args[args.indexOf('-LeaseDirectory') + 1];
      setTimeout(() => {
        if (child.killed) return;
        const status = JSON.parse(fs.readFileSync(path.join(directory, 'status.json')));
        visibility(!status.workspaceFocused);
        fs.writeFileSync(path.join(directory, 'ready.txt'), 'display-ready-v1');
      }, 20);
      return child;
    }
  });
  t.after(() => { controller.dispose(); fs.rmSync(folder, { recursive: true, force: true }); });
  const marker = () => path.join(directory, 'navigation.json');
  const resultFile = () => path.join(directory, 'navigation-result.json');
  const readResult = () => { try { return JSON.parse(fs.readFileSync(resultFile(), 'utf8')); } catch { return null; } };
  const write = data => {
    const pending = path.join(directory, 'navigation.pending');
    fs.writeFileSync(pending, typeof data === 'string' ? data : JSON.stringify(data));
    fs.renameSync(pending, marker());
  };
  const consumed = async () => {
    const deadline = Date.now() + 2500;
    while (fs.existsSync(marker()) && Date.now() < deadline) await wait(25);
    assert.equal(fs.existsSync(marker()), false, 'one-shot marker should be removed');
  };
  const intent = (value, issuedAt = now()) => ({ version: 1, intent: value, issuedAt });
  const result = async (record, status) => {
    const expected = { version: 1, intent: record.intent, issuedAt: record.issuedAt, status };
    const deadline = Date.now() + 6000;
    let response;
    do {
      response = readResult();
      if (response?.intent === expected.intent && response.issuedAt === expected.issuedAt && response.status === expected.status) break;
      await wait(25);
    } while (Date.now() < deadline);
    assert.deepEqual(response, expected, 'result must exactly match the click and fixed status');
    assert.equal(fs.existsSync(path.join(directory, 'navigation-result.pending')), false);
  };
  const send = async (record, status) => { write(record); await consumed(); await result(record, status); };
  return { controller, now, advance: ms => { timeOffset += ms; }, opened, visibility, write, consumed, intent, marker, result, readResult, send, folder, lease: () => directory };
}

test('visible ready lease accepts only fixed, fresh one-shot navigation with replay and launch-rate limits', async t => {
  const f = fixture(t);
  await f.controller.act({ action: 'start', state: 'idle' });
  assert.deepEqual(f.opened, [], 'start alone never opens a browser');
  const first = f.intent('workspace');
  await f.send(first, 'requested');
  assert.deepEqual(f.opened, ['workspace']);
  await f.send(f.intent('voice'), 'rate-limited');
  assert.deepEqual(f.opened, ['workspace'], 'second click inside the launch cooldown must be dropped, not queued');
  f.advance(2200);
  await f.send(first, 'stale');
  assert.deepEqual(f.opened, ['workspace'], 'identical marker cannot be replayed after the cooldown');
  await f.send(f.intent('voice'), 'requested');
  assert.deepEqual(f.opened, ['workspace', 'voice']);
  await wait(350);
  assert.deepEqual(f.opened, ['workspace', 'voice'], 'consumed marker never retriggers');
});

test('Windows native pathname device zero uses the held lease volume and exact inode without accepting mismatches', async t => {
  const f = fixture(t);
  await f.controller.act({ action: 'start', state: 'idle' });
  const directory = f.lease(), claimed = path.join(directory, 'navigation.claimed');
  const original = { lstat: fs.lstatSync, open: fs.openSync, fstat: fs.fstatSync, close: fs.closeSync };
  let scenario = 'zero-device', claimedFd, pathChecks = 0, directoryChecks = 0;
  try {
    // Reproduce the actual Windows .NET MoveFileEx record: both native path
    // stats report device=0, while their read-only handles report the real
    // nonzero volume and exact inodes. All other metadata comes from real
    // ordinary files in this fixture; no real user path is substituted.
    fs.lstatSync = (file, options) => {
      const info = original.lstat(file, options);
      if (!options?.bigint) return info;
      if (file === claimed) {
        pathChecks++;
        if (scenario === 'known-file-device') return Object.assign(info, { dev: info.dev + 1n });
        if (scenario === 'wrong-file-inode' || (scenario === 'path-replaced' && pathChecks > 1)) return Object.assign(info, { dev: 0n, ino: info.ino + 1n });
        if (scenario === 'unknown-file-inode') return Object.assign(info, { dev: 0n, ino: 0n });
        return Object.assign(info, { dev: 0n });
      }
      if (file === directory) {
        directoryChecks++;
        if (scenario === 'wrong-directory-device') return Object.assign(info, { dev: info.dev + 1n });
        if (scenario === 'directory-replaced' && directoryChecks > 1) return Object.assign(info, { dev: 0n, ino: info.ino + 1n });
        return Object.assign(info, { dev: 0n });
      }
      return info;
    };
    fs.openSync = (file, ...args) => { const fd = original.open(file, ...args); if (file === claimed) claimedFd = fd; return fd; };
    fs.fstatSync = (fd, options) => {
      const info = original.fstat(fd, options);
      if (options?.bigint && fd === claimedFd && scenario === 'other-volume') return Object.assign(info, { dev: info.dev + 1n });
      return info;
    };
    fs.closeSync = fd => { if (fd === claimedFd) claimedFd = undefined; return original.close(fd); };
    await f.send(f.intent('voice'), 'requested');
    assert.deepEqual(f.opened, ['voice']);
    const accepted = f.readResult();
    for (const rejection of ['known-file-device','wrong-file-inode','unknown-file-inode','wrong-directory-device','other-volume','path-replaced','directory-replaced']) {
      scenario = rejection;
      pathChecks = directoryChecks = 0;
      f.advance(2100);
      f.visibility(true);
      f.write(f.intent('voice')); await f.consumed();
      assert.deepEqual(f.opened, ['voice'], `${rejection} cannot dispatch a second request`);
      assert.deepEqual(f.readResult(), accepted, `${rejection} cannot replace the last valid response`);
    }
    scenario = 'zero-device';
    f.visibility(true);
    await f.send(f.intent('workspace'), 'requested');
    assert.deepEqual(f.opened, ['voice', 'workspace'], 'a valid same-volume marker is still accepted after denials');
  } finally {
    fs.lstatSync = original.lstat; fs.openSync = original.open; fs.fstatSync = original.fstat; fs.closeSync = original.close;
  }
});

test('unexpected, malformed, oversized, stale, future and linked records never navigate', async t => {
  const f = fixture(t);
  await f.controller.act({ action: 'start', state: 'idle' });
  const invalid = [
    () => '{', () => 'x'.repeat(161), () => [], () => ({ ...f.intent('voice'), version: 2 }), () => ({ ...f.intent('voice'), approvalId: 'fixture' }),
    () => f.intent('approve'), () => f.intent('https://fixture.invalid'), () => f.intent('C:\\fixture')
  ];
  for (const makeValue of invalid) { f.write(makeValue()); await f.consumed(); }
  assert.equal(f.readResult(), null, 'malformed and unknown markers cannot be echoed into a result');
  await f.send({ ...f.intent('voice'), issuedAt: Number.MAX_SAFE_INTEGER }, 'stale');
  await f.send(f.intent('voice', f.now() - 15000), 'stale');
  await f.send(f.intent('voice', f.now() + 5000), 'stale');
  const staleResult = f.readResult();
  f.write({ ...f.intent('voice'), extra: 'arbitrary text' }); await f.consumed();
  assert.deepEqual(f.readResult(), staleResult, 'malformed data never replaces a prior fixed result');
  const outsideMarker = path.join(f.folder, 'fixture-record.json');
  fs.writeFileSync(outsideMarker, JSON.stringify(f.intent('workspace')));
  fs.linkSync(outsideMarker, f.marker()); await f.consumed();
  assert.equal(fs.existsSync(outsideMarker), true, 'linked fixture source must survive');
  try {
    fs.symlinkSync(outsideMarker, f.marker(), 'file');
    await f.consumed();
    assert.equal(fs.existsSync(outsideMarker), true, 'linked fixture source must survive');
  } catch (error) {
    if (!['EPERM', 'EACCES', 'ENOSYS'].includes(error.code)) throw error;
    t.diagnostic('fixture symlink creation unavailable on this platform');
  }
  assert.deepEqual(f.opened, []);
  await f.send(f.intent('voice'), 'requested');
  assert.deepEqual(f.opened, ['voice'], 'invalid markers do not disable later valid navigation');
});

test('hidden lease ignores navigation and review requires fresh pending status, never an approval action', async t => {
  const f = fixture(t);
  await f.controller.act({ action: 'start', state: 'awaiting-approval', workspaceFocused: true });
  await f.send(f.intent('approvals'), 'not-visible');
  assert.deepEqual(f.opened, []);
  await f.controller.act({ action: 'update', state: 'idle', workspaceFocused: false });
  f.visibility(true);
  await f.send(f.intent('approvals'), 'approval-changed');
  assert.deepEqual(f.opened, [], 'idle does not advertise an approval');
  await f.controller.act({ action: 'update', state: 'awaiting-approval' });
  f.visibility(true);
  f.advance(91000);
  await f.send(f.intent('approvals'), 'approval-changed');
  assert.deepEqual(f.opened, [], 'stale approval status cannot trigger review navigation');
  await f.controller.act({ action: 'update', state: 'awaiting-approval' });
  f.visibility(true);
  await f.send(f.intent('approvals'), 'requested');
  assert.deepEqual(f.opened, ['approvals']);
  assert.equal((await f.controller.act({ action: 'status' })).active, true);
});

test('a stale visibility heartbeat denies an ordinary visible-looking click explicitly and never queues a retry', async t => {
  const f = fixture(t);
  await f.controller.act({ action: 'start', state: 'idle' });
  // The actual snapshot was visible before the browser reported foreground
  // and background again. A helper may otherwise be 2 seconds behind.
  await wait(10);
  await f.controller.act({ action: 'update', state: 'idle', workspaceFocused: true });
  await wait(10);
  await f.controller.act({ action: 'update', state: 'idle', workspaceFocused: false });
  const stale = f.intent('voice');
  await f.send(stale, 'not-visible');
  assert.deepEqual(f.opened, []);
  f.visibility(true);
  await wait(500);
  assert.deepEqual(f.opened, [], 'updating visibility never replays a denied click');
  await f.send(f.intent('voice'), 'requested');
  assert.deepEqual(f.opened, ['voice']);
});

test('launch acknowledgement waits for the bounded OS request outcome, reports failure and never retries', async t => {
  const outcomes = [() => Promise.resolve(false), () => Promise.reject(new Error('private fixture error')), () => { throw new Error('private synchronous exception'); }, () => new Promise(() => {}), () => Promise.resolve(true)];
  const f = fixture(t, () => outcomes.shift()());
  await f.controller.act({ action: 'start', state: 'idle' });
  for (let i = 0; i < 4; i++) {
    const record = f.intent('voice');
    await f.send(record, 'launch-failed');
    f.advance(2100);
    f.visibility(true);
  }
  await f.send(f.intent('voice'), 'requested');
  assert.deepEqual(f.opened, Array(5).fill('voice'));
  await wait(350);
  assert.equal(outcomes.length, 0, 'a failed or timed out request is never automatically retried');
});

test('a late launch acknowledgement cannot overwrite the latest correlated click result or survive lease closure', async t => {
  let settle;
  const f = fixture(t, () => new Promise(resolve => { settle = resolve; }));
  await f.controller.act({ action: 'start', state: 'idle' });
  const first = f.intent('voice');
  f.write(first); await f.consumed();
  assert.equal(f.readResult(), null, 'opening is not acknowledged before the launcher resolves');
  const latest = f.intent('workspace');
  await f.send(latest, 'rate-limited');
  settle(true);
  await wait(50);
  assert.deepEqual(f.readResult(), { ...latest, status: 'rate-limited' });
  const old = f.lease();
  f.advance(2100);
  f.write(f.intent('voice')); await f.consumed();
  await f.controller.act({ action: 'stop' });
  settle(true);
  await wait(50);
  assert.equal(fs.existsSync(old), false, 'late completion cannot recreate the closed lease');
  assert.deepEqual(f.opened, ['voice', 'voice']);
});

test('native close or explicit disable invalidates pending markers and ends the poll', async t => {
  const f = fixture(t);
  await f.controller.act({ action: 'start', state: 'idle' });
  const old = f.lease();
  f.write(f.intent('voice'));
  fs.writeFileSync(path.join(old, 'closed.txt'), 'user-closed-v1');
  await wait(500);
  assert.deepEqual(f.opened, []);
  assert.equal((await f.controller.act({ action: 'status' })).active, false);
  assert.equal(fs.existsSync(old), false);
  await f.controller.act({ action: 'start', state: 'idle' });
  assert.notEqual(f.lease(), old);
  f.write(f.intent('workspace'));
  await f.controller.act({ action: 'stop' });
  await wait(500);
  assert.deepEqual(f.opened, []);
  assert.equal(fs.existsSync(f.lease()), false);
});

test('native marker protocol adds no web action and launcher accepts only fixed destinations', () => {
  assert.throws(() => parseCommand({ action: 'navigate', intent: 'voice' }));
  assert.throws(() => parseCommand({ action: 'update', state: 'idle', intent: 'voice' }));
  for (const verb of ['GET', 'POST', 'DELETE']) assert.equal(allowedRoute(verb, '/workspace/desktop-companion'), false);
  const source = fs.readFileSync(path.join(__dirname, '..', 'server.js'), 'utf8');
  assert.match(source, /createDesktopCompanion\(\{ root: installDirectory, dataDirectory, openWorkspace: intent => launchWorkspaceBrowser\(intent, \{ companion: true \}\), directTalk: ownsInstanceLock \}\)/);
  const launcher = source.slice(source.indexOf('function launchWorkspaceBrowser('), source.indexOf('function openRunningWorkspace('));
  assert.match(launcher, /intent === 'voice' \? '#companion=voice' : intent === 'approvals' \? '#companion=approvals' : ''/);
  assert.match(launcher, /if \(!fragment && intent !== 'workspace'\) return Promise.resolve\(false\);/);
  assert.match(launcher, /\/\?access=\$\{workspaceToken\}\$\{fragment\}/);
});
