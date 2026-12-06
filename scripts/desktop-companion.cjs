'use strict';

// A local display lease with fixed, user-click navigation shortcuts and an
// explicitly initiated voice turn. No credentials, tool or approval data leave
// the app tab; only the current spoken turn is relayed to the native window.
const fs = require('node:fs');
const path = require('node:path');
const { randomBytes } = require('node:crypto');
const { spawn } = require('node:child_process');

const states = Object.freeze(['idle', 'working', 'reading', 'researching', 'building', 'planning', 'using-tools', 'tool-finished', 'awaiting-approval', 'awaiting-answer', 'turn-ended', 'error', 'retrying', 'reconnecting', 'listening', 'speaking', 'preparing-voice', 'transcribing', 'ready', 'mic-muted', 'thinking']);
const stateSet = new Set(states);
const actions = new Set(['status', 'start', 'resume', 'update', 'stop']);
const styles = new Set(['expressive', 'professional', 'minimal']);
const problem = (message, statusCode = 400) => Object.assign(new Error(message), { statusCode });
const leaseName = /^desktop-companion-[A-Za-z0-9]{6}$/;
const focusLifetime = 90000;
const maxFocusClients = 32;
const navigationIntents = new Set(['workspace', 'voice', 'approvals']);
const navigationLifetime = 10000;
const navigationCooldown = 1800;
const navigationPollInterval = 300;
const navigationLimit = 160;
const navigationLaunchTimeout = 4000;
const workspaceLaunchTimeout = 8800;
const navigationResults = new Set(['requested', 'not-visible', 'rate-limited', 'approval-changed', 'launch-failed', 'stale']);

function parseCommand(value) {
  if (!value || typeof value !== 'object' || Array.isArray(value) || !actions.has(value.action)) throw problem('Invalid desktop companion action.');
  const { action } = value;
  const fields = ['start','resume','update'].includes(action) ? ['action', 'state', 'motion', 'language', 'style', 'workspaceFocused', 'clientId', 'focusVersion', 'mouth'] : ['action'];
  if (Object.keys(value).some(key => !fields.includes(key))) throw problem('The desktop companion accepts only fixed display status.');
  if (fields.length === 1) return { action };
  if (!stateSet.has(value.state) || (value.motion !== undefined && typeof value.motion !== 'boolean') || (value.language !== undefined && !['en', 'fa'].includes(value.language)) || (value.style !== undefined && !styles.has(value.style))) throw problem('Invalid desktop companion display status.');
  if ((value.workspaceFocused !== undefined && typeof value.workspaceFocused !== 'boolean') ||
      (value.clientId !== undefined && (value.workspaceFocused === undefined || typeof value.clientId !== 'string' || !/^[A-Za-z0-9]{16,64}$/.test(value.clientId))) ||
      (value.focusVersion !== undefined && (!value.clientId || !Number.isSafeInteger(value.focusVersion) || value.focusVersion < 0))) throw problem('Invalid desktop companion focus status.');
  const display = { action, state: value.state, motion: value.motion !== false, language: value.language || 'en', style: value.style || 'expressive' };
  if (value.workspaceFocused !== undefined) display.workspaceFocused = value.workspaceFocused;
  if (value.clientId !== undefined) display.clientId = value.clientId;
  if (value.focusVersion !== undefined) display.focusVersion = value.focusVersion;
  if (value.mouth !== undefined) {
    const mouth = value.mouth;
    if (display.state !== 'speaking' || !mouth || Object.keys(mouth).length !== 2 || !Number.isSafeInteger(mouth.startedAt) || mouth.startedAt <= 0 ||
        typeof mouth.levels !== 'string' || !/^[0-9a-f]{1,1200}$/.test(mouth.levels)) throw problem('Invalid desktop speech motion.');
    display.mouth = { startedAt: mouth.startedAt, levels: mouth.levels };
  }
  return display;
}

function nativePaths(root) {
  return {
    script: path.join(root, 'scripts', 'desktop-companion.ps1'),
    assets: path.join(root, 'scripts', 'desktop-companion-assets'),
    executable: path.join(process.env.SystemRoot || 'C:\\Windows', 'System32', 'WindowsPowerShell', 'v1.0', 'powershell.exe')
  };
}

function createDesktopCompanion({ root, dataDirectory, platform = process.platform, launch = spawn, now = Date.now, startupTimeout = 30000, locations = nativePaths(root), openWorkspace, directTalk = false } = {}) {
  let session = null;
  const talk = directTalk ? require('./desktop-talk.cjs').createDesktopTalkRelay({ now, platform }) : null;
  const preferenceFile = path.join(dataDirectory, 'desktop-companion-preference.json');
  const clients = new Map();
  let enabled = false, preferenceLease = null;
  let restorePending = false;
  let lastNavigationAt = -Infinity;

  function readSmallFile(file, maximum) {
    try {
      // These are tiny protocol records inside this component's own directory.
      // Ignore invalid or external links rather than following them.
      const info = fs.lstatSync(file);
      if (!info.isFile() || info.isSymbolicLink() || info.size > maximum) return null;
      return fs.readFileSync(file, 'utf8');
    } catch { return null; }
  }

  function nativeCloseRecorded(directory) {
    try {
      const info = fs.lstatSync(directory);
      if (!info.isDirectory() || info.isSymbolicLink()) return false;
      return readSmallFile(path.join(directory, 'closed.txt'), 64)?.trim() === 'user-closed-v1';
    } catch { return false; }
  }

  function clearPreference() {
    try { fs.unlinkSync(preferenceFile); }
    catch (error) { if (error.code !== 'ENOENT') throw error; }
    enabled = false;
    restorePending = false;
    preferenceLease = null;
  }

  function savePreference(directory) {
    const lease = path.basename(directory);
    if (!leaseName.test(lease)) throw Error('Invalid desktop display lease.');
    const pending = path.join(dataDirectory, `.desktop-companion-preference-${randomBytes(8).toString('hex')}.tmp`);
    try {
      fs.writeFileSync(pending, JSON.stringify({ version: 1, enabled: true, lease }), { encoding: 'utf8', mode: 0o600, flag: 'wx' });
      fs.renameSync(pending, preferenceFile);
    } finally { try { fs.unlinkSync(pending); } catch {} }
    enabled = true;
    preferenceLease = lease;
  }

  // An intentional native Close wins even if the previous host disappeared
  // just after the helper recorded it but before its exit callback ran.
  try {
    const preference = JSON.parse(readSmallFile(preferenceFile, 256) || 'null');
    if (preference?.version === 1 && preference.enabled === true && (preference.lease === null || (typeof preference.lease === 'string' && leaseName.test(preference.lease)))) {
      preferenceLease = preference.lease;
      // Only the owning host enables the Talk relay. A previous lease may
      // have survived a crash; remove its strictly named temporary voice data.
      if (talk && preferenceLease) talk.cleanup(path.join(dataDirectory,preferenceLease));
      if (preferenceLease && nativeCloseRecorded(path.join(dataDirectory, preferenceLease))) {
        try { clearPreference(); } catch { /* retain the close marker for next host */ }
      } else enabled = restorePending = true;
    }
  } catch { /* Corrupt preferences never launch a native window. */ }

  function supported() {
    return platform === 'win32' && [locations.script, path.join(locations.assets, 'manifest.json'), locations.executable].every(file => fs.existsSync(file));
  }

  function recordFocus(display) {
    const issuedAt = now();
    for (const [id, record] of clients) if (issuedAt - record.issuedAt > focusLifetime || record.issuedAt > issuedAt + 10000) clients.delete(id);
    if (typeof display.workspaceFocused === 'boolean') {
      const id = display.clientId || 'legacy';
      const prior = clients.get(id);
      const version = display.focusVersion;
      // Retain false records too: an older in-flight update must not turn a
      // just-hidden/closed tab back into the claimed foreground client.
      if (!prior || (version === undefined && prior.version === undefined) ||
          (version !== undefined && (prior.version === undefined || version > prior.version || (version === prior.version && display.workspaceFocused === prior.focused)))) {
        clients.delete(id);
        clients.set(id, { focused: display.workspaceFocused, version, issuedAt });
        if (clients.size > maxFocusClients) {
          // Prefer to retain the foreground claim under many background tabs.
          const victim = [...clients].find(([, record]) => !record.focused)?.[0] || clients.keys().next().value;
          clients.delete(victim);
        }
      }
    }
    return [...clients.values()].some(record => record.focused);
  }

  function readVisibility(current) {
    try {
      const value = JSON.parse(readSmallFile(current.visibilityFile, 256) || 'null');
      const age = Date.now() - value?.issuedAt;
      if (value?.version === 1 && typeof value.visible === 'boolean' && Number.isSafeInteger(value.issuedAt) && age >= -2000 && age <= 10000 && value.issuedAt >= current.focusChangedAt) return value.visible;
    } catch {}
    return null;
  }

  function readNavigationRecord(file) {
    let fd, directoryFd;
    try {
      // On Windows a fresh native/.NET file's pathname stat can report dev=0
      // even though its handle reports the actual volume serial. Use exact
      // bigint inode identities, and verify that the opened file belongs to
      // the same real, held lease directory. Zero is unknown only on Windows;
      // a known conflicting device, different inode or link is never accepted.
      const directory = path.dirname(file);
      const sameIdentity = (pathname, handle) => pathname.ino !== 0n && pathname.ino === handle.ino &&
        (pathname.dev === handle.dev || (platform === 'win32' && pathname.dev === 0n && handle.dev !== 0n));
      const realDirectory = info => info.isDirectory() && !info.isSymbolicLink();
      const realRecord = info => info.isFile() && !info.isSymbolicLink() && info.nlink === 1n && info.size >= 1n && info.size <= BigInt(navigationLimit);
      const directoryBefore = fs.lstatSync(directory, { bigint: true });
      if (!realDirectory(directoryBefore)) return null;
      directoryFd = fs.openSync(directory, 'r');
      const directoryOpened = fs.fstatSync(directoryFd, { bigint: true });
      if (!realDirectory(directoryOpened) || !sameIdentity(directoryBefore, directoryOpened) || (platform === 'win32' && directoryOpened.dev === 0n)) return null;
      const before = fs.lstatSync(file, { bigint: true });
      if (!realRecord(before)) return null;
      fd = fs.openSync(file, 'r');
      const opened = fs.fstatSync(fd, { bigint: true });
      if (!realRecord(opened) || !sameIdentity(before, opened) || opened.dev !== directoryOpened.dev || opened.size !== before.size || opened.mtimeNs !== before.mtimeNs) return null;
      // Read only the bounded record, even if an external writer grows it.
      const bytes = Buffer.alloc(Number(opened.size));
      if (fs.readSync(fd, bytes, 0, bytes.length, 0) !== bytes.length) return null;
      const after = fs.fstatSync(fd, { bigint: true });
      if (!realRecord(after) || after.ino !== opened.ino || after.dev !== opened.dev || after.size !== opened.size || after.mtimeNs !== opened.mtimeNs) return null;
      const pathAfter = fs.lstatSync(file, { bigint: true });
      if (!realRecord(pathAfter) || !sameIdentity(pathAfter, after) || pathAfter.size !== after.size || pathAfter.mtimeNs !== after.mtimeNs) return null;
      const directoryAfter = fs.lstatSync(directory, { bigint: true });
      const directoryHandleAfter = fs.fstatSync(directoryFd, { bigint: true });
      if (!realDirectory(directoryAfter) || !realDirectory(directoryHandleAfter) ||
          !sameIdentity(directoryAfter, directoryHandleAfter) || directoryHandleAfter.ino !== directoryOpened.ino || directoryHandleAfter.dev !== directoryOpened.dev) return null;
      const value = JSON.parse(bytes.toString('utf8'));
      if (!value || typeof value !== 'object' || Array.isArray(value) || Object.keys(value).length !== 3 || value.version !== 1 || !navigationIntents.has(value.intent) || !Number.isSafeInteger(value.issuedAt)) return null;
      return value;
    } catch { return null; }
    finally {
      if (fd !== undefined) try { fs.closeSync(fd); } catch {}
      if (directoryFd !== undefined) try { fs.closeSync(directoryFd); } catch {}
    }
  }

  function writeNavigationResult(current, record, sequence, status) {
    // Only the latest decoded fixed marker gets a correlated result. A launch
    // completing after another click, a native Close or a new lease must not
    // overwrite that newer click's result. The record never contains a URL,
    // credentials, request details, or an arbitrary exception message.
    if (session !== current || !current.ready || current.closed || !enabled ||
        current.child?.killed || current.child?.exitCode != null ||
        current.navigationSequence !== sequence || !navigationResults.has(status)) return;
    let staged = false;
    try {
      const directory = fs.lstatSync(current.directory);
      if (!directory.isDirectory() || directory.isSymbolicLink()) return;
      const result = JSON.stringify({ version: 1, intent: record.intent, issuedAt: record.issuedAt, status });
      // Exclusive create prevents an unexpected file or link from being
      // followed. The native reader shares deletion for atomic replacement.
      fs.writeFileSync(current.navigationResultPendingFile, result, { encoding: 'utf8', mode: 0o600, flag: 'wx' });
      staged = true;
      fs.renameSync(current.navigationResultPendingFile, current.navigationResultFile);
    } catch { /* No request is retried merely to deliver feedback. */ }
    finally { if (staged) try { fs.unlinkSync(current.navigationResultPendingFile); } catch {} }
  }

  function launchNavigation(current, record, sequence) {
    let completed = false;
    let deadline;
    const finish = status => {
      if (completed) return;
      completed = true;
      if (deadline) clearTimeout(deadline);
      current.navigationLaunchInFlight = false;
      writeNavigationResult(current, record, sequence, status);
    };
    current.navigationLaunchInFlight = true;
    try {
      const result = openWorkspace(record.intent);
      // Older local callers and injected test fixtures return void. For a
      // Promise, the launcher must positively report that the OS accepted the
      // launch request. Neither acknowledgement claims a visible browser.
      if (result === undefined || result === true) return finish('requested');
      if (result === false) return finish('launch-failed');
      deadline = setTimeout(() => finish('launch-failed'), record.intent === 'workspace' ? workspaceLaunchTimeout : navigationLaunchTimeout);
      deadline.unref();
      Promise.resolve(result).then(value => finish(value === true ? 'requested' : 'launch-failed'), () => finish('launch-failed'));
    } catch { finish('launch-failed'); }
  }

  function pollNavigation(current) {
    // This poll is attached only to the actual live, ready Windows lease. It
    // is not an HTTP action, and it has no model or permission API access.
    if (session !== current || !current.ready || current.closed || !enabled || current.child?.killed || current.child?.exitCode != null) return;
    observeNativeClose(current);
    if (session !== current || current.closed) return;
    if (talk) talk.poll(current.directory,{visible:readVisibility(current),focused:current.workspaceFocused===true});
    if (typeof openWorkspace !== 'function') return;
    let claimed = false;
    let record = null;
    try {
      const directory = fs.lstatSync(current.directory);
      if (!directory.isDirectory() || directory.isSymbolicLink()) return;
      const incoming = fs.lstatSync(current.navigationFile);
      if (!incoming.isFile() || incoming.isSymbolicLink()) {
        // A symlink can be removed without following it. Never process or
        // recursively remove a directory or an unexpected file type.
        if (incoming.isSymbolicLink()) fs.unlinkSync(current.navigationFile);
        return;
      }
      // Claim before reading or opening anything. Even malformed, stale or
      // rate-limited markers are consumed once; there is no deferred retry.
      fs.renameSync(current.navigationFile, current.navigationClaimedFile);
      claimed = true;
      record = readNavigationRecord(current.navigationClaimedFile);
    } catch { return; }
    finally { if (claimed) try { fs.unlinkSync(current.navigationClaimedFile); } catch {} }

    if (!record) return; // Malformed input never receives a reflected result.
    const sequence = ++current.navigationSequence;
    const time = now();
    if (record.issuedAt > time + 2000 || time - record.issuedAt > navigationLifetime || record.issuedAt <= current.lastNavigationIssuedAt) {
      writeNavigationResult(current, record, sequence, 'stale');
      return;
    }
    current.lastNavigationIssuedAt = record.issuedAt;
    // Modern Talk is exclusively a native, explicit voice turn. Never open a
    // browser from a stale/legacy Talk shortcut when the relay is enabled.
    if (talk && record.intent === 'voice') { writeNavigationResult(current,record,sequence,'launch-failed'); return; }
    if (readVisibility(current) !== true) {
      writeNavigationResult(current, record, sequence, 'not-visible');
      return;
    }
    if (current.navigationLaunchInFlight || time - lastNavigationAt < navigationCooldown) {
      writeNavigationResult(current, record, sequence, 'rate-limited');
      return;
    }
    // An approval button is meaningful only on a fresh pending status. Even
    // then navigation opens ordinary review; it never replies to a request.
    if (record.intent === 'approvals' && (current.lastSnapshot?.state !== 'awaiting-approval' || time - current.lastSnapshot.issuedAt > focusLifetime || current.lastSnapshot.issuedAt > time + 2000)) {
      writeNavigationResult(current, record, sequence, 'approval-changed');
      return;
    }
    lastNavigationAt = time;
    launchNavigation(current, record, sequence);
  }

  function startNavigationPolling(current) {
    if ((!talk && typeof openWorkspace !== 'function') || current.navigationTimer || session !== current || !current.ready || current.closed) return;
    current.navigationTimer = setInterval(() => pollNavigation(current), navigationPollInterval);
    current.navigationTimer.unref();
  }

  function status() {
    observeNativeClose(session);
    const active = Boolean(session?.ready && !session.closed && !session.child?.killed && session.child?.exitCode == null);
    return { supported: supported(), active, enabled, restorePending, visible: active ? readVisibility(session) : null };
  }

  function writeSnapshot(current, display) {
    // Atomic replacement; the native reader uses a short, shared-read handle.
    const workspaceFocused = recordFocus(display);
    if (current.workspaceFocused !== workspaceFocused) {
      current.workspaceFocused = workspaceFocused;
      current.focusChangedAt = Date.now();
    }
    const snapshot = { version: 1, state: display.state, motion: display.motion, language: display.language, style: display.style, workspaceFocused, issuedAt: now() };
    if (display.mouth && display.mouth.startedAt <= snapshot.issuedAt + 2000 && snapshot.issuedAt - display.mouth.startedAt < display.mouth.levels.length * 100 + 1000) snapshot.mouth = display.mouth;
    fs.writeFileSync(current.pendingFile, JSON.stringify(snapshot), { encoding: 'utf8', mode: 0o600 });
    fs.renameSync(current.pendingFile, current.statusFile);
    current.lastSnapshot = snapshot;
  }

  function clean(current) {
    // Only named files in this invocation's unique directory are removed.
    // Keep an explicit native close record if preference removal failed, so it
    // cannot be mistaken for authorization to re-open after a restart.
    talk?.cleanup(current.directory);
    if (current.preserveCloseMarker) return;
    for (const file of [current.statusFile, current.pendingFile, current.readyFile, current.visibilityFile, current.visibilityPendingFile, current.closedFile, current.navigationFile, current.navigationPendingFile, current.navigationClaimedFile, current.navigationResultFile, current.navigationResultPendingFile]) try { fs.unlinkSync(file); } catch {}
    try { fs.rmdirSync(current.directory); } catch {}
  }

  function forget(current) {
    current.closed = true;
    current.ready = false;
    if (current.navigationTimer) clearInterval(current.navigationTimer);
    current.navigationTimer = null;
    talk?.detach(current.directory);
    if (session === current) session = null;
  }

  function stopChild(current = session) {
    if (!current) return;
    forget(current);
    if (current.child && !current.child.killed && current.child.exitCode == null) {
      // This is the child we just launched, not a process discovered by name.
      try { current.child.kill(); } catch {}
    } else clean(current);
  }

  function observeNativeClose(current) {
    if (!current || preferenceLease !== path.basename(current.directory) || !nativeCloseRecorded(current.directory)) return;
    try { clearPreference(); }
    catch { enabled = restorePending = false; current.preserveCloseMarker = true; }
    if (session === current && !current.closed) stopChild(current);
  }

  function awaitReady(current) {
    return new Promise((resolve, reject) => {
      const deadline = now() + startupTimeout;
      const check = () => {
        if (current.closed || session !== current) return reject(problem('The desktop companion closed before it was ready.', 503));
        let ready = false;
        try { ready = fs.readFileSync(current.readyFile, 'utf8').trim() === 'display-ready-v1'; } catch {}
        if (ready && !current.child.killed && current.child.exitCode == null) {
          current.ready = true;
          talk?.attach(current.directory);
          startNavigationPolling(current);
          return resolve(status());
        }
        if (now() >= deadline) {
          stopChild(current);
          return reject(problem('The Windows desktop companion could not open. Try again from your PC.', 503));
        }
        setTimeout(check, 80);
      };
      check();
    });
  }

  async function start(display) {
    if (!supported()) throw problem('The native desktop companion is not installed on this Windows PC.', 503);
    restorePending = false;
    observeNativeClose(session);
    if (session && !session.closed) {
      writeSnapshot(session, display);
      return session.ready ? status() : session.loading;
    }
    const directory = fs.mkdtempSync(path.join(dataDirectory, 'desktop-companion-'));
    const current = { directory, statusFile: path.join(directory, 'status.json'), pendingFile: path.join(directory, 'status.pending'), readyFile: path.join(directory, 'ready.txt'), visibilityFile: path.join(directory, 'visibility.json'), visibilityPendingFile: path.join(directory, 'visibility.pending'), closedFile: path.join(directory, 'closed.txt'), navigationFile: path.join(directory, 'navigation.json'), navigationPendingFile: path.join(directory, 'navigation.pending'), navigationClaimedFile: path.join(directory, 'navigation.claimed'), navigationResultFile: path.join(directory, 'navigation-result.json'), navigationResultPendingFile: path.join(directory, 'navigation-result.pending'), navigationTimer: null, navigationSequence: 0, navigationLaunchInFlight: false, lastNavigationIssuedAt: 0, lastSnapshot: null, child: null, ready: false, closed: false, loading: null, preserveCloseMarker: false, workspaceFocused: null, focusChangedAt: 0 };
    session = current;
    try {
      // The preference records only the explicitly enabled display plus its
      // exact current lease. No status, conversation or client data is saved.
      savePreference(directory);
      writeSnapshot(current, display);
      // The helper is installed app code, never generated by a user/model. No
      // shell, no elevation, no network listener, no startup registration.
      const hostStarted = Math.floor(Date.now() - process.uptime() * 1000);
      current.child = launch(locations.executable, ['-NoProfile', '-NonInteractive', '-STA', '-ExecutionPolicy', 'Bypass', '-WindowStyle', 'Hidden', '-File', locations.script, '-LeaseDirectory', current.directory, '-HostProcessId', String(process.pid), '-HostStartedMs', String(hostStarted)], { windowsHide: true, cwd: path.dirname(locations.script), stdio: 'ignore' });
      current.child.once('error', () => { observeNativeClose(current); forget(current); clean(current); });
      current.child.once('exit', () => { observeNativeClose(current); forget(current); clean(current); });
      current.loading = awaitReady(current);
      return await current.loading;
    } catch (error) {
      if (!current.closed) stopChild(current);
      throw error.statusCode ? error : problem('The Windows desktop companion could not start.', 503);
    }
  }

  async function act(value) {
    const display = parseCommand(value);
    if (display.action === 'status') return status();
    observeNativeClose(session);
    if (display.action === 'stop') {
      try { clearPreference(); } catch { throw problem('The desktop companion preference could not be saved.', 503); }
      stopChild();
      return status();
    }
    if (display.action === 'start') return start(display);
    if (display.action === 'resume') {
      if (enabled && restorePending) return start(display);
      // Multiple local pages may concurrently reattach. Joining that existing
      // launch is safe; a second window or a launch after native Close is not.
      if (enabled && session && !session.closed) {
        writeSnapshot(session, display);
        return session.ready ? status() : session.loading;
      }
      recordFocus(display);
      return status();
    }
    // A background page can maintain an existing window but never activate one.
    if (session && !session.closed) writeSnapshot(session, display);
    else recordFocus(display);
    return status();
  }

  return { act, talkAct: value => {
    if (!talk || !supported()) throw problem('Desktop Talk is unavailable on this installation.',503);
    return talk.act(value);
  }, dispose: () => { observeNativeClose(session); stopChild(); talk?.dispose(); } };
}

module.exports = { createDesktopCompanion, parseCommand, states };
