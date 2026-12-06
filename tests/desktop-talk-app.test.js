'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const source = fs.readFileSync(path.join(__dirname,'../app/app.js'),'utf8');
const extract = (start,end) => source.slice(source.indexOf(start),source.indexOf(end,source.indexOf(start)));
const relayCode = extract('  function startDesktopTalkRelay()', '  async function init()');
const replyCode = extract('  function cleanSpeechText(', '  // Read only the final reply') + extract('  function replyForConversationTurn(', '  async function checkConversationReply(') + extract('  function replyForTypedTurn(', '  async function checkTypedReply(');
const id = 'a'.repeat(32), sessionID = 'ses_fixture', messageID = 'msg_000000000001abcdefghijklmn';
const pause = ms => new Promise(resolve=>setTimeout(resolve,ms));
async function until(predicate) { for(let i=0;i<100;i++){ if(predicate()) return; await pause(15); } assert.ok(predicate(),'fixture did not settle'); }

function fixture({remote=false,cloud=false,consent=true,muted=false,input,change,duplicate=false,approval=false,cancel=false}={}) {
  const session={id:sessionID,directory:'/fixture',title:'Ordinary conversation'}, model={providerID:'fixture',id:'model',value:'fixture/model'};
  const state={health:{healthy:true},selectedAgent:'build',selectedVariants:{'fixture/model':'high'},voiceSpeakerMuted:muted,voiceMicMuted:false,permissions:[],permissionReplies:new Map(),promptSubmissions:new Set(),attachments:[]};
  const els={prompt:{value:''}}, calls=[], sends=[], timers=[], listeners={};
  const job={id,sessionID,directory:'/fixture',providerID:'fixture',modelID:'model',agent:'build',variant:'high',voiceProvider:cloud?'nvidia':'windows',input:input||{text:'A spoken message'}};
  let syncs=0;
  const context={AbortController,Uint8Array,Date,JSON,Promise,setTimeout,clearTimeout,atob,btoa,
    setInterval(fn){timers.push(fn);return timers.length;},clearInterval(){},
    location:{protocol:'http:',hostname:'127.0.0.1'},document:{body:{classList:{contains:()=>remote}},visibilityState:'hidden',hasFocus:()=>false,querySelector:()=>null,addEventListener:(name,fn)=>{listeners[name]=fn;}},
    window:{crypto:{getRandomValues:array=>array.fill(1)},SeneschalNvidiaVoice:{ready:()=>consent},addEventListener:(name,fn)=>{listeners[name]=fn;},open(){throw Error('Desktop Talk must not open a window.');}},
    state,els,$:selector=>selector==='#voiceServiceSelect'?{value:cloud?'nvidia':'browser'}:selector==='#questionDock'?{hidden:true}:null,
    selectedSession:()=>session,selectedModel:()=>model,isBoardSession:()=>false,isUnattendedSession:()=>false,sessionStatus:()=> 'idle',nextVoiceMessageID:()=>messageID,
    fetch:async(route,options)=>{
      if(route==='/workspace/desktop-talk'){
        const body=JSON.parse(options.body);calls.push({route,body});
        if(body.action==='sync'){
          syncs++;
          if(syncs===1&&change)change(state,session,els);
          const eligible=body.context?.ready===true;
          return {ok:true,json:async()=>({activeID:cancel&&syncs>1?null:id,job:(syncs===1||duplicate)&&eligible?job:null})};
        }
        return {ok:true,json:async()=>({accepted:true,activeID:id})};
      }
      calls.push({route,headers:options.headers});
      if(route.endsWith('/transcribe')) return {ok:true,json:async()=>({text:'Cloud recognized speech'})};
      if(route.endsWith('/speak')) return {ok:true,arrayBuffer:async()=>wav().buffer};
      throw Error('Unexpected request');
    },
    api:async route=>route==='/session/status'?{}:[{info:{role:'user',sessionID,id:messageID},parts:[]},{info:{role:'assistant',sessionID,parentID:messageID,id:'msg_reply',time:{completed:1},finish:'stop'},parts:[{type:'text',text:'Exact final reply'}]}],
    sendPrompt:async(text,options)=>{sends.push({text,options});if(approval)state.permissions.push({sessionID,id:'permission-fixture'});return true;}
  };
  vm.createContext(context);vm.runInContext(replyCode+relayCode,context);
  return {context,calls,sends,state,timers,job,start:()=>context.startDesktopTalkRelay(),results:()=>calls.filter(x=>x.body?.action==='result').map(x=>x.body)};
}
function wav(){const bytes=new Uint8Array(46);bytes.set(Buffer.from('RIFF'),0);bytes.set(Buffer.from('WAVE'),8);return bytes;}

test('minimized Windows desktop talk sends exactly once and returns the exact reply for native playback',async()=>{
  const f=fixture({duplicate:true});f.start();await until(()=>f.results().some(r=>r.status==='speaking'));
  assert.equal(f.sends.length,1);assert.equal(f.sends[0].text,'A spoken message');assert.equal(f.sends[0].options.desktopVoiceMessageID,messageID);assert.equal(f.sends[0].options.typed,undefined);assert.equal(f.sends[0].options.voice,undefined);
  assert.deepEqual(f.results().map(r=>r.status),['waiting','speaking']);assert.equal(f.results().at(-1).text,'Exact final reply');
  f.timers[0]();await pause(30);assert.equal(f.sends.length,1,'duplicate relay job never resends');
  const c=f.calls.find(call=>call.body?.action==='sync').body;assert.equal(c.focused,false);assert.equal(c.context.variant,'high');assert.equal(c.context.voiceProvider,'windows');assert.ok(c.context.ready);
});

test('NVIDIA capture and speech use only consented existing endpoints, returning audio rather than browser playback',async()=>{
  const f=fixture({cloud:true,input:{audioBase64:Buffer.from(wav()).toString('base64')}});f.start();await until(()=>f.results().some(r=>r.status==='speaking'));
  assert.equal(f.sends.length,1);assert.equal(f.sends[0].text,'Cloud recognized speech');
  const speech=f.calls.filter(c=>c.route.startsWith('/workspace/nvidia-speech/'));
  assert.deepEqual(speech.map(c=>c.route),['/workspace/nvidia-speech/transcribe','/workspace/nvidia-speech/speak']);assert.ok(speech.every(c=>c.headers['X-Seneschal-Voice-Consent']==='nvidia-trial-v1'));
  assert.equal(f.results().at(-1).audioBase64,Buffer.from(wav()).toString('base64'));assert.equal(f.results().at(-1).text,undefined);
  const noConsent=fixture({cloud:true,consent:false});noConsent.start();await pause(25);assert.equal(noConsent.sends.length,0);assert.equal(noConsent.calls[0].body.context.ready,false);
});

test('remote clients, a changed target, cancellation or an unsafe command cannot submit or activate a browser',async()=>{
  const remote=fixture({remote:true});remote.start();assert.equal(remote.calls.length,0);
  const changed=fixture({change:(_state,session)=>{session.id='ses_other';}});changed.start();await until(()=>changed.results().some(r=>r.status==='error'));assert.equal(changed.sends.length,0);
  const cancelled=fixture({cancel:true});cancelled.start();await until(()=>cancelled.calls.filter(c=>c.body?.action==='sync').length>=2);await pause(25);assert.equal(cancelled.sends.length,0);
  const command=fixture({input:{text:'/install fixture'}});command.start();await until(()=>command.results().some(r=>r.status==='error'));assert.equal(command.sends.length,0);assert.equal(command.results().at(-1).message,'preflight-needed');
});

test('muted replies stay in chat and pending approvals stop voice without deciding them',async()=>{
  const muted=fixture({muted:true});muted.start();await until(()=>muted.results().some(r=>r.status==='completed'));assert.equal(muted.sends.length,1);assert.equal(muted.results().at(-1).text,undefined);
  const approval=fixture({approval:true});approval.start();await until(()=>approval.results().some(r=>r.status==='error'));assert.equal(approval.sends.length,1);assert.equal(approval.results().at(-1).message,'approval-needed');assert.equal(approval.results().some(r=>r.status==='speaking'),false);
});

test('desktop prompt preflight never replaces permission overrides silently while minimized',async()=>{
  const calls=[],confirmations=[];
  const rules=['read','write','edit','bash','task','webfetch','websearch','glob','grep'].map(permission=>({permission,pattern:'*',action:'allow'}));
  const context={AbortController,DOMException,setTimeout,clearTimeout,state:{tools:['read','write'],promptSubmissions:new Set()},window:{confirm:message=>{confirmations.push(message);return true;}},api:async(route,options)=>{calls.push({route,options});if(route==='/session/status')return {};if(route==='/permission')return [];return {id:sessionID,directory:'/fixture',title:'Ordinary',permission:rules};}};
  vm.createContext(context);vm.runInContext(extract('  function promptToolRestrictions(','  async function generateExtension('),context);
  await assert.rejects(context.submitSessionInput(sessionID,'/fixture',{agent:'build',parts:[{type:'text',text:'Voice'}]},()=>{},'prompt_async',undefined,undefined,{desktopVoice:true,guard:()=>true}),/saved tool overrides/);
  assert.deepEqual(confirmations,[]);assert.equal(calls.some(c=>c.options.method==='POST'),false);
});

test('desktop Stop during engine preflight is reconfirmed before any prompt dispatch',async()=>{
  const calls=[];
  const context={AbortController,DOMException,setTimeout,clearTimeout,state:{tools:[],promptSubmissions:new Set()},api:async(route,options)=>{calls.push(route);if(options.method==='POST')return null;if(route==='/session/status')return {};if(route==='/permission')return [];return {id:sessionID,directory:'/fixture',title:'Ordinary',permission:[]};}};
  vm.createContext(context);vm.runInContext(extract('  function promptToolRestrictions(','  async function generateExtension('),context);
  const send = allowed => context.submitSessionInput(sessionID,'/fixture',{agent:'build',parts:[{type:'text',text:'Voice'}]},()=>calls.push('ready'),'prompt_async',undefined,undefined,{desktopVoice:true,guard:()=>true,reconfirm:async()=>{calls.push('reconfirm');return allowed;}});
  await assert.rejects(send(false),/Desktop Talk was stopped/);
  assert.deepEqual(calls,['/session/ses_fixture','/session/status','/permission','reconfirm']);
  calls.length=0;await send(true);
  assert.deepEqual(calls,['/session/ses_fixture','/session/status','/permission','reconfirm','ready','/session/ses_fixture/prompt_async']);
});
