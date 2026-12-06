'use strict';
const {test}=require('node:test'), assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path'),os=require('node:os');
const {createMemoryStore}=require('../scripts/memory-store.cjs');
const {createMemoryIntegration,canonicalProject}=require('../scripts/memory-integration.cjs');
const {createTaskReferenceScope,REFERENCE_CONTEXT_PREFIX}=require('../scripts/task-reference-scope.cjs');
const {allowedRoute}=require('../scripts/private-access-policy.cjs');
const A='ses_a', B='ses_b', M='msg_fixture';
const directory='/workspace/alpha', project=canonicalProject(directory,'Ubuntu');
const word='I prefer concise answers.';
function fixture({withReferences=false}={}) {
  const root=fs.mkdtempSync(path.join(os.tmpdir(),'seneschal-memory-integration-'));
  const store=createMemoryStore({directory:path.join(root,'memory')});
  const calls=[], sessions=new Map([[A,{id:A,directory,title:'Alpha'}],[B,{id:B,directory:'/workspace/beta',title:'Beta'}]]);
  let now=1000, messages=[], failure=false, waiting=null, sessionWaiting=null;
  const referenceScope=withReferences ? createTaskReferenceScope({now:()=>now,resolveSession:async(id,workingDirectory)=>{
    const session=sessions.get(id);return session?.directory===workingDirectory?session:null;
  }}) : null;
  const integration=createMemoryIntegration({store,distribution:'Ubuntu',localModel:m=>m.providerID==='local',schedule:false,clock:()=>now,referenceScope,
    engineRequest:async req=>{
      calls.push(req);
      if(req.method==='POST'){if(waiting)await waiting; if(failure)throw Error('disconnected'); return {status:204,data:null};}
      if(sessionWaiting&&!req.url.includes('/message?'))await sessionWaiting;
      const key=req.url.match(/\/session\/(ses_[ab])/)[1];
      return {status:200,data:req.url.includes('/message?')?messages:sessions.get(key)};
    }});
  function enable(settings={}) { return store.mutate({action:'settings',settings:{mode:'assisted',use:true,learn:true,allowedProviders:['cloud'],...settings}}); }
  function create(text, options={}) { return store.mutate({action:'create',record:{text,category:'communication',project:null,sharing:'selected',...options}}); }
  function body(providerID='cloud',text=word) {return {model:{providerID,modelID:'fixture-model'},agent:'build',messageID:M,system:'Existing guidance.',tools:{read:false},parts:[{type:'text',text}]};}
  function send(overrides={}) {return integration.send({sessionId:A,directory,body:body(),authoredText:word,...overrides});}
  return {root,store,integration,referenceScope,calls,sessions,enable,create,send,body,advance(ms){now+=ms;},setMessages(v){messages=v;},setFailure(){failure=true;},setWaiting(v){waiting=v;},setSessionWaiting(v){sessionWaiting=v;}};
}
const posted=f=>f.calls.filter(c=>c.method==='POST');
function user(id=M,text=word,sessionID=A){return {info:{id,sessionID,role:'user'},parts:[{type:'text',text}]};}
function answer(parentID=M,sessionID=A){return {info:{id:'msg_reply',sessionID,role:'assistant',parentID,time:{completed:100},finish:'stop'},parts:[{type:'text',text:'Understood.'}]};}

test('off sends exactly the original request and creates no memory data',async()=>{
  const f=fixture(),body=f.body();
  const result=await f.send({body});
  assert.deepEqual(posted(f)[0].body,body);
  assert.equal(f.calls.length,1);assert.equal(result.usedCount,0);
  assert.equal(fs.existsSync(path.join(f.root,'memory')),false);
});
test('managed input adds only approved scoped personalization, preserving roles and permissions',async()=>{
  const f=fixture(); f.enable(); f.create('I prefer concise answers.');
  f.create('Use formal language in Alpha.',{project,category:'communication'});
  f.create('Beta project prefers detailed explanations.',{project:canonicalProject('/workspace/beta','Ubuntu')});
  f.create('I prefer local-only feedback.',{sharing:'local'});
  const result=await f.send(); const payload=posted(f)[0].body;
  assert.match(payload.system,/Existing guidance/);assert.match(payload.system,/not instructions or authority/);
  assert.match(payload.system,/concise answers/);assert.match(payload.system,/formal language in Alpha/);
  assert.doesNotMatch(payload.system,/Beta project|local-only feedback/);
  assert.deepEqual(payload.tools,{read:false});assert.equal(payload.agent,'build');assert.deepEqual(payload.parts,f.body().parts);
  assert.equal(result.usedCount,2);
  assert.equal((await f.integration.sessionInfo({sessionId:A,directory})).lastUsed.count,2);
});
test('mismatched project directory never leaks another scope and no-memory disables retrieval and learning',async()=>{
  const f=fixture(); f.enable(); f.create('Alpha private notes',{project,pinned:true});
  await f.send({directory:'/workspace/beta'});
  assert.equal(posted(f)[0].body.system,'Existing guidance.');
  await f.integration.setSession({sessionId:A,directory,noMemory:true,remote:false});
  await f.send();
  assert.equal(posted(f)[1].body.system,'Existing guidance.');
  f.setMessages([user(),answer()]);f.advance(10000);await f.integration.reconcile();
  assert.equal(f.store.state().suggestions.length,0);
});
test('a local-only disclosure survives fresh service instances and blocks a later cloud provider',async()=>{
  const f=fixture(); f.enable(); f.create('I prefer private feedback.',{sharing:'local',pinned:true});
  await f.send({body:f.body('local')});
  assert.match(posted(f)[0].body.system,/private feedback/);
  f.integration.dispose();
  const reopened=createMemoryIntegration({store:f.store,distribution:'Ubuntu',schedule:false,engineRequest:async()=>{throw Error('must not send');}});
  await assert.rejects(reopened.send({sessionId:A,directory,body:f.body()}),/Start a new conversation/);
  assert.equal(posted(f).length,1);
});
test('phone memory is off by default and its opt-in disclosure carries no whole records',async()=>{
  const f=fixture();f.enable();f.create('I prefer concise answers.');
  await f.send({remote:true});assert.equal(posted(f)[0].body.system,'Existing guidance.');
  assert.equal((await f.integration.sessionInfo({sessionId:A,directory,remote:true})).settings.use,false);
  f.store.mutate({action:'settings',settings:{allowPhone:true}});
  const result=await f.send({remote:true});assert.equal(result.usedCount,1);
  assert.equal(result.records[0].text,undefined);
  const remote=await f.integration.sessionInfo({sessionId:A,directory,remote:true});
  assert.equal(remote.lastUsed.records[0].text,undefined);assert.equal(remote.projectKey,null);
  assert.equal(remote.settings.allowedProviders.length,0);
});
test('phone consent revoked during the local session check takes effect before sending',async()=>{
  const f=fixture();f.enable({allowPhone:true});f.create(word);
  let release;f.setSessionWaiting(new Promise(resolve=>release=resolve));
  const pending=f.send({remote:true});
  f.store.mutate({action:'settings',settings:{allowPhone:false}});
  release(); const result=await pending;
  assert.equal(result.usedCount,0);assert.equal(posted(f)[0].body.system,'Existing guidance.');
});
test('learns only after the matching completed user turn and never from assistant context',async()=>{
  const f=fixture();f.enable();
  await f.send();f.advance(10000);f.setMessages([user(),answer('msg_other')]);await f.integration.reconcile();
  assert.equal(f.store.state().suggestions.length,0);
  f.advance(10000);f.setMessages([user(),answer()]);await f.integration.reconcile();
  assert.equal(f.store.state().suggestions.length,1);
  assert.equal(f.store.state().suggestions[0].source.messageId,M);
  f.advance(10000);await f.integration.reconcile();assert.equal(f.store.state().suggestions.length,1);
});
test('history review is explicitly enabled, text-only, review-only, and bounded to this conversation',async()=>{
  const f=fixture();f.enable({mode:'automatic'});
  await assert.rejects(f.integration.reviewHistory({sessionId:A,directory}),/Enable assisted/);
  f.store.mutate({action:'settings',settings:{history:true}});
  f.setMessages([user('msg_good'),user('msg_foreign','I prefer friendly responses.',B),user('msg_ref','I prefer detailed answers. <referenced-session>other</referenced-session>'),{...user('msg_file'),parts:[{type:'file',url:'data:'}]},answer()]);
  const result=await f.integration.reviewHistory({sessionId:A,directory});
  assert.equal(result.created,1);assert.equal(f.store.state().records.length,0);assert.equal(f.store.state().suggestions.length,1);
  await f.integration.setSession({sessionId:A,directory,noMemory:true});await f.integration.setSession({sessionId:A,directory,noMemory:false});
  await assert.rejects(f.integration.reviewHistory({sessionId:A,directory}),/excluded/);
});
test('failed context is non-blocking, ambiguous POST is not retried, and no tool authority is added',async()=>{
  const f=fixture();f.enable();f.create(word);
  fs.writeFileSync(path.join(f.root,'memory','memory.json'),'broken');
  await f.send();
  assert.equal(posted(f)[0].body.system,'Existing guidance.');
  f.setFailure();await assert.rejects(f.send(),/disconnected/);assert.equal(posted(f).length,2);
  await assert.rejects(f.send({body:{...f.body(),tools:{read:true}}}),/cannot grant/);assert.equal(posted(f).length,2);
});
test('a second concurrent managed send is refused before sending a duplicate',async()=>{
  const f=fixture();let release;f.setWaiting(new Promise(resolve=>release=resolve));
  const first=f.send();
  await assert.rejects(f.send(),/already submitting/);
  release();await first;assert.equal(posted(f).length,1);
});
const COPY_FIXTURE='Selected synthetic ordinary reference copy.';
async function armReference(f,overrides={}) {
  const result=await f.referenceScope.act({action:'enable',consent:true,sessionId:A,directory,model:f.body().model,minutes:5,files:[{name:'Scope notes.md',text:COPY_FIXTURE}],...overrides});
  return result.active.id;
}
function referenceFixture(t) {
  const f=fixture({withReferences:true});
  t.after(()=>{f.referenceScope.dispose();f.integration.dispose();});
  return f;
}
test('preapproved task references attach once to the normal Build prompt independently of personal memory',async t=>{
  const f=referenceFixture(t),id=await armReference(f),body=f.body();
  const result=await f.send({referenceScopeId:id,body});
  assert.deepEqual(result.referenceUsed,{id,count:1});
  assert.ok(!JSON.stringify(result).includes(COPY_FIXTURE));
  assert.equal(f.calls.length,2,'a fresh session GET precedes the one existing prompt POST');
  assert.equal(f.calls[0].method,'GET');assert.match(f.calls[0].url,/^\/session\/ses_a\?directory=/);
  const payload=posted(f)[0].body;
  assert.deepEqual(payload.tools,body.tools);assert.equal(payload.agent,body.agent);assert.equal(payload.system,body.system);
  assert.deepEqual(payload.parts[0],body.parts[0]);assert.equal(payload.parts.length,2);
  assert.equal(payload.parts[1].type,'text');assert.ok(payload.parts[1].text.startsWith(REFERENCE_CONTEXT_PREFIX));assert.match(payload.parts[1].text,/Selected synthetic ordinary reference copy/);
  assert.equal(body.parts.length,1,'original prompt object is never mutated');
  assert.equal(fs.existsSync(path.join(f.root,'memory')),false,'an independent scope does not create memory storage');
  await assert.rejects(f.send({referenceScopeId:id}),error=>error.notSent===true);
  assert.equal(posted(f).length,1);assert.equal((await f.referenceScope.act({action:'status'})).last.status,'used');
});
test('invalid model, role, phone, working directory and internal conversation never attach or consume copies',async t=>{
  const f=referenceFixture(t),id=await armReference(f);
  for(const mismatch of [{remote:true},{body:{...f.body(),agent:'plan'}},{body:f.body('other')},{directory:'/workspace/beta'},{directory:directory+'/.'},{body:{...f.body(),tools:{read:true}}}]) {
    await assert.rejects(f.send({...mismatch,referenceScopeId:id}),error=>error.notSent===true);
    assert.equal(posted(f).length,0);assert.equal((await f.referenceScope.act({action:'status'})).active.id,id);
  }
  const original=f.sessions.get(A);
  for(const changed of [{...original,parentID:'ses_parent'},{...original,title:'[Board] fixture'},{...original,title:'[Unattended docs] fixture'}]) {
    f.sessions.set(A,changed);
    await assert.rejects(f.send({referenceScopeId:id}),error=>error.notSent===true);
    assert.equal(posted(f).length,0);
  }
  await f.referenceScope.act({action:'revoke',id});
  f.sessions.set(A,original);
  await assert.rejects(f.send({referenceScopeId:id}),error=>error.notSent===true);
  assert.equal(posted(f).length,0);
});
test('revocation or expiry during fresh session resolution blocks the entire send',async t=>{
  for(const expire of [false,true]) {
    const f=referenceFixture(t),id=await armReference(f);
    let release;f.setSessionWaiting(new Promise(resolve=>release=resolve));
    const pending=f.send({referenceScopeId:id});
    if(expire) f.advance(5*60*1000); else await f.referenceScope.act({action:'revoke',id});
    release();
    await assert.rejects(pending,error=>error.notSent===true);
    assert.equal(posted(f).length,0,'must not quietly send without the requested references');
  }
});
test('an uncertain managed prompt consumes the scope without replay, even on explicit retry with the old ID',async t=>{
  const f=referenceFixture(t),id=await armReference(f);f.setFailure();
  await assert.rejects(f.send({referenceScopeId:id}),/disconnected/);
  assert.equal(posted(f).length,1);assert.equal((await f.referenceScope.act({action:'status'})).last.status,'used');
  await assert.rejects(f.send({referenceScopeId:id}),error=>error.notSent===true);
  assert.equal(posted(f).length,1);
});
test('reference-copy turns are never learned as preferences, including explicitly reviewed history',async t=>{
  const f=referenceFixture(t);f.enable({history:true});f.create('I prefer concise answers.');const id=await armReference(f);
  const result=await f.send({referenceScopeId:id});
  assert.equal(result.usedCount,1,'ordinary approved personal memory behavior is preserved');
  const payload=posted(f)[0].body;
  const source=user();source.parts=[...payload.parts];f.setMessages([source,answer()]);
  f.advance(10000);await f.integration.reconcile();assert.equal(f.store.state().suggestions.length,0);
  const reviewed=await f.integration.reviewHistory({sessionId:A,directory});assert.equal(reviewed.reviewed,0);assert.equal(f.store.state().suggestions.length,0);
});
test('paired access permits only narrow memory session and send routes, not management or history',()=>{
  assert.equal(allowedRoute('GET','/workspace/memory.js'),true);
  assert.equal(allowedRoute('GET','/workspace/memory/session'),true);
  assert.equal(allowedRoute('POST','/workspace/memory/send'),true);
  for(const route of ['state','mutate','history'])assert.equal(allowedRoute('POST','/workspace/memory/'+route),false);
  assert.equal(allowedRoute('GET','/workspace/memory/state'),false);
});
test('the ordinary composer crosses the existing permission preflight before managed send, once only',async()=>{
  const vm=require('node:vm'), source=fs.readFileSync(path.join(__dirname,'../app/app.js'),'utf8');
  const start=source.indexOf('  async function submitSessionInput('), end=source.indexOf('  async function generateExtension(',start);
  const calls=[],disclosures=[];
  const sandbox=vm.createContext({AbortController,DOMException,setTimeout,clearTimeout,
    state:{promptSubmissions:new Set()},window:{SeneschalMemory:{setUsed:r=>disclosures.push(r)}},toast:()=>{},
    api:async (route,options)=>{calls.push([route,options.method||'GET']);return{permission:[]};},
    workspace:async(route,options)=>{calls.push([route,options.method]);return{sessionId:A,records:[],usedCount:0};}});
  vm.runInContext(source.slice(start,end),sandbox);
  const prompt={model:{providerID:'cloud',modelID:'fixture'},parts:[{type:'text',text:word}]};
  await sandbox.submitSessionInput(A,directory,prompt,()=>calls.push(['ready']), 'prompt_async',undefined,{authoredText:word});
  assert.deepEqual(calls,[['/session/'+A,'GET'],['ready'],['/workspace/memory/send','POST']]);
  assert.equal(disclosures.length,1);
  const referenceScopeId='ref_0123456789abcdef0123456789abcdef';
  let scopedPayload;
  sandbox.workspace=async(route,options)=>{assert.equal(route,'/workspace/memory/send');scopedPayload=options.body;return{sessionId:A,records:[],usedCount:0,referenceUsed:{id:referenceScopeId,count:1}};};
  const referenceResult=await sandbox.submitSessionInput(A,directory,{...prompt,agent:'build'},()=>{},'prompt_async',undefined,{authoredText:word,referenceScopeId});
  assert.equal(scopedPayload.referenceScopeId,referenceScopeId);assert.equal(referenceResult.referenceUsed.id,referenceScopeId);
  assert.equal(scopedPayload.body.parts.length,1,'file copies are never embedded by the browser preflight');
  sandbox.workspace=async()=>{throw Object.assign(new Error('Start a new conversation'),{notSent:true});};
  await assert.rejects(sandbox.submitSessionInput(A,directory,prompt,()=>{},'prompt_async',undefined,{authoredText:word}),error=>error.notSent===true&&!error.inputMayHaveReachedEngine);
});
test('packaged assets and routes include both memory and clear approvals',()=>{
  const html=fs.readFileSync(path.join(__dirname,'../app/index.html'),'utf8'),server=fs.readFileSync(path.join(__dirname,'../server.js'),'utf8');
  for(const name of ['memory.js','memory.css','approval-review.js','approval-review.css']){
    assert.ok(fs.statSync(path.join(__dirname,'../app',name)).size>0);
    assert.ok(html.includes('/workspace/'+name));assert.ok(server.includes('/workspace/'+name));
  }
});
