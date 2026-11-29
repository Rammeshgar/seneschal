'use strict';
const fs = require('node:fs'), path = require('node:path'), crypto = require('node:crypto');
const schema = require('../app/extensions-schema.js');
const hash = manifest => crypto.createHash('sha256').update(JSON.stringify(manifest)).digest('hex');
function migrate(previous, manifest, data) {
  const result = {};
  for (const block of manifest.blocks) {
    const old = previous?.blocks.find(b => b.id === block.id && b.type === block.type);
    if (!old || !Object.hasOwn(data, block.id)) continue;
    if (block.type === 'counter' && data[block.id] >= block.min && data[block.id] <= block.max) result[block.id] = data[block.id];
    if (block.type === 'form') {
      const compatible = {};
      for (const field of block.fields) { const prior = old.fields.find(f => f.id === field.id && f.type === field.type); if (prior && Object.hasOwn(data[block.id], field.id) && (field.type !== 'select' || field.options.includes(data[block.id][field.id]) || data[block.id][field.id] === '')) compatible[field.id] = data[block.id][field.id]; }
      result[block.id] = compatible;
    }
    if (block.type === 'notes') result[block.id] = data[block.id];
    if (block.type === 'checklist') result[block.id] = block.items.map(item => Boolean(data[block.id][old.items.indexOf(item)]));
    if (block.type === 'timer' && old.minutes === block.minutes) result[block.id] = data[block.id];
  }
  return schema.data(manifest, result);
}
function createExtensions({ directory }) {
  const file = path.join(directory, 'registry.json');
  let current = null;
  function regular(target, folder = false) {
    const item = fs.lstatSync(target);
    if (item.isSymbolicLink() || (folder ? !item.isDirectory() : !item.isFile())) throw Error('Extension storage must use ordinary files and folders.');
  }
  function load() {
    if (current) return current;
    fs.mkdirSync(directory, { recursive: true }); regular(directory, true);
    if (!fs.existsSync(file)) return current = { revision: 0, extensions: [] };
    regular(file);
    if (fs.statSync(file).size > 2 * 1024 * 1024) throw Error('Extension storage is too large.');
    const value = JSON.parse(fs.readFileSync(file, 'utf8'));
    if (!Number.isSafeInteger(value.revision) || !Array.isArray(value.extensions) || value.extensions.length > 12) throw Error('Extension storage could not be read.');
    const ids = new Set();
    for (const record of value.extensions) {
      if (!Array.isArray(record.versions) || !record.versions.length || record.versions.length > 5 || typeof record.enabled !== 'boolean' || ids.has(record.id)) throw Error('Invalid extension history.');
      ids.add(record.id);
      for (const version of record.versions) {
        version.manifest = schema.validate(version.manifest);
        if (version.manifest.id !== record.id || hash(version.manifest) !== version.hash) throw Error('Extension version check failed.');
      }
      const version = record.versions.find(v => v.hash === record.activeHash); if (!version) throw Error('Active extension version is missing.');
      record.data = schema.data(version.manifest, record.data);
    }
    return current = value;
  }
  function snapshot() { return structuredClone(load()); }
  function commit(value) {
    if (Buffer.byteLength(JSON.stringify(value)) > 2 * 1024 * 1024) throw Error('Extension storage is full. Shorten notes or remove an unused panel.');
    regular(directory, true); if (fs.existsSync(file)) regular(file);
    const temporary = path.join(directory, `registry-${crypto.randomBytes(10).toString('hex')}.tmp`);
    fs.writeFileSync(temporary, JSON.stringify(value, null, 2), { flag: 'wx', mode: 0o600 });
    try { fs.renameSync(temporary, file); } catch (error) { fs.unlinkSync(temporary); throw error; }
    current = value; return snapshot();
  }
  function change(body) {
    if (body?.action === 'validate') { const manifest = schema.validate(body.manifest); return { manifest, hash: hash(manifest), access: 'Local panel data only. No files, network, microphone or provider keys.' }; }
    const next = snapshot();
    if (body?.revision !== next.revision) { const error = Error('Extensions changed in another window. Reload the list before saving; your draft is still here.'); error.statusCode = 409; throw error; }
    const record = next.extensions.find(item => item.id === (body.id || body.manifest?.id));
    if (body.action === 'install') {
      const manifest = schema.validate(body.manifest), digest = hash(manifest);
      const old = record?.versions.find(v => v.hash === record.activeHash)?.manifest;
      if (body.hash !== digest) throw Error('The preview changed. Validate and review it again before installing.');
      let target = next.extensions.find(item => item.id === manifest.id);
      if (!target) {
        if (next.extensions.length >= 12) throw Error('Remove an extension before adding another. The limit is 12.');
        target = { id: manifest.id, enabled: true, versions: [], activeHash: '', data: {} }; next.extensions.push(target);
      }
      if (!target.versions.some(version => version.hash === digest)) target.versions.unshift({ hash: digest, manifest, createdAt: new Date().toISOString() });
      target.versions = target.versions.slice(0, 5); target.activeHash = digest; target.enabled = true;
      // Keep data only when its block contract is identical across versions.
      target.data = migrate(old, manifest, target.data);
      if(manifest.workspace) for(const other of next.extensions) if(other!==target && other.versions.find(v=>v.hash===other.activeHash).manifest.workspace)other.enabled=false;
    } else {
      if (!record) throw Error('Extension was not found.');
      if (body.action === 'enabled') { if (typeof body.enabled !== 'boolean') throw Error('Invalid enabled state.'); record.enabled = body.enabled; if(body.enabled && record.versions.find(v=>v.hash===record.activeHash).manifest.workspace)for(const other of next.extensions)if(other!==record && other.versions.find(v=>v.hash===other.activeHash).manifest.workspace)other.enabled=false; }
      else if (body.action === 'remove') next.extensions = next.extensions.filter(item => item !== record);
      else if (body.action === 'restore') {
        const saved = record.versions.find(v => v.hash === body.hash);
        if (!saved) throw Error('That version is unavailable.');
        record.data = migrate(record.versions.find(v => v.hash === record.activeHash).manifest, saved.manifest, record.data);
        record.activeHash = body.hash; record.enabled = true;
        if(saved.manifest.workspace)for(const other of next.extensions)if(other!==record && other.versions.find(v=>v.hash===other.activeHash).manifest.workspace)other.enabled=false;
      } else if (body.action === 'data') {
        if (body.hash !== record.activeHash) throw Error('The panel version changed. Reload it before saving.');
        record.data = schema.data(record.versions.find(v => v.hash === record.activeHash).manifest, body.data);
      } else throw Error('Unknown extension action.');
    }
    next.revision++; return commit(next);
  }
  function handle(request, response, pathname, json) {
    if (!['/workspace/extensions', '/workspace/extensions/data','/workspace/extensions/revision'].includes(pathname)) return false;
    if(pathname.endsWith('/revision')){if(request.method!=='GET')json(response,405,{error:'Method not allowed'});else try{json(response,200,{revision:load().revision});}catch{json(response,503,{error:'Extension storage unavailable.'});}return true;}
    if (pathname.endsWith('/data') && request.method !== 'POST') { json(response, 405, { error: 'Method not allowed' }); return true; }
    if (request.method === 'GET') { try { json(response, 200, snapshot()); } catch { json(response, 503, { error: 'Extension storage is unavailable. Chat still works.' }); } return true; }
    if (request.method !== 'POST') { json(response, 405, { error: 'Method not allowed' }); return true; }
    // Paired phones use the same bounded, data-only manifest management contract.
    const origin = request.headers.origin;
    if (origin && origin !== `http://${request.headers.host}`) { json(response, 403, { error: 'Open Creator from this Seneschal window.' }); return true; }
    if (!String(request.headers['content-type'] || '').startsWith('application/json')) { json(response, 415, { error: 'JSON is required.' }); return true; }
    let bytes = 0, chunks = [], oversized = false;
    const limit = pathname.endsWith('/data') ? 192 * 1024 : 65536;
    request.on('data', chunk => { bytes += chunk.length; if (bytes > limit) { oversized = true; chunks = []; } else if (!oversized) chunks.push(chunk); });
    request.on('end', () => {
      if (oversized) return json(response, 413, { error: 'Extension request exceeds its size limit. Shorten the document or notes.' });
      try {
        const body = JSON.parse(Buffer.concat(chunks).toString('utf8'));
        if (pathname.endsWith('/data') && body.action !== 'data') return json(response, 403, { error: 'This route only saves panel data.' });
        json(response, 200, change(body));
      }
      catch (error) { json(response, error.statusCode || 400, { error: error.message }); }
    });
    request.on('error', () => {}); return true;
  }
  return { snapshot, change, handle };
}
module.exports = { createExtensions, hash };
