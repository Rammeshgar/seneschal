'use strict';

const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const vm=require('node:vm');
const {allowedRoute}=require('../scripts/private-access-policy.cjs');
const {canonicalProject}=require('../scripts/memory-integration.cjs');
const root=path.join(__dirname,'..');
const source=fs.readFileSync(path.join(root,'server.js'),'utf8');
const html=fs.readFileSync(path.join(root,'app','index.html'),'utf8');
const integration=fs.readFileSync(path.join(root,'scripts','memory-integration.cjs'),'utf8');

test('reference scope is a bounded PC-local route; phone clients cannot manage or claim it',()=>{
  for(const method of ['GET','POST','PATCH','DELETE','PUT']) assert.equal(allowedRoute(method,'/workspace/task-reference-scope'),false);
  const route=source.slice(source.indexOf("if (pathname === '/workspace/task-reference-scope')"),source.indexOf("if (pathname === '/workspace/unattended-document')"));
  assert.match(route,/request\.method !== 'POST'/);
  assert.match(route,/localPreferenceBoundary\(request, publicPort\)/);
  assert.match(route,/request\.headers\['x-seneschal-phone-memory'\] !== undefined/);
  assert.match(route,/readMemoryJson\(request, 512 \* 1024\)/);
  assert.ok(route.indexOf('localPreferenceBoundary(')<route.indexOf('taskReferenceScope.act('));
  assert.doesNotMatch(route,/\.claim\(|\/permission\/|\.writeFile|\.readFile|tool.*allow/);
  const memoryHandler=source.slice(source.indexOf('async function handleMemory('),source.indexOf('function handleWorkspaceEndpoint('));
  assert.match(memoryHandler,/Object\.hasOwn\(body,'referenceScopeId'\) && \(remote \|\| request\.headers\['x-seneschal-phone-memory'\] !== undefined \|\| shuttingDown\)/);
  assert.ok(memoryHandler.indexOf("Object.hasOwn(body,'referenceScopeId')")<memoryHandler.indexOf('memory.send('));
  assert.match(source,/taskReferenceScope\?\.dispose\?\.\(\)/);
  assert.match(source,/referenceScope:taskReferenceScope/);
  assert.match(integration,/const claimed = referenceScope\.claim\(/);
  assert.doesNotMatch(integration,/\/permission\//);
});

test('both local scoped document interfaces have exact packaged static mappings',()=>{
  for(const name of ['task-reference-scope','unattended-documents']) {
    for(const extension of ['js','css']) {
      const file=`${name}.${extension}`;
      assert.ok(html.includes(`/workspace/${file}`),`missing HTML reference for ${file}`);
      assert.ok(source.includes(`['/workspace/${file}', ['${file}',`),`server static mapping missing for ${file}`);
      assert.ok(fs.statSync(path.join(root,'app',file)).size>0);
      assert.equal(allowedRoute('POST',`/workspace/${file}`),false);
    }
  }
});

test('scope creation verifies the actual ordinary parentless engine conversation using one read-only synthetic lookup',async()=>{
  const start=source.indexOf('function isInternalMemorySession('),end=source.indexOf('// Volatile selected text copies;',start);
  assert.ok(start>=0&&end>start,'scope resolver source must be present');
  const calls=[],session={id:'ses_fixture',directory:'/home/fixture/project',title:'Ordinary Build'};
  let actual=session,board=null,responseStatus=200;
  const resolve=vm.runInNewContext(source.slice(start,end)+'\nresolveTaskReferenceSession',{
    canonicalProject,wslDistribution:'Ubuntu',URLSearchParams,readAgentBoard:()=>board,
    memoryEngineRequest:async req=>{calls.push(req);return{status:responseStatus,data:actual};}
  });
  assert.equal(await resolve(session.id,session.directory),session);
  assert.equal(calls.length,1);assert.equal(calls[0].method,'GET');
  assert.equal(calls[0].url,`/session/${session.id}?${new URLSearchParams({directory:session.directory})}`);
  assert.equal(calls[0].limit,512*1024);assert.equal(calls[0].body,undefined);
  for(const candidate of [
    {...session,id:'ses_other'},{...session,directory:'/home/fixture/sibling'},
    {...session,parentID:'ses_board_parent'},{...session,title:'Creator · sample'},
    {...session,title:'[Board] fixture'},{...session,title:'[Unattended docs] fixture'},
    {...session,directory:'/mnt/c/fixture/data/unattended-documents/workspace'}
  ]) {
    actual=candidate;
    await assert.rejects(resolve(session.id,candidate.directory.endsWith('/unattended-documents/workspace')?candidate.directory:session.directory),/Select the exact ordinary conversation/);
  }
  actual=session;
  await assert.rejects(resolve(session.id,session.directory+'/.'),/Select the exact ordinary conversation/,'lexical equivalence is insufficient');
  board={architectSessionID:session.id};
  await assert.rejects(resolve(session.id,session.directory),/Select the exact ordinary conversation/);
  board={agents:[{sessionID:session.id,imported:false}]};
  await assert.rejects(resolve(session.id,session.directory),/Select the exact ordinary conversation/);
  board=null;responseStatus=503;
  await assert.rejects(resolve(session.id,session.directory),/Select the exact ordinary conversation/);
  assert.ok(calls.every(call=>call.method==='GET'&&call.body===undefined));
});
