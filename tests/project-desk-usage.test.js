'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const {sanitizePeriod,createDeskUsage}=require('../scripts/project-desk-usage.cjs');
const fs=require('node:fs');
const os=require('node:os');
const path=require('node:path');

test('only aggregate values and valid dates are exported; missing is not zero',()=>{
  const clean=sanitizePeriod({totals:{totalTokens:406374431,outputTokens:0,prompt:'secret'},daily:{days:[{date:'2026-11-22',totalTokens:123,reasoning:'secret'},{date:'invalid',totalTokens:100}]}});
  assert.equal(clean.totals.totalTokens,406374431);
  assert.equal(clean.totals.outputTokens,0);
  assert.equal(clean.totals.inputTokens,null);
  assert.equal(clean.days.length,1);
  assert.ok(!JSON.stringify(clean).includes('secret'));
});

test('refresh exports known windows and retains last totals on an outage',async()=>{
  const dir=fs.mkdtempSync(path.join(os.tmpdir(),'desk-usage-test-'));
  let ready=true;
  const bridge=createDeskUsage(dir,{status:async()=>({phase:ready?'ready':'stopped'}),deskUsage:async()=>({totals:{totalTokens:41},daily:{days:[]}})});
  const read=()=>JSON.parse(fs.readFileSync(path.join(dir,'project-desk-usage.json'),'utf8'));
  try{
    await bridge.refresh();assert.equal(read().status,'Ready');assert.deepEqual(Object.keys(read().periods),['today','7d','30d','all']);
    ready=false;await bridge.refresh();assert.equal(read().status,'Stale');assert.equal(read().periods.all.totals.totalTokens,41);
  }finally{for(const name of ['project-desk-usage.json','project-desk-usage.json.new']){try{fs.unlinkSync(path.join(dir,name));}catch{}}fs.rmdirSync(dir);}
});
