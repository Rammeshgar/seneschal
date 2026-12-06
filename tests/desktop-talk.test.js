'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const os=require('node:os');
const {createDesktopTalkRelay,validReplyWave}=require('../scripts/desktop-talk.cjs');
const {allowedRoute}=require('../scripts/private-access-policy.cjs');

const owner='desktopTalkOwner001', other='desktopTalkOther001';
const fixtureContext={sessionID:'ses_fixture',directory:'/fixture',providerID:'fixture-provider',modelID:'fixture-model',agent:'build',variant:'',voiceProvider:'windows',cloudConsent:false,micMuted:false,speakerMuted:false,ready:true};
function fixture(t){
  const dir=fs.mkdtempSync(path.join(os.tmpdir(),'desktop-companion-')); let time=Date.now(); let count=0;
  const relay=createDesktopTalkRelay({platform:'win32',now:()=>time});relay.attach(dir);
  t.after(()=>{relay.dispose();fs.rmSync(dir,{recursive:true,force:true});});
  const state=()=>JSON.parse(fs.readFileSync(path.join(dir,'talk-state.json'),'utf8'));
  const sync=(context=fixtureContext,clientId=owner,focused=false)=>relay.act({action:'sync',clientId,focused,context});
  const id=()=>String(++count).padStart(32,'0');
  const command=(action,turnId,extra={},visible=true,issuedAt=time)=>{const pending=path.join(dir,'talk-command.pending');fs.writeFileSync(pending,JSON.stringify({version:1,action,id:turnId,issuedAt,...extra}));fs.renameSync(pending,path.join(dir,'talk-command.json'));relay.poll(dir,{visible,focused:false});};
  const result=(turnId,status,extra={},clientId=owner)=>relay.act({action:'result',clientId,id:turnId,status,...extra});
  return {dir,relay,state,sync,id,command,result,advance(ms){time+=ms;}};
}
function wave(rate=16000){const result=Buffer.alloc(64);result.write('RIFF',0);result.writeUInt32LE(result.length-8,4);result.write('WAVEfmt ',8);result.writeUInt32LE(16,16);result.writeUInt16LE(1,20);result.writeUInt16LE(1,22);result.writeUInt32LE(rate,24);result.writeUInt32LE(rate*2,28);result.writeUInt16LE(2,32);result.writeUInt16LE(16,34);result.write('data',36);result.writeUInt32LE(result.length-44,40);return result;}

test('one visible native Talk click sends exactly one ordinary input to the selected authenticated PC tab and speaks its reply',t=>{
  const f=fixture(t);f.sync(fixtureContext,owner,true);f.sync(fixtureContext,other,false);
  const id=f.id();f.command('start',id);assert.deepEqual(f.state(),{version:1,id,stage:'listening',provider:'windows',speaker:true});
  f.command('submit',id,{text:'A synthetic spoken question.'});assert.equal(f.state().stage,'processing');
  assert.equal(f.sync(fixtureContext,other).job,null,'background tab cannot claim the input');
  const job=f.sync().job;assert.deepEqual(job,{id,sessionID:'ses_fixture',directory:'/fixture',providerID:'fixture-provider',modelID:'fixture-model',agent:'build',variant:'',voiceProvider:'windows',input:{text:'A synthetic spoken question.'}});
  assert.equal(f.sync({...fixtureContext,ready:false}).job,null);f.command('submit',id,{text:'must not replay'});assert.equal(f.sync({...fixtureContext,ready:false}).job,null);
  assert.equal(f.result(id,'speaking',{text:'Wrong tab reply.'},other).accepted,false);
  assert.equal(f.result(id,'waiting').accepted,true);assert.equal(f.result(id,'speaking',{text:'Verified matching reply.'}).accepted,true);
  assert.equal(f.state().text,'Verified matching reply.');assert.equal(f.state().stage,'speaking');
  f.command('done',id);assert.equal(f.state().stage,'completed');assert.equal(f.state().text,undefined);assert.equal(f.sync().activeID,null);f.command('start',id);assert.equal(f.state().stage,'completed');
});

test('no remote action, stale context, hidden mascot, or absent cloud consent starts capture',t=>{
  const f=fixture(t);f.sync(fixtureContext,owner,false);let id=f.id();f.command('start',id);assert.equal(f.state().stage,'error');
  f.advance(2000);f.sync({...fixtureContext,voiceProvider:'nvidia'},owner,true);id=f.id();f.command('start',id);assert.match(f.state().message,/consent/);
  f.advance(2000);f.sync(fixtureContext,owner,true);id=f.id();f.command('start',id,{},false);assert.equal(f.state().stage,'error');
  f.advance(91000);id=f.id();f.command('start',id);assert.equal(f.state().stage,'error');
  assert.equal(f.sync().job,null);assert.throws(()=>f.relay.act({action:'send',clientId:owner,id}));
  assert.throws(()=>f.relay.act({action:'sync',clientId:owner,focused:true,context:{...fixtureContext,toolApproval:'always'}}));
  assert.throws(()=>f.relay.act({action:'sync',clientId:owner,focused:true,context:{...fixtureContext,agent:'unrestricted'}}));
  assert.equal(f.result(id,'error',{message:'unexpected payload'}).accepted,false);
  for(const method of ['GET','POST','DELETE','PATCH'])assert.equal(allowedRoute(method,'/workspace/desktop-talk'),false);
});

test('context changes, cancellation and hiding never deliver an input or replay already claimed work',t=>{
  const f=fixture(t);f.sync(fixtureContext,owner,true);let id=f.id();f.command('start',id);f.sync({...fixtureContext,variant:'new'});assert.equal(f.state().stage,'error');f.command('submit',id,{text:'stale capture'});assert.equal(f.sync().job,null);
  f.advance(2000);f.sync(fixtureContext,owner,true);id=f.id();f.command('start',id);f.command('submit',id,{text:'send only once'});assert.ok(f.sync().job);f.command('cancel',id);assert.equal(f.state().stage,'cancelled');assert.equal(f.result(id,'speaking',{text:'late reply'}).accepted,false);
  f.advance(2000);f.sync(fixtureContext,owner,true);id=f.id();f.command('start',id);f.relay.poll(f.dir,{visible:false,focused:false});assert.equal(f.state().stage,'cancelled');f.command('submit',id,{text:'after hide'});assert.equal(f.sync().job,null);
  f.advance(2000);f.sync(fixtureContext,owner,true);id=f.id();f.command('start',id,{},true,Date.now()-200000);assert.equal(f.state().stage,'cancelled','expired start is not acted on');
});

test('consented NVIDIA voice carries only bounded WAV input/reply and speaker mute cancels playback',t=>{
  const f=fixture(t);const context={...fixtureContext,voiceProvider:'nvidia',cloudConsent:true};f.sync(context,owner,true);
  const id=f.id();f.command('start',id);assert.equal(f.state().provider,'nvidia');
  const input=path.join(f.dir,`talk-${id}-input.wav`),reply=path.join(f.dir,`talk-${id}-reply.wav`);fs.writeFileSync(input,wave());f.command('submit',id);assert.equal(fs.existsSync(input),false);
  const job=f.sync(context).job;assert.equal(job.input.audioBase64,wave().toString('base64'));assert.equal(job.voiceProvider,'nvidia');
  assert.equal(validReplyWave(wave(22050)),true);assert.equal(validReplyWave(Buffer.from('not WAV')),false);
  assert.equal(f.result(id,'speaking',{audioBase64:wave(22050).toString('base64')}).accepted,true);assert.ok(fs.existsSync(reply));assert.equal(f.state().audio,true);
  f.sync({...context,speakerMuted:true});assert.equal(f.state().stage,'completed');assert.equal(fs.existsSync(reply),false);assert.equal(f.state().audio,undefined);
  f.relay.detach(f.dir);assert.equal(fs.existsSync(path.join(f.dir,'talk-state.json')),false);
});

test('NVIDIA capture never accepts links or an arbitrary window/browser action',t=>{
  const f=fixture(t);const context={...fixtureContext,voiceProvider:'nvidia',cloudConsent:true};f.sync(context,owner,true);
  const id=f.id();f.command('start',id);const outside=path.join(f.dir,'fixture.wav');fs.writeFileSync(outside,wave());fs.linkSync(outside,path.join(f.dir,`talk-${id}-input.wav`));f.command('submit',id);
  assert.equal(f.state().stage,'error');assert.equal(f.sync(context).job,null);assert.equal(fs.existsSync(outside),true);assert.equal(fs.statSync(outside).nlink,1);
});

test('direct Talk is explicitly wired through a PC-origin checked route and cannot launch a browser or touch native approvals',()=>{
  const root=path.join(__dirname,'..'),server=fs.readFileSync(path.join(root,'server.js'),'utf8'),companion=fs.readFileSync(path.join(root,'scripts','desktop-companion.cjs'),'utf8'),relay=fs.readFileSync(path.join(root,'scripts','desktop-talk.cjs'),'utf8');
  const route=server.slice(server.indexOf("if (pathname === '/workspace/desktop-talk')"),server.indexOf("if (pathname === '/workspace/project-desk/agenttrail')"));
  assert.match(route,/localPreferenceBoundary\(request,publicPort\)/);assert.match(route,/x-seneschal-phone-memory/);assert.match(route,/desktopCompanion\.talkAct/);assert.match(route,/request\.method !== 'POST'/);
  assert.match(server,/directTalk: ownsInstanceLock/);assert.match(companion,/if \(talk && record\.intent === 'voice'\)/);assert.doesNotMatch(relay,/node:child_process|memory\.send|permission\/.*reply|launchWorkspaceBrowser|\bfetch\(/);
});
