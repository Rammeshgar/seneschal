'use strict';
// Private summary used by the companion Project Desk desktop application.
// The authenticated local UI submits only fixed status codes; never retain
// message content, session identifiers, directories, arguments, or outputs.
const fs = require('node:fs');
const path = require('node:path');
const types = new Set(['session-started','session-working','session-idle','session-error','tool-pending','tool-running','tool-completed','tool-error','approval-requested','approval-resolved','message-progress']);
const tools = new Set(['read','write','edit','glob','grep','list','bash','task','webfetch','websearch','todowrite','todoread','question','tool']);
const countKeys = ['running','waiting','ready','completed','failed','activeSessions'];
function boundedCount(value) { return Number.isSafeInteger(value)&&value>=0&&value<=100000?value:0; }
function sanitizedSummary(body, now=Date.now()) {
  const data = body&&typeof body==='object'&&!Array.isArray(body)?body:{};
  const counts = Object.fromEntries(countKeys.map(key=>[key,boundedCount(data.counts?.[key])]));
  const connection = ['online','reconnecting','offline'].includes(data.connection)?data.connection:'offline';
  const events = (Array.isArray(data.events)?data.events:[]).slice(-40).flatMap(value=>{
    if (!value||!types.has(value.type)||!Number.isFinite(value.at)||value.at<now-3600000||value.at>now+5000)return [];
    return [{type:value.type,tool:tools.has(value.tool)?value.tool:'',at:new Date(value.at).toISOString()}];
  }).sort((a,b)=>Date.parse(b.at)-Date.parse(a.at)).slice(0,20);
  return {version:1,captured:new Date(now).toISOString(),connection,counts,events};
}
function createDeskFeed(dataDirectory) {
  const target=path.join(dataDirectory,'project-desk-activity.json');
  return (body,now=Date.now())=>{
    const summary=sanitizedSummary(body,now);
    const temporary=target+'.new';
    fs.writeFileSync(temporary,JSON.stringify(summary),{encoding:'utf8',mode:0o600});
    fs.renameSync(temporary,target);
    return {ok:true,captured:summary.captured};
  };
}
module.exports={sanitizedSummary,createDeskFeed};
