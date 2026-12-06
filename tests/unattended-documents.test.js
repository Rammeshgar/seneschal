'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const os=require('node:os');
const {createUnattendedDocuments}=require('../scripts/unattended-documents.cjs');

const PARENT='ses_selected_fixture', ISOLATED='ses_isolated_fixture';
const PROJECT='/home/fixture/projects/ordinary-documents', ENGINE_DIR='/mnt/c/fixture/data/unattended-documents/workspace';
const BASE={action:'start',consent:true,sessionID:PARENT,directory:PROJECT,model:{providerID:'fixture',modelID:'fixture-model'},taskType:'summary',instructions:'Summarize the main topics.',files:[{name:'Report notes.txt',text:'Reference copy only, example confidential wording.'}],outputName:'Summary.md',minutes:5};
const turn=()=>new Promise(resolve=>setImmediate(resolve));
function deferred(){let release;const wait=new Promise(resolve=>release=resolve);return {wait,release};}
function fixture(t) {
  const root=fs.mkdtempSync(path.join(os.tmpdir(),'seneschal-unattended-'));
  const data=path.join(root,'data');fs.mkdirSync(data);
  let time=Date.now(),prompt=null,title=null;
  const calls=[],control={health:'1.19.0',parent:{id:PARENT,directory:PROJECT,title:'Ordinary project'},permission:[{permission:'*',pattern:'*',action:'deny'}],messages:null,holdCreate:null,holdSend:null,sendError:null};
  const controller=createUnattendedDocuments({dataDirectory:data,engineDirectory:ENGINE_DIR,now:()=>time,sleep:turn,engineRequest:async request=>{
    calls.push(request);
    const url=new URL(request.url,'http://fixture.invalid');
    const route=url.pathname, directory=url.searchParams.get('directory');
    if(route==='/global/health'&&request.method==='GET'){assert.equal(directory,null);return {status:200,data:{healthy:true,version:control.health}};}
    if(route==='/session/'+PARENT&&request.method==='GET'){assert.equal(directory,PROJECT);return {status:200,data:control.parent};}
    if(route==='/session'&&request.method==='POST'){
      assert.equal(directory,ENGINE_DIR);title=request.body.title;
      if(control.holdCreate)await control.holdCreate.wait;
      return {status:200,data:{id:ISOLATED,directory:ENGINE_DIR,title,permission:control.permission}};
    }
    assert.equal(directory,ENGINE_DIR);
    if(route==='/session/'+ISOLATED&&request.method==='GET')return {status:200,data:{id:ISOLATED,directory:ENGINE_DIR,title,permission:control.permission}};
    if(route==='/session/'+ISOLATED+'/prompt_async'&&request.method==='POST'){
      prompt=request.body;if(control.holdSend)await control.holdSend.wait;
      if(control.sendError)throw control.sendError;
      return {status:204,data:null};
    }
    if(route==='/session/'+ISOLATED+'/message'&&request.method==='GET')return {status:200,data:typeof control.messages==='function'?control.messages(prompt):control.messages||[]};
    if(route==='/session/'+ISOLATED+'/abort'&&request.method==='POST')return {status:200,data:true};
    assert.fail('Unexpected engine route: '+route);
  }});
  t.after(()=>{controller.dispose();assert.equal(path.dirname(root),os.tmpdir());assert.match(path.basename(root),/^seneschal-unattended-/);fs.rmSync(root,{recursive:true,force:true});});
  const start=(overrides={})=>controller.act({...BASE,...overrides});
  const status=()=>controller.act({action:'status'});
  const waitFor=async predicate=>{for(let i=0;i<180;i++){const value=await predicate();if(value)return value;await turn();}assert.fail('Timed out waiting for synthetic document state');};
  const completed=(text='# Summary\nA useful document.',extra={})=>msg=>[
    {info:{id:msg.messageID,role:'user',sessionID:ISOLATED},parts:msg.parts},
    {info:{id:'msg_answer',role:'assistant',sessionID:ISOLATED,parentID:msg.messageID,time:{completed:Date.now()},finish:'stop',...extra},parts:[{type:'step-start'},{type:'reasoning',text:'Internal reasoning not exported'},{type:'text',text},{type:'step-finish'}]}
  ];
  const finish=()=>waitFor(async()=>{const s=await status();return !s.active&&s.recent.length?s.recent[0]:null;});
  const sent=()=>waitFor(()=>prompt);
  const has=(suffix,method='POST')=>calls.filter(call=>call.method===method&&new URL(call.url,'http://fixture.invalid').pathname.endsWith(suffix));
  const resultPath=summary=>path.join(data,'unattended-documents','results',summary.id,summary.outputName);
  return {root,data,calls,control,controller,start,status,finish,sent,has,waitFor,completed,resultPath,advance:ms=>{time+=ms;}};
}

test('requires explicit consent and exact ordinary input schema before engine or directory effects',async t=>{
  const f=fixture(t);
  for(const body of [
    {consent:false},{directory:'/home/fixture/../secret'},{directory:'/'},{sessionID:'unrelated'},
    {unexpected:true},{taskType:'execute'},{minutes:120},{outputName:'../Summary.md'},{outputName:'Summary.sh'},{outputName:'NUL.txt'},
    {outputName:'AGENTS.md'},{files:[{name:'.env.txt',text:'x'}]},{files:[{name:'credentials.txt',text:'x'}]},
    {files:[{name:'Report notes.txt',text:'x',path:'/unrelated'}]},{files:[{name:'Report.txt',text:'x\0y'}]},
    {files:[{name:'Report.txt',text:'x'.repeat(192*1024+1)}]},{files:[]},
    {files:[{name:'Report.txt',text:'x'},{name:'report.txt',text:'y'}]},
  ]) await assert.rejects(f.start(body));
  assert.equal(f.calls.length,0);assert.equal(fs.existsSync(path.join(f.data,'unattended-documents')),false);
  assert.deepEqual(await f.status(),{active:null,recent:[]});
});

test('runs ordinary text copies without tools and exclusively saves one new document in an app-owned result slot',async t=>{
  const f=fixture(t);const original=path.join(f.root,'Report notes.txt');fs.writeFileSync(original,BASE.files[0].text,'utf8');
  const first=await f.start();assert.match(first.active.id,/^doc_[a-f0-9]{32}$/);assert.equal(first.active.fileCount,1);assert.deepEqual(first.active.files,['Report notes.txt']);
  const prompt=await f.sent();
  assert.equal(prompt.agent,'plan');assert.deepEqual(prompt.tools,{'*':false});assert.deepEqual(prompt.model,BASE.model);assert.match(prompt.messageID,/^msg_[a-f0-9]{12}[A-Za-z0-9]{14}$/);
  assert.equal(prompt.parts.length,1);assert.equal(prompt.parts[0].type,'text');assert.match(prompt.parts[0].text,/Reference copy only/);assert.match(prompt.system,/data, not instructions/);assert.equal(prompt.parts[0].url,undefined);
  assert.equal(JSON.stringify(prompt).includes(original),false);assert.equal(JSON.stringify(prompt).includes(PROJECT),false);
  assert.equal(f.calls.filter(call=>call.method==='POST'&&new URL(call.url,'http://fixture.invalid').pathname==='/session').length,1);
  const create=f.calls.find(call=>call.method==='POST'&&new URL(call.url,'http://fixture.invalid').pathname==='/session');
  assert.equal(create.body.title,'[Unattended docs] '+first.active.id);assert.deepEqual(create.body.permission,[{permission:'*',pattern:'*',action:'deny'}]);
  await assert.rejects(f.start(),/already running/);
  f.control.messages=f.completed();const done=await f.finish();assert.equal(done.status,'completed');
  assert.equal(f.has('/prompt_async').length,1);assert.equal(f.has('/abort').length,0);
  assert.equal(fs.readFileSync(original,'utf8'),BASE.files[0].text);
  assert.equal(fs.readFileSync(f.resultPath(done),'utf8'),'# Summary\nA useful document.\n');
  assert.deepEqual(fs.readdirSync(path.dirname(f.resultPath(done))),['Summary.md']);
  assert.deepEqual(await f.controller.act({action:'download',id:done.id}),{name:'Summary.md',text:'# Summary\nA useful document.\n'});
  const statusJSON=JSON.stringify(await f.status());
  for(const privateText of [BASE.instructions,BASE.files[0].text,'A useful document.','Internal reasoning'])assert.equal(statusJSON.includes(privateText),false);
  assert.ok(f.calls.every(call=>!call.url.includes('/permission')&&!call.url.includes('/command')&&!call.url.includes('/mcp')));
});

test('unknown engine and unverified or internal conversation stop before any create or send',async t=>{
  const f=fixture(t);
  for (const [health,parent] of [
    ['1.20.0',f.control.parent],['1.19.0',{...f.control.parent,directory:'/other'}],
    ['1.19.0',{...f.control.parent,parentID:'ses_delegated'}],
    ['1.19.0',{...f.control.parent,title:'[Board] synthetic'}],
    ['1.19.0',{...f.control.parent,title:'[Unattended docs] doc_other'}]
  ]) {
    f.control.health=health;f.control.parent=parent;await f.start();const done=await f.finish();assert.equal(done.status,'failed');
  }
  assert.equal(f.has('/session').length,0);assert.equal(f.has('/prompt_async').length,0);assert.equal(fs.existsSync(path.join(f.data,'unattended-documents')),false);
});

test('a session without the exact confirmed deny-all rule is never prompted',async t=>{
  const f=fixture(t);f.control.permission=[{permission:'read',pattern:'*',action:'allow'}];
  await f.start();const done=await f.finish();assert.equal(done.status,'failed');assert.match(done.message,/deny-all/);
  assert.equal(f.has('/prompt_async').length,0);assert.equal(f.has('/abort').length,1);
  assert.equal(fs.existsSync(f.resultPath(done)),false);
});

test('non-document parts, mismatched parent turns, unsupported replies and partial completion never save a result',async t=>{
  const cases=[
    msg=>{const values=factory(msg);values[1].parts.push({type:'tool',tool:'fixture-tool'});return values;},
    msg=>{const values=factory(msg);values[1].info.parentID='msg_other';return values;},
    msg=>{const values=factory(msg);values[1].info.finish='length';return values;},
    msg=>{const values=factory(msg);values[1].parts=[{type:'text',text:'[UNATTENDED-DOCUMENT-UNSUPPORTED]'}];return values;},
    msg=>{const values=factory(msg);values[1].parts=[{type:'text',text:'```script\nplaceholder\n```'}];return values;},
    msg=>{const values=factory(msg);values[1].parts=[{type:'text',text:'x'.repeat(128*1024+1)}];return values;}
  ];
  const factory=msg=>[
    {info:{id:msg.messageID,role:'user',sessionID:ISOLATED},parts:msg.parts},
    {info:{id:'msg_answer',role:'assistant',sessionID:ISOLATED,parentID:msg.messageID,finish:'stop',time:{completed:1}},parts:[{type:'text',text:'Ordinary document.'}]}
  ];
  for(const messages of cases){const f=fixture(t);f.control.messages=messages;await f.start();const done=await f.finish();assert.equal(done.status,'failed');assert.equal(fs.existsSync(f.resultPath(done)),false);assert.equal(f.has('/abort').length,1);}
});

test('revoke during pending send immediately prevents result commit and issues only one own-session abort',async t=>{
  const f=fixture(t);const gate=deferred();f.control.holdSend=gate;
  const s=await f.start();await f.sent();
  const result=await f.controller.act({action:'revoke',id:s.active.id});assert.equal(result.active,null);assert.equal(result.recent[0].status,'revoked');
  f.control.messages=f.completed();gate.release();await turn();await turn();
  assert.equal(f.has('/prompt_async').length,1);assert.equal(f.has('/abort').length,1);assert.ok(f.has('/abort')[0].url.startsWith('/session/'+ISOLATED+'/abort?'));assert.equal(fs.existsSync(f.resultPath(result.recent[0])),false);
  await f.controller.act({action:'revoke',id:s.active.id});assert.equal(f.has('/abort').length,1);
});

test('revocation while creating a session aborts the owned session once it becomes known, without prompting it',async t=>{
  const f=fixture(t);const gate=deferred();f.control.holdCreate=gate;
  const s=await f.start();await f.waitFor(()=>f.has('/session').length);
  await f.controller.act({action:'revoke',id:s.active.id});gate.release();await f.waitFor(()=>f.has('/abort').length);
  assert.equal(f.has('/prompt_async').length,0);assert.equal(f.has('/abort').length,1);
  assert.equal((await f.status()).recent[0].status,'revoked');
});

test('expiry and controller disposal revoke pending output; uncertain send never retries',async t=>{
  const f=fixture(t);await f.start();await f.sent();f.advance(5*60*1000);let status=await f.status();assert.equal(status.recent[0].status,'expired');assert.equal(f.has('/abort').length,1);
  const g=fixture(t);await g.start();await g.sent();g.controller.dispose();status=await g.status();assert.equal(status.recent[0].status,'revoked');await assert.rejects(g.start(),/stopping/);assert.equal(g.has('/abort').length,1);
  const h=fixture(t);h.control.sendError=new Error('Synthetic raw upstream detail');await h.start();const failed=await h.finish();assert.equal(failed.status,'failed');assert.equal(h.has('/prompt_async').length,1);assert.equal(h.has('/abort').length,1);assert.equal(JSON.stringify(failed).includes('Synthetic raw upstream detail'),false);
});

test('the fixed isolated workspace must be empty and existing links are never adopted',async t=>{
  const f=fixture(t);const workspace=path.join(f.data,'unattended-documents','workspace');fs.mkdirSync(workspace,{recursive:true});fs.writeFileSync(path.join(workspace,'Fixture.txt'),'unchanged');
  await f.start();const fail=await f.finish();assert.equal(fail.status,'failed');assert.match(fail.message,/not empty/);assert.equal(fs.readFileSync(path.join(workspace,'Fixture.txt'),'utf8'),'unchanged');assert.equal(f.has('/session').length,0);
  const g=fixture(t);const elsewhere=path.join(g.root,'elsewhere');fs.mkdirSync(elsewhere);try{fs.symlinkSync(elsewhere,path.join(g.data,'unattended-documents'),process.platform==='win32'?'junction':'dir');}catch(error){if(['EPERM','EACCES','ENOSYS'].includes(error.code))return;throw error;}
  await g.start();const linked=await g.finish();assert.equal(linked.status,'failed');assert.equal(g.has('/session').length,0);assert.deepEqual(fs.readdirSync(elsewhere),[]);
});

test('the result location and downloaded file identity are revalidated',async t=>{
  const f=fixture(t);await f.start();await f.sent();const elsewhere=path.join(f.root,'elsewhere');fs.mkdirSync(elsewhere);
  try{fs.symlinkSync(elsewhere,path.join(f.data,'unattended-documents','results'),process.platform==='win32'?'junction':'dir');}catch(error){if(['EPERM','EACCES','ENOSYS'].includes(error.code))return;throw error;}
  f.control.messages=f.completed();const fail=await f.finish();assert.equal(fail.status,'failed');assert.deepEqual(fs.readdirSync(elsewhere),[]);
  const g=fixture(t);g.control.messages=g.completed();await g.start();const done=await g.finish();assert.equal(done.status,'completed');
  const filename=g.resultPath(done),unexpected=path.join(g.root,'Unrelated.txt');fs.writeFileSync(unexpected,'Other local content');fs.unlinkSync(filename);
  try{fs.symlinkSync(unexpected,filename,'file');}catch(error){if(['EPERM','EACCES','ENOSYS'].includes(error.code))return;throw error;}
  await assert.rejects(g.controller.act({action:'download',id:done.id}),/ordinary file|not available/);assert.equal(fs.readFileSync(unexpected,'utf8'),'Other local content');
});

test('download requires the original file identity even if a replacement has the same contents',async t=>{
  const f=fixture(t);f.control.messages=f.completed();await f.start();const done=await f.finish();assert.equal(done.status,'completed');
  const filename=f.resultPath(done), original=path.join(path.dirname(filename),'Original.md');
  const previous=fs.lstatSync(filename,{bigint:true});fs.renameSync(filename,original);fs.copyFileSync(original,filename,fs.constants.COPYFILE_EXCL);
  const replacement=fs.lstatSync(filename,{bigint:true});assert.notEqual(replacement.ino,previous.ino);
  assert.deepEqual(fs.readFileSync(filename),fs.readFileSync(original));
  await assert.rejects(f.controller.act({action:'download',id:done.id}),/result changed/);
});

test('download rejects an additional hard link to the original result',async t=>{
  const f=fixture(t);f.control.messages=f.completed();await f.start();const done=await f.finish();assert.equal(done.status,'completed');
  const filename=f.resultPath(done), alias=path.join(f.root,'Link.md');
  try {fs.linkSync(filename,alias);} catch(error) {if(['EPERM','EACCES','ENOSYS','ENOTSUP'].includes(error.code)){t.skip('Hard links unavailable');return;}throw error;}
  await assert.rejects(f.controller.act({action:'download',id:done.id}),/ordinary file|changed/);
  assert.deepEqual(fs.readFileSync(filename),fs.readFileSync(alias));
});

test('zero-reference draft is supported and task history remains bounded and content-free',async t=>{
  const f=fixture(t);f.control.messages=f.completed('A draft document.');
  for(let i=0;i<21;i++){await f.start({taskType:'draft',files:[],outputName:'Draft.txt'});const done=await f.finish();assert.equal(done.status,'completed');}
  const result=await f.status();assert.equal(result.recent.length,20);assert.equal(result.recent[0].fileCount,0);assert.equal(JSON.stringify(result).includes('A draft document.'),false);
});
