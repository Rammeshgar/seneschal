'use strict';
const test = require('node:test'), assert = require('node:assert/strict'), fs = require('node:fs'), os = require('node:os'), path = require('node:path');
const schema = require('../app/extensions-schema.js'), { createExtensions } = require('../scripts/extensions-manager.cjs'), { allowedRoute } = require('../scripts/private-access-policy.cjs');
const { PassThrough } = require('node:stream');
function fixture(t) {
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'seneschal-panels-')); t.after(() => { const resolved = path.resolve(directory); assert.equal(path.dirname(resolved), path.resolve(os.tmpdir())); assert.ok(path.basename(resolved).startsWith('seneschal-panels-')); fs.rmSync(resolved, { recursive: true, force: true }); });
  const manager = createExtensions({ directory });
  const change = body => manager.change({ revision: manager.snapshot().revision, ...body });
  const install = manifest => { const validated = change({ action: 'validate', manifest }); return change({ action: 'install', id: manifest.id, manifest, hash: validated.hash }); };
  return { manager, directory, change, install };
}
test('extension lifecycle persists notes, disables, survives restart and removes only its own panel', t => {
  const f = fixture(t); f.install(schema.sample);
  let record = f.manager.snapshot().extensions[0];
  f.change({ action: 'data', id: record.id, hash: record.activeHash, data: { notes: 'Private test note', tasks: [true, false, false] } });
  f.change({ action: 'enabled', id: record.id, enabled: false });
  const restarted = createExtensions({ directory: f.directory }); record = restarted.snapshot().extensions[0];
  assert.equal(record.enabled, false); assert.equal(record.data.notes, 'Private test note'); assert.deepEqual(record.data.tasks, [true, false, false]);
  f.change({ action: 'remove', id: record.id }); assert.deepEqual(f.manager.snapshot().extensions, []);
});
test('preview hash binds the installed version and stale windows cannot overwrite newer data', t => {
  const f = fixture(t), manifest = structuredClone(schema.sample), checked = f.change({ action: 'validate', manifest });
  manifest.name = 'Changed after review'; assert.throws(() => f.change({ action: 'install', manifest, hash: checked.hash }), /preview changed/);
  assert.equal(f.manager.snapshot().extensions.length, 0); f.install(schema.sample);
  const before = f.manager.snapshot(), record = before.extensions[0];
  f.change({ action: 'data', id: record.id, hash: record.activeHash, data: { notes: 'newer' } });
  assert.throws(() => f.manager.change({ action: 'data', revision: before.revision, id: record.id, hash: record.activeHash, data: { notes: 'stale' } }), /another window/);
  assert.equal(f.manager.snapshot().extensions[0].data.notes, 'newer');
});
test('updates and rollback retain compatible notes and checklist items, without reusing changed timer state', t => {
  const f = fixture(t); f.install(schema.sample); let record = f.manager.snapshot().extensions[0], oldHash = record.activeHash;
  f.change({ action: 'data', id: record.id, hash: record.activeHash, data: { notes: 'Keep this', tasks: [true, false, false], focus: Date.now() + 60000 } });
  const next = structuredClone(schema.sample); next.name = 'Updated'; next.blocks[0].label = 'Renamed note'; next.blocks[1].items.reverse(); next.blocks[2].minutes = 15; f.install(next);
  record = f.manager.snapshot().extensions[0]; assert.equal(record.data.notes, 'Keep this'); assert.deepEqual(record.data.tasks, [false, false, true]); assert.equal(record.data.focus, undefined);
  assert.throws(() => f.change({ action: 'data', id: record.id, hash: oldHash, data: {} }), /version changed/);
  f.change({ action: 'restore', id: record.id, hash: oldHash }); record = f.manager.snapshot().extensions[0];
  assert.equal(record.data.notes, 'Keep this'); assert.deepEqual(record.data.tasks, [true, false, false]); assert.equal(record.activeHash, oldHash);
});
test('schema refuses executable fields, capabilities, duplicate blocks, invalid types and unbounded values', () => {
  for (const input of [{ ...schema.sample, script: 'alert(1)' }, { ...schema.sample, capabilities: ['files'] }, { ...schema.sample, id: '../escape' }, { ...schema.sample, blocks: [schema.sample.blocks[0], schema.sample.blocks[0]] }, { ...schema.sample, blocks: [{ id:'bad', type:'iframe', label:'bad' }] }, { ...schema.sample, blocks: [{ id:'bad', type:'timer', label:'bad', minutes:Infinity }] }]) assert.throws(() => schema.validate(input));
  assert.throws(() => schema.data(schema.sample, { notes: 'x'.repeat(16001) })); assert.throws(() => schema.data(schema.sample, { tasks: [true] })); assert.throws(() => schema.data(schema.sample, { extra: 'value' }));
});
test('bounded history, package integrity and corrupt storage fail without touching other files', t => {
  const f = fixture(t); for (let i = 0; i < 7; i++) f.install({ ...schema.sample, name: 'Revision ' + i });
  assert.equal(f.manager.snapshot().extensions[0].versions.length, 5);
  const file = path.join(f.directory, 'registry.json'), saved = JSON.parse(fs.readFileSync(file)); saved.extensions[0].versions[0].manifest.name = 'tampered'; fs.writeFileSync(file, JSON.stringify(saved));
  assert.throws(() => createExtensions({ directory: f.directory }).snapshot(), /version check/);
});
test('paired phone policy allows bounded Creator management without wider workspace paths', () => {
  for (const asset of ['appearance.js', 'extensions-schema.js', 'creator.js', 'creator.css']) assert.equal(allowedRoute('GET', '/workspace/' + asset), true);
  assert.equal(allowedRoute('GET', '/workspace/extensions'), true); assert.equal(allowedRoute('POST', '/workspace/extensions/data'), true);
  assert.equal(allowedRoute('POST', '/workspace/extensions'), true); assert.equal(allowedRoute('POST', '/workspace/extensions/install'), false);
});
test('the data-only HTTP endpoint rejects installation and cross-origin writes before mutation', async t => {
  const f = fixture(t); f.install(schema.sample); const revision = f.manager.snapshot().revision;
  async function call(route, body, origin = 'http://127.0.0.1:4196') {
    const request = new PassThrough(); request.method = 'POST'; request.headers = { host:'127.0.0.1:4196', origin, 'content-type':'application/json' };
    const result = new Promise(resolve => f.manager.handle(request, {}, route, (_, status, value) => resolve({status,value})));
    request.end(JSON.stringify(body)); return result;
  }
  const denied = await call('/workspace/extensions/data', { action:'install',revision,manifest:schema.sample }); assert.equal(denied.status,403);
  const foreign = await call('/workspace/extensions', {action:'remove',revision,id:schema.sample.id}, 'https://foreign.invalid'); assert.equal(foreign.status,403);
  assert.equal(f.manager.snapshot().revision,revision); assert.equal(f.manager.snapshot().extensions.length,1);
});


test('every Creator template is a bounded valid panel, with explicit left/right placement', () => {
  for(const template of Object.values(schema.templates)) assert.doesNotThrow(()=>schema.validate(template));
  assert.equal(schema.validate(schema.templates.calculator).placement,'left');
  assert.throws(()=>schema.validate({...schema.sample,placement:'overlay'}),/placement/);
  assert.throws(()=>schema.validate({...schema.sample,blocks:[{id:'code',type:'calculator',label:'bad',script:'alert(1)'}]}));
});
test('calculator uses arithmetic precedence, functions and bounded parsing without evaluating code', () => {
  for(const [expression,value] of [['2+3*4',14],['(24+6)×1.2',36],['2^3^2',512],['-2^2',-4],['2^-2',.25],['max(2, sqrt(81))',9],['round(pi)',3],['13%5',3],['abs(-4)+min(3,2)',6]]) assert.equal(schema.calculate(expression),value,expression);
  for(const expression of ['window.alert(1)','constructor(1)','1/0','sqrt(-1)','2**3','min()','2 3','1e309','2+'.repeat(200),'('.repeat(30)+'1'+')'.repeat(30)]) assert.throws(()=>schema.calculate(expression),undefined,expression);
});
test('adjustable timer state, counter bounds and form state persist and migrate by contract', t => {
  const f=fixture(t),manifest={...schema.templates.tracker,blocks:[...schema.templates.tracker.blocks,{id:'focus',type:'timer',label:'Focus',minutes:25}]};
  f.install(manifest);let record=f.manager.snapshot().extensions[0];
  const timer={minutes:15,deadline:null,remainingSeconds:400};
  f.change({action:'data',id:record.id,hash:record.activeHash,data:{goal:4,entry:{topic:'Work',energy:'High',reviewed:true},focus:timer}});
  const next=structuredClone(manifest);next.blocks[1].fields=next.blocks[1].fields.filter(v=>v.id!=='energy');next.blocks[0].max=3;f.install(next);record=f.manager.snapshot().extensions[0];
  assert.equal(record.data.goal,undefined);assert.deepEqual(record.data.entry,{topic:'Work',reviewed:true});assert.deepEqual(record.data.focus,timer);
  assert.throws(()=>schema.data(manifest,{goal:999}),/counter/);
  assert.throws(()=>schema.data(manifest,{entry:{energy:'Invalid'}}),/choice/);
  assert.throws(()=>schema.data(manifest,{entry:{reviewed:'true'}}),/checkbox/);
  assert.throws(()=>schema.data(manifest,{focus:{minutes:0,deadline:null,remainingSeconds:0}}),/timer/);
});
test('tables and forms reject malformed shapes and unknown capability fields', () => {
  for(const block of [
   {id:'t',type:'table',label:'bad',columns:['one'],rows:[['a','b']]},
   {id:'f',type:'form',label:'bad',fields:[{id:'x',type:'file',label:'Upload'}]},
   {id:'f',type:'form',label:'bad',fields:[{id:'x',type:'select',label:'Pick',options:[]}]},
   {id:'f',type:'form',label:'bad',fields:[{id:'x',type:'text',label:'One'},{id:'x',type:'text',label:'Two'}]},
   {id:'n',type:'counter',label:'bad',min:10,max:5},
  ]) assert.throws(()=>schema.validate({...schema.sample,blocks:[block]}));
  assert.equal(allowedRoute('GET','/workspace/guide.js'),true);
});


test('workspace designs validate bounded whole-platform settings and reject code or hidden approvals', () => {
 const manifest={schemaVersion:1,id:'my-workspace',name:'My workspace',blocks:[],workspace:{...schema.workspaceDefaults,contentWidth:1100,homeTitle:'My studio'}};
 assert.equal(schema.validate(manifest).workspace.contentWidth,1100);
 for(const workspace of [{...manifest.workspace,leftWidth:999},{...manifest.workspace,accent:'url(https://bad)'},{...manifest.workspace,script:'alert(1)'},{...manifest.workspace,leftOrder:['projects']},{...manifest.workspace,hiddenSections:['permissions']}]) assert.throws(()=>schema.validate({...manifest,workspace}));
 for(const placement of schema.placements)assert.equal(schema.validate({...schema.templates.calculator,placement}).placement,placement);
});
test('workspace activation and rollback are exclusive while keeping separate feature panels',t=>{
 const f=fixture(t);f.install(schema.sample);
 const first={schemaVersion:1,id:'workspace-one',name:'One',blocks:[],workspace:{...schema.workspaceDefaults,contentWidth:1000}};f.install(first);
 let state=f.manager.snapshot(),oldHash=state.extensions.find(x=>x.id===first.id).activeHash;
 f.install({...first,workspace:{...first.workspace,contentWidth:1200}});
 f.install({...first,id:'workspace-two',name:'Two'});state=f.manager.snapshot();assert.equal(state.extensions.find(x=>x.id==='notes-and-focus').enabled,true);assert.equal(state.extensions.find(x=>x.id==='workspace-one').enabled,false);assert.equal(state.extensions.find(x=>x.id==='workspace-two').enabled,true);
 f.change({action:'restore',id:'workspace-one',hash:oldHash});state=f.manager.snapshot();assert.equal(state.extensions.find(x=>x.id==='workspace-two').enabled,false);assert.equal(state.extensions.find(x=>x.id==='workspace-one').enabled,true);
 f.change({action:'enabled',id:'workspace-one',enabled:false});assert.equal(f.manager.snapshot().extensions.filter(x=>x.enabled&&x.versions.find(v=>v.hash===x.activeHash).manifest.workspace).length,0);
});
