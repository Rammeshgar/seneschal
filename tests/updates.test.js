const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { createMaintenance } = require('../scripts/maintenance-server');
function fixture(fetcher) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'seneschal-updater-'));
  fs.writeFileSync(path.join(root, 'package.json'), JSON.stringify({ version: '0.2.1-beta.17' }));
  return { root, manager: createMaintenance({ root, distribution: 'Ubuntu', shutdown: () => assert.fail('must not restart'), fetcher, launcherToken: 'a'.repeat(32) }) };
}
const asset = { name: 'seneschal-v0.2.1-beta.18.zip', digest: `sha256:${'a'.repeat(64)}`, size: 10, browser_download_url: 'https://github.com/Rammeshgar/seneschal/releases/download/v0.2.1-beta.18/release.zip' };
const release = { tag_name: 'v0.2.1-beta.18', assets: [asset] };
test('Published release check ignores drafts and chooses numeric newest release', async () => {
  const { manager } = fixture(async () => ({ ok: true, json: async () => [{ ...release, tag_name: 'v0.2.1-beta.99', draft: true }, release, { ...release, tag_name: 'v0.2.1-beta.9' }] }));
  const result = await manager.check(); assert.equal(result.version, release.tag_name); assert.ok(result.installable);
});
test('Source checkout is never overwritten', async () => {
  const { manager, root } = fixture(async () => ({ ok: true, json: async () => [release] }));
  fs.mkdirSync(path.join(root, '.git'));
  assert.equal((await manager.check()).installable, false);
  await assert.rejects(manager.update(), /Source checkout/);
});
test('Direct Node launch cannot shut down for an update without a supervising launcher', async () => {
  const { root } = fixture(async () => ({ ok: true, json: async () => [release] }));
  const manager = createMaintenance({ root, launcherToken: '', shutdown: () => assert.fail('must remain running'), fetcher: async () => ({ ok: true, json: async () => [release] }) });
  assert.equal((await manager.check()).installable, false);
  await assert.rejects(manager.update(), /desktop shortcut/);
  assert.deepEqual(fs.readdirSync(root), ['package.json']);
});
test('Release without checksum cannot be installed', async () => {
  const { manager } = fixture(async () => ({ ok: true, json: async () => [{ ...release, assets: [{ ...asset, digest: null }] }] }));
  assert.equal((await manager.check()).installable, false);
});
test('Current releases never expose an install action', async () => {
  const { manager } = fixture(async () => ({ ok: true, json: async () => [{ ...release, tag_name: 'v0.2.1-beta.17' }] }));
  const result = await manager.check();
  assert.equal(result.available, false);
  assert.equal(result.installable, false);
  await assert.rejects(manager.update(), /No newer installable release/);
});
test('Update review includes publication, package size, beta channel and skipped release notes', async () => {
  const newest = { ...release, tag_name: 'v0.2.1-beta.20', body: '## New features\n- Release review', published_at: '2026-11-29T09:00:00Z', prerelease: true };
  const earlier = { ...release, body: 'Earlier feature', published_at: '2026-11-28T09:00:00Z' };
  const { manager } = fixture(async () => ({ ok: true, json: async () => [earlier, newest, { ...earlier, tag_name: 'v0.2.1-beta.16' }, { ...earlier, draft: true, tag_name: 'v0.2.1-beta.19' }] }));
  const result = await manager.check();
  assert.equal(result.version, newest.tag_name);
  assert.equal(result.notes, newest.body);
  assert.equal(result.publishedAt, newest.published_at);
  assert.equal(result.downloadBytes, asset.size);
  assert.equal(result.prerelease, true);
  assert.deepEqual(result.previousReleases.map(r => [r.version, r.notes]), [[earlier.tag_name, earlier.body]]);
});
test('Latest release notes remain readable after updating, without suggesting another install', async () => {
  const current = { ...release, tag_name: 'v0.2.1-beta.17', body: 'Your current changes' };
  const { manager } = fixture(async () => ({ ok: true, json: async () => [current] }));
  const result = await manager.check();
  assert.equal(result.available, false);
  assert.equal(result.installable, false);
  assert.equal(result.notes, current.body);
  assert.equal(result.downloadBytes, null);
  assert.deepEqual(result.previousReleases, []);
});
test('Checksum failure never changes files or launches updater', async () => {
  const { manager, root } = fixture(async url => String(url).includes('api.github.com') ? { ok: true, json: async () => [release] } : { ok: true, body: (async function* () { yield Buffer.from('wrong'); })() });
  await assert.rejects(manager.update(), /checksum/);
  assert.deepEqual(fs.readdirSync(root), ['package.json']);
});
test('Untrusted release URL is rejected before download', async () => {
  const { manager } = fixture(async () => ({ ok: true, json: async () => [{ ...release, assets: [{ ...asset, browser_download_url: 'https://evil.example/release.zip' }] }] }));
  await assert.rejects(manager.update(), /Untrusted/);
});
