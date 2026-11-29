"use strict";
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { spawn } = require('child_process');
const { openCodeCommand } = require('./opencode-location.cjs');
function version(value) { return String(value).replace(/^v/, '').match(/^(\d+)\.(\d+)\.(\d+)(?:-beta\.(\d+))?$/)?.slice(1).map((n, i) => n === undefined ? (i === 3 ? Infinity : 0) : Number(n)); }
function newer(a, b) { a = version(a); b = version(b); if (!a || !b) return false; for (let i = 0; i < a.length; i++) { if (a[i] !== b[i]) return a[i] > b[i]; } return false; }
const releaseNotes = release => typeof release?.body === 'string' ? release.body.slice(0, 24000) : '';
const releaseDetails = release => ({
  publishedAt: typeof release?.published_at === 'string' && Number.isFinite(Date.parse(release.published_at)) ? release.published_at : null,
  prerelease: release?.prerelease === true,
  notes: releaseNotes(release)
});
function createMaintenance({ root, distribution, linuxHome, openCodeExecutable, shutdown, fetcher = fetch, wslRunner, activity, launcherToken = process.env.SENESCHAL_UPDATE_LAUNCHER_TOKEN || '' }) {
  const openCode = openCodeCommand(openCodeExecutable);
  const current = JSON.parse(fs.readFileSync(path.join(root, 'package.json'), 'utf8')).version;
  let selected = null, updating = false;
  let engineUpdating = false;
  const data = path.join(root, 'data');
  const supervised = /^[a-f0-9]{32}$/i.test(launcherToken);
  async function status() {
    let lastUpdate = null;
    try {
      const result = JSON.parse(fs.readFileSync(path.join(data, 'update-result.json'), 'utf8').replace(/^\uFEFF/, ''));
      if (version(result.target) && ['installed','failed'].includes(result.state)) {
        lastUpdate = { target: result.target, state: result.state === 'installed' && current !== result.target.replace(/^v/, '') ? 'restart-pending' : result.state, message: String(result.message || '').slice(0, 500) };
      }
    } catch {}
    return { current, launcherReady: supervised, installing: updating, lastUpdate };
  }
  function runWsl(script) {
    if (wslRunner) return wslRunner(script);
    return new Promise((resolve, reject) => {
      // Match the engine launcher's interactive shell so ~/.bashrc adds OpenCode to PATH.
      const child = spawn('wsl.exe', ['-d', distribution, '--', 'bash', '-is'], { windowsHide: true, stdio: ['pipe', 'pipe', 'pipe'] });
      let output = ''; let errors = '';
      const timer = setTimeout(() => { child.kill(); reject(new Error('OpenCode operation timed out. Check WSL connectivity before retrying.')); }, 180000);
      child.stdout.on('data', data => { output = (output + data).slice(-16000); });
      child.stderr.on('data', data => { errors = (errors + data).slice(-16000); });
      child.on('error', error => { clearTimeout(timer); reject(error); });
      child.on('close', code => { clearTimeout(timer); code === 0 ? resolve(output.trim()) : reject(new Error((errors || output || `WSL exited with ${code}`).replace(/\u0000/g, '').slice(-1500))); });
      child.stdin.on('error', () => {}); child.stdin.end(script + '\n');
    });
  }
  async function engineCheck() {
    const installed = (await runWsl(`${openCode} --version`)).match(/\b\d+\.\d+\.\d+\b/)?.[0];
    if (!installed) throw new Error('Could not determine installed OpenCode version.');
    const response = await fetcher('https://api.github.com/repos/anomalyco/opencode/releases?per_page=100', { headers: { Accept: 'application/vnd.github+json', 'User-Agent': 'Seneschal-updater' }, signal: AbortSignal.timeout(15000) });
    if (!response.ok) throw new Error(`OpenCode release check failed (${response.status}).`);
    const releases = (await response.json()).filter(r => !r.draft && !r.prerelease && /^v\d+\.\d+\.\d+$/.test(r.tag_name)).sort((a,b) => newer(a.tag_name,b.tag_name) ? -1 : 1);
    const major = installed.split('.')[0];
    const compatible = releases.find(r => r.tag_name.slice(1).split('.')[0] === major);
    if (!compatible) throw new Error('No stable release found for your OpenCode major version. No update was selected.');
    return { current: installed, version: compatible.tag_name, latest: releases[0]?.tag_name, available: newer(compatible.tag_name, installed), ...releaseDetails(compatible) };
  }
  async function engineUpdate() {
    if (engineUpdating) throw new Error('An OpenCode update is already running.');
    engineUpdating = true;
    try {
      const info = await engineCheck();
      if (!info.available) return { message: 'No newer stable OpenCode release is available on your current major version.' };
      // The target comes only from validated official release metadata, never client input.
      await runWsl(`set -e\n${openCode} upgrade ${info.version}`);
      const installed = await runWsl(`${openCode} --version`);
      if (!installed.includes(info.version.slice(1))) throw new Error('Upgrade returned but the installed version did not change. Check your OpenCode installation method.');
      return { message: `OpenCode ${info.version} installed. Restart Seneschal’s engine to activate it; Windows does not need restarting. Existing running processes may still report the previous version.`, current: info.version };
    } finally { engineUpdating = false; }
  }
  async function check() {
    const response = await fetcher('https://api.github.com/repos/Rammeshgar/seneschal/releases?per_page=30', { headers: { Accept: 'application/vnd.github+json', 'User-Agent': 'Seneschal-updater' }, signal: AbortSignal.timeout(15000) });
    if (!response.ok) throw new Error(`GitHub update check failed (${response.status}). Try again later.`);
    const releases = await response.json();
    const published = releases.filter(r => !r.draft && version(r.tag_name)).sort((a, b) => newer(a.tag_name, b.tag_name) ? -1 : 1);
    const latest = published[0] || null;
    selected = latest && newer(latest.tag_name, current) ? latest : null;
    const asset = selected?.assets?.find(a => /^seneschal.*\.zip$/i.test(a.name) && /^sha256:[a-f0-9]{64}$/i.test(a.digest || ''));
    const previous = selected ? published.slice(1).filter(r => newer(r.tag_name, current)) : [];
    const checkout = fs.existsSync(path.join(root, '.git'));
    return { current, available: !!selected, version: latest?.tag_name || current, ...releaseDetails(latest), downloadBytes: Number.isSafeInteger(asset?.size) && asset.size > 0 ? asset.size : null, previousReleases: previous.slice(0, 8).map(r => ({ version: r.tag_name, ...releaseDetails(r) })), moreReleases: previous.length > 8, installable: !!asset && !checkout && supervised && !updating, lastUpdate: (await status()).lastUpdate, message: selected && !asset ? 'This release needs a ZIP asset with a GitHub SHA-256 digest before automatic installation is available.' : latest && newer(current, latest.tag_name) ? 'Your local build is newer than the published release. No downgrade was selected.' : checkout ? 'Source checkout: use Git to update; automatic installation is reserved for installed copies.' : selected && !supervised ? 'Open Seneschal from its Windows desktop shortcut to enable reliable updates.' : '' };
  }
  async function update() {
    if (updating) throw new Error('An update is already in progress.');
    const info = await check();
    if (updating) throw new Error('An update is already in progress.');
    if (!info.available || !info.installable) throw new Error(info.message || 'No newer installable release.');
    updating = true;
    try {
      const asset = selected.assets.find(a => /^seneschal.*\.zip$/i.test(a.name) && /^sha256:[a-f0-9]{64}$/i.test(a.digest || ''));
      const url = new URL(asset.browser_download_url);
      if (url.protocol !== 'https:' || url.hostname !== 'github.com' || !url.pathname.startsWith('/Rammeshgar/seneschal/releases/download/')) throw new Error('Untrusted release download.');
      if (asset.size > 200 * 1024 * 1024) throw new Error('Release exceeds the 200 MB update limit.');
      const response = await fetcher(url, { signal: AbortSignal.timeout(120000) });
      if (!response.ok) throw new Error(`Download failed (${response.status}).`);
      const chunks = []; let size = 0;
      for await (const chunk of response.body) { size += chunk.length; if (size > 200 * 1024 * 1024) throw new Error('Release is too large.'); chunks.push(Buffer.from(chunk)); }
      const bytes = Buffer.concat(chunks);
      if (crypto.createHash('sha256').update(bytes).digest('hex') !== asset.digest.slice(7).toLowerCase()) throw new Error('Release checksum does not match. No files were changed.');
      fs.mkdirSync(data, { recursive: true });
      const folder = fs.mkdtempSync(path.join(data, 'update-'));
      const zip = path.join(folder, 'release.zip'); fs.writeFileSync(zip, bytes);
      // The already-running Windows launcher owns installation after this
      // Node process exits. Never launch a detached PowerShell from Node.
      const ticket = { schema: 1, token: launcherToken, target: info.version, archive: zip, sha256: asset.digest.slice(7).toLowerCase() };
      const stagedTicket = path.join(folder, 'request.json');
      fs.writeFileSync(stagedTicket, JSON.stringify(ticket), { encoding: 'utf8', flag: 'wx' });
      fs.renameSync(stagedTicket, path.join(data, 'update-request.json'));
      setTimeout(() => shutdown(0), 1500);
      return { target: info.version, message: 'Download verified. Installing with the Windows launcher; please keep this window open while Seneschal restarts.' };
    } catch (error) { updating = false; throw error; }
  }
  async function startTrail() {
    if (!activity) throw new Error('Activity runtime is not configured.');
    const status = await activity.start();
    return { ...status, url: 'http://localhost:3030/all/dashboard' };
  }
  return { check, update, status, startTrail, engineCheck, engineUpdate };
}
module.exports = { createMaintenance, newer };
