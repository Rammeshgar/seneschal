'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const {sanitizedSummary}=require('../scripts/project-desk-feed.cjs');
const {localPreferenceBoundary}=require('../scripts/activity-server');
const now=Date.parse('2026-11-22T03:00:00Z');
test('only bounded metadata reaches the private summary',()=>{
 const result=sanitizedSummary({connection:'online',counts:{running:2,completed:4,activeSessions:1,waiting:-2,prompt:'PRIVATE'},events:[
  {type:'tool-running',tool:'bash',at:now,sessionID:'private-session',text:'PRIVATE',arguments:'SECRET'},
  {type:'message-reasoning',tool:'PRIVATE',at:now,reasoning:'PRIVATE'},
  {type:'tool-completed',tool:'PRIVATE',at:now-10,output:'PRIVATE'},
  {type:'session-idle',at:now-7200000}
 ]},now);
 assert.equal(result.counts.running,2);assert.equal(result.counts.waiting,0);
 assert.equal(result.events.length,2);assert.equal(result.events[0].tool,'bash');assert.equal(result.events[1].tool,'');
 const serialized=JSON.stringify(result);for(const forbidden of ['PRIVATE','SECRET','private-session','arguments','output','reasoning'])assert(!serialized.includes(forbidden));
});
test('oversized or malformed counts and events are discarded',()=>{
 const result=sanitizedSummary({counts:{running:Infinity,completed:100001,failed:'3'},events:Array.from({length:80},(_,i)=>({type:'session-working',at:now-i*10}))},now);
 assert.equal(result.counts.completed,0);assert.equal(result.counts.failed,0);assert.equal(result.events.length,20);
});
test('new write path reuses the PC-local same-origin boundary',()=>{
 const good={method:'POST',headers:{host:'127.0.0.1:4196',origin:'http://127.0.0.1:4196','content-type':'application/json'},rawHeaders:[],socket:{remoteAddress:'127.0.0.1'}};
 assert.doesNotThrow(()=>localPreferenceBoundary(good,4196));
 assert.throws(()=>localPreferenceBoundary({...good,headers:{...good.headers,origin:'https://other.invalid'}},4196));
 assert.throws(()=>localPreferenceBoundary({...good,socket:{remoteAddress:'192.0.2.1'}},4196));
});
