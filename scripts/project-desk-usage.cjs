'use strict';
// Aggregate-only local companion; no sessions, messages, models or project names.
const fs=require('node:fs');
const path=require('node:path');
const windows=['today','7d','30d','all'];
const keys=['totalTokens','inputTokens','outputTokens','cacheReadTokens','cacheWriteTokens','sessionCount'];
const safeNumber=v=>typeof v==='number'&&Number.isFinite(v)&&v>=0&&v<=Number.MAX_SAFE_INTEGER?v:null;
function sanitizePeriod(value){
  if(!value||!value.totals)return null;
  const totals=Object.fromEntries(keys.map(k=>[k,safeNumber(value.totals[k])]));
  const days=(Array.isArray(value.daily?.days)?value.daily.days:[]).filter(d=>/^\d{4}-\d{2}-\d{2}$/.test(d?.date||''))
    .slice(-366).map(d=>({date:d.date,...Object.fromEntries(keys.map(k=>[k,safeNumber(d[k])]))}));
  return {totals,days,partial:!value.daily};
}
function createDeskUsage(dataDirectory,activity){
  const filename=path.join(dataDirectory,'project-desk-usage.json');
  let refreshing=false,lastPeriods={},lastIndexed=null;
  async function refresh(){
    if(refreshing)return;refreshing=true;
    const output={version:1,captured:new Date().toISOString(),lastIndexed:null,status:'Stopped',timeZone:Intl.DateTimeFormat().resolvedOptions().timeZone,periods:{}};
    try{
      const runtime=await activity.status();
      output.status=runtime.phase==='ready'?'Ready':runtime.phase==='indexing'?'Indexing':runtime.phase==='degraded'?'Partial':runtime.phase==='failed'?'Unavailable':'Stopped';
      output.lastIndexed=runtime.lastSyncAt||lastIndexed;
      if(['Ready','Indexing','Partial'].includes(output.status)){
        const results=await Promise.allSettled(windows.map(window=>activity.deskUsage(window)));
        for(let i=0;i<windows.length;i++){if(results[i].status==='fulfilled'){const data=results[i].value;const clean=sanitizePeriod(data);if(clean){output.periods[windows[i]]=clean;output.timeZone=data.timeZone||output.timeZone;}}}
        if(Object.keys(output.periods).length!==windows.length&&output.status==='Ready')output.status='Partial';
        if(Object.keys(output.periods).length){lastPeriods=output.periods;lastIndexed=output.lastIndexed; }
      }
      if(!Object.keys(output.periods).length&&Object.keys(lastPeriods).length){output.periods=lastPeriods;output.status='Stale';}
    }catch{output.status='Unavailable';if(Object.keys(lastPeriods).length){output.periods=lastPeriods;output.status='Stale';}}
    try{const temporary=filename+'.new';fs.writeFileSync(temporary,JSON.stringify(output),{encoding:'utf8',mode:0o600});fs.renameSync(temporary,filename);}catch{}finally{refreshing=false;}
  }
  return {refresh};
}
module.exports={sanitizePeriod,createDeskUsage};
