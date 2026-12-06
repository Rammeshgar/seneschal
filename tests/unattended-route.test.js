'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const { allowedRoute } = require('../scripts/private-access-policy.cjs');
const source = fs.readFileSync(path.join(__dirname, '..', 'server.js'), 'utf8');
// Test only the transport's pure request validator, never start or contact a
// real OpenCode host. The server wiring checks below remain source-only.
const definition = source.slice(source.indexOf('function unattendedEngineTarget('), source.indexOf('const unattendedDirectory ='));
const validate = vm.runInNewContext(definition + '\nunattendedEngineTarget', { path, URLSearchParams });
const workspace = '/mnt/c/Fixture/data/unattended-documents/workspace';
const parent = '/home/fixture/selected-project';
const query = (route, directory = workspace) => `${route}?${new URLSearchParams({ directory })}`;
const sessionID = 'ses_fixture', item = `/session/${sessionID}`;
const denied = { title:'[Unattended docs] doc_0123456789abcdef0123456789abcdef', permission:[{permission:'*',pattern:'*',action:'deny'}] };
const prompt = { messageID:'msg_0123456789ab0123456789ABcd', agent:'plan', tools:{'*':false}, model:{providerID:'fixture',modelID:'fixture/model'}, system:'Text-only fixture.', parts:[{type:'text',text:'Summarize this sample.'}] };

test('document task is a PC-only bounded authenticated route, never a phone gateway operation', () => {
  for (const method of ['GET','POST','PATCH','DELETE','PUT']) assert.equal(allowedRoute(method, '/workspace/unattended-document'), false);
  const route = source.slice(source.indexOf("if (pathname === '/workspace/unattended-document')"), source.indexOf("if (pathname === '/workspace/desktop-companion')"));
  assert.match(route, /request\.method !== 'POST'/);
  assert.match(route, /localPreferenceBoundary\(request, publicPort\)/);
  assert.match(route, /readMemoryJson\(request, 512 \* 1024\)/);
  assert.ok(route.indexOf('localPreferenceBoundary(') < route.indexOf('unattendedDocuments.act('));
  assert.match(source, /path\.win32\.join\(absolute, 'unattended-documents', 'workspace'\)/);
  assert.match(source, /unattendedDocuments\?\.dispose\(\)/);
});

test('engine transport accepts only the expected local read, no-tool task, result and stop calls', () => {
  for (const [method, url, body] of [
    ['GET','/global/health',undefined], ['GET',query(item,parent),undefined], ['GET',query(item),undefined],
    ['POST',query('/session'),denied], ['POST',query(`${item}/prompt_async`),prompt],
    ['GET',query(`${item}/message`),undefined], ['POST',query(`${item}/abort`),undefined]
  ]) assert.equal(validate(method,url,body,workspace),url);

  // Generic proxy paths, malformed/unknown parameters, or project-directed
  // writes must be refused before the transport is used.
  for (const [method,url,body] of [
    ['POST',query('/session',parent),denied], ['POST',query(`${item}/prompt_async`,parent),prompt],
    ['GET',query(`${item}/message`,parent),undefined], ['POST',query(`${item}/abort`,parent),undefined],
    ['POST',query(`${item}/command`),{}], ['POST',query('/permission/fixture/reply'),{}],
    ['GET',`${query(item)}&directory=${encodeURIComponent(parent)}`,undefined], ['GET',`${query(item)}&extra=1`,undefined],
    ['GET','https://fixture.invalid/global/health',undefined], ['GET',query(item,'/home/fixture/../other'),undefined],
    ['GET',query('/session/ses%2Ffixture'),undefined], ['GET','/global/health?directory=fixture',undefined],
    ['GET',query(`${item}/message`),{}], ['POST',query(`${item}/abort`),{}]
  ]) assert.equal(validate(method,url,body,workspace),null);
  assert.equal(validate('GET','/global/health',undefined,null),null);
});

test('the adapter refuses any wider session rule, tool, attachment, ID layout or agent override', () => {
  for (const body of [ { ...denied, title:'Ordinary session' }, { ...denied, parentID:sessionID }, { ...denied, permission:[] }, { ...denied, permission:[{...denied.permission[0],action:'allow'}] }, { ...denied, permission:[...denied.permission,{permission:'*',pattern:'*',action:'deny'}] } ]) assert.equal(validate('POST',query('/session'),body,workspace),null);
  for (const body of [ { ...prompt, messageID:'msg_0123456789abcdef0123456789abcdef' }, { ...prompt, agent:'build' }, { ...prompt, tools:{'*':false,read:true} }, { ...prompt, tools:{'*':true} }, { ...prompt, parts:[{type:'file',text:'fixture'}] }, { ...prompt, parts:[...prompt.parts,...prompt.parts] }, { ...prompt, extra:true } ]) assert.equal(validate('POST',query(`${item}/prompt_async`),body,workspace),null);
});
