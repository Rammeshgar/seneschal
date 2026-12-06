'use strict';

// Only a single human-started voice turn on this Windows desktop lease. The
// existing authenticated PC tab sends its ordinary message; this relay has no
// engine, provider, approval, shell, or browser-launch capability.
const fs = require('node:fs');
const path = require('node:path');
const { validWave } = require('./nvidia-speech.cjs');

const idPattern = /^[a-f0-9]{32}$/;
const clientPattern = /^[A-Za-z0-9]{16,64}$/;
const sessionPattern = /^ses[A-Za-z0-9_-]{1,253}$/;
const leasePattern = /^desktop-companion-[A-Za-z0-9]{6}$/;
// Minimized Chromium may throttle otherwise healthy background timers.
const contextTTL = 90000;
const maxInputAudio = 640044;
const maxReplyAudio = 8 * 1024 * 1024;
const maxText = 4000;
const errors = Object.freeze({
  'transcription-failed': 'Speech could not be recognized. Try Talk again.',
  'send-failed': 'Message delivery could not be confirmed. Check the conversation before retrying.',
  'reply-failed': 'The current reply could not be read. Check the conversation.',
  'context-changed': 'Conversation or voice settings changed. Talk stopped.',
  'voice-failed': 'Voice playback is unavailable. The chat reply is not lost.',
  'approval-needed': 'The conversation needs approval. Review it in Seneschal.',
  'question-needed': 'The conversation needs your answer. Review it in Seneschal.',
  'preflight-needed': 'The conversation requires review. Open Seneschal first.',
  'empty-input': 'No speech recognized. Try Talk again.'
});
const fault = () => Object.assign(Error('Invalid desktop Talk request.'), { statusCode: 400 });
const object = value => Boolean(value && typeof value === 'object' && !Array.isArray(value));
const exact = (value, names) => object(value) && Object.keys(value).length === names.length && names.every(key => Object.hasOwn(value, key));
const bounded = (value, size, empty = false) => typeof value === 'string' && value.length <= size && (empty || Boolean(value.trim())) && !/[\x00-\x1f\x7f]/.test(value);
const boolean = value => typeof value === 'boolean';

function parseContext(value) {
  if (value === null) return null;
  if (!exact(value, ['sessionID','directory','providerID','modelID','agent','variant','voiceProvider','cloudConsent','micMuted','speakerMuted','ready']) ||
      !sessionPattern.test(value.sessionID || '') || !bounded(value.directory,2048) || !bounded(value.providerID,160) || !bounded(value.modelID,256) ||
      !['build','plan','chat'].includes(value.agent) || !bounded(value.variant,160,true) || !['windows','nvidia'].includes(value.voiceProvider) ||
      ![value.cloudConsent,value.micMuted,value.speakerMuted,value.ready].every(boolean)) throw fault();
  return { ...value };
}
function sameContext(left, right) {
  return Boolean(left && right && ['sessionID','directory','providerID','modelID','agent','variant','voiceProvider','cloudConsent'].every(key => left[key] === right[key]) && !right.micMuted);
}
function parseCommand(value) {
  if (!object(value) || value.version !== 1 || typeof value.id !== 'string' || !idPattern.test(value.id) || !Number.isSafeInteger(value.issuedAt)) return null;
  if (['start','cancel','done'].includes(value.action)) return exact(value,['version','action','id','issuedAt']) ? value : null;
  if (value.action !== 'submit') return null;
  if (exact(value,['version','action','id','issuedAt'])) return value;
  if (!exact(value,['version','action','id','issuedAt','text']) || typeof value.text !== 'string' || value.text.length > maxText || /\x00/.test(value.text)) return null;
  return value;
}

// Path-based device identifiers can be unavailable (zero) on Windows for
// newly written .NET files. A held directory handle supplies the real device;
// nonzero exact bigint inode, regular single-link file and unchanged metadata
// are required before and after the bounded read. No pathname is user supplied.
function readLeaseBytes(directory, filename, maximum, platform) {
  let fd, directoryFd;
  try {
    if (!leasePattern.test(path.basename(directory)) || !/^(?:talk-command\.claimed|talk-[a-f0-9]{32}-input\.wav)$/.test(filename)) return null;
    const file = path.join(directory, filename);
    const same = (name, handle) => name.ino !== 0n && name.ino === handle.ino && (name.dev === handle.dev || (platform === 'win32' && name.dev === 0n && handle.dev !== 0n));
    const realDirectory = s => s.isDirectory() && !s.isSymbolicLink();
    const regular = s => s.isFile() && !s.isSymbolicLink() && s.nlink === 1n && s.size > 0n && s.size <= BigInt(maximum);
    const beforeDir = fs.lstatSync(directory,{bigint:true}); if (!realDirectory(beforeDir)) return null;
    directoryFd = fs.openSync(directory,'r'); const openedDir = fs.fstatSync(directoryFd,{bigint:true});
    if (!realDirectory(openedDir) || !same(beforeDir,openedDir) || (platform === 'win32' && openedDir.dev === 0n)) return null;
    const before = fs.lstatSync(file,{bigint:true}); if (!regular(before)) return null;
    fd = fs.openSync(file,'r'); const opened = fs.fstatSync(fd,{bigint:true});
    if (!regular(opened) || !same(before,opened) || opened.dev !== openedDir.dev || opened.size !== before.size || opened.mtimeNs !== before.mtimeNs) return null;
    const data = Buffer.alloc(Number(opened.size)); let offset = 0;
    while (offset < data.length) { const received = fs.readSync(fd,data,offset,data.length-offset,offset); if (!received) return null; offset += received; }
    const after = fs.fstatSync(fd,{bigint:true}), afterPath = fs.lstatSync(file,{bigint:true});
    if (!regular(after) || !regular(afterPath) || !same(afterPath,after) || after.ino !== opened.ino || after.dev !== opened.dev || after.size !== opened.size || afterPath.size !== opened.size || after.mtimeNs !== opened.mtimeNs || afterPath.mtimeNs !== opened.mtimeNs) return null;
    const afterDir = fs.lstatSync(directory,{bigint:true}), afterDirHandle = fs.fstatSync(directoryFd,{bigint:true});
    if (!realDirectory(afterDir) || !realDirectory(afterDirHandle) || !same(afterDir,afterDirHandle) || afterDirHandle.ino !== openedDir.ino || afterDirHandle.dev !== openedDir.dev) return null;
    return data;
  } catch { return null; }
  finally { if (fd !== undefined) try { fs.closeSync(fd); } catch {} if (directoryFd !== undefined) try { fs.closeSync(directoryFd); } catch {} }
}

function validReplyWave(bytes) {
  if (!Buffer.isBuffer(bytes) || bytes.length < 44 || bytes.length > maxReplyAudio || bytes.toString('ascii',0,4) !== 'RIFF' || bytes.toString('ascii',8,12) !== 'WAVE' || bytes.readUInt32LE(4) !== bytes.length - 8) return false;
  let format = false, audio = false, at = 12;
  while (at+8 <= bytes.length) {
    const tag = bytes.toString('ascii',at,at+4), size = bytes.readUInt32LE(at+4), offset = at+8;
    if (size > bytes.length-offset || offset+size+(size&1)>bytes.length) return false;
    if (tag === 'fmt ') {
      if (format || size < 16 || bytes.readUInt16LE(offset)!==1 || ![1,2].includes(bytes.readUInt16LE(offset+2)) || bytes.readUInt32LE(offset+4)<8000 || bytes.readUInt32LE(offset+4)>48000 || bytes.readUInt16LE(offset+14)!==16) return false;
      const align=bytes.readUInt16LE(offset+2)*2; if(bytes.readUInt16LE(offset+12)!==align || bytes.readUInt32LE(offset+8)!==bytes.readUInt32LE(offset+4)*align) return false;
      format=true;
    }
    if (tag === 'data') { if (audio || !size || size%2) return false; audio=true; }
    at=offset+size+(size&1);
  }
  return format && audio && at === bytes.length;
}
function decodeReply(value) {
  if (typeof value !== 'string' || value.length > Math.ceil(maxReplyAudio/3)*4 || value.length%4 || !/^[A-Za-z0-9+/]+={0,2}$/.test(value)) return null;
  const bytes = Buffer.from(value,'base64');
  return bytes.toString('base64')===value && validReplyWave(bytes) ? bytes : null;
}

function createDesktopTalkRelay({ now=Date.now, platform=process.platform }={}) {
  let lease=null, owner=null, turn=null, lastStart=-Infinity, publish=null;
  const clients=new Map(), seen=new Map(), pendingRemoval=new Set();
  const names = id => idPattern.test(id) ? ['input.wav','input.pending','reply.wav','reply.pending'].map(s=>`talk-${id}-${s}`) : [];
  function validLease(directory) {
    try { const s=fs.lstatSync(directory); return leasePattern.test(path.basename(directory)) && s.isDirectory() && !s.isSymbolicLink(); } catch { return false; }
  }
  function remove(directory,filename) { try { fs.unlinkSync(path.join(directory,filename)); } catch {} }
  function cleanup(directory) {
    if (!validLease(directory)) return;
    for (const filename of ['talk-command.json','talk-command.pending','talk-command.claimed','talk-state.json','talk-state.pending']) remove(directory,filename);
    try { for (const name of fs.readdirSync(directory)) if (/^talk-[a-f0-9]{32}-(?:input|reply)\.(?:wav|pending)$/.test(name)) remove(directory,name); } catch {}
  }
  function flushRemovals() { if (!lease || !validLease(lease)) return; for (const filename of pendingRemoval) { try { fs.unlinkSync(path.join(lease,filename)); pendingRemoval.delete(filename); } catch(error) { if(error.code==='ENOENT') pendingRemoval.delete(filename); } } }
  function cleanupTurn(item) { if (item && lease && validLease(lease)) { for(const filename of names(item.id)) pendingRemoval.add(filename); flushRemovals(); } if(item)item.input=null; }
  function write(directory,filename,pending,bytes) {
    if (!validLease(directory)) return false;
    let staged=false;
    try { fs.writeFileSync(path.join(directory,pending),bytes,{mode:0o600,flag:'wx'}); staged=true; fs.renameSync(path.join(directory,pending),path.join(directory,filename)); return true; }
    catch { return false; }
    finally { if(staged) remove(directory,pending); }
  }
  function writeState(value) {
    publish=value; flush();
  }
  function flush() { if (lease && publish && write(lease,'talk-state.json','talk-state.pending',JSON.stringify(publish))) publish=null; }
  function state(item,stage,extra={}) { writeState({version:1,id:item.id,stage,provider:item.context.voiceProvider,speaker:!item.context.speakerMuted,...extra}); }
  function terminal(stage,message) {
    if(!turn)return;
    const item=turn; turn=null; cleanupTurn(item); state(item,stage,message?{message}:{});
  }
  function deny(id,message) {
    writeState({version:1,id,stage:'error',provider:'windows',speaker:false,message});
  }
  function prune() {
    const time=now();
    for(const [id,value] of clients)if(time-value.seenAt>contextTTL || time<value.seenAt) clients.delete(id);
    for(const [id,value] of seen)if(time-value>300000)seen.delete(id);
    if(!clients.has(owner))owner=null;
  }
  function eligible(context) { return Boolean(context && context.ready && !context.micMuted && (context.voiceProvider!=='nvidia'||context.cloudConsent)); }
  function contextFresh(item) { const client=clients.get(item.clientId); return Boolean(owner===item.clientId && client && sameContext(item.context,client.context)); }
  function start(command,visible) {
    if(seen.has(command.id))return;
    if(seen.size>=256)seen.delete(seen.keys().next().value);
    seen.set(command.id,now());
    const selected=clients.get(owner), context=selected?.context;
    if(turn) return;
    if(!visible){deny(command.id,'Desktop Talk needs the visible mascot. Try again.');return;}
    if(pendingRemoval.size){deny(command.id,'Please wait a moment, then try Talk.');return;}
    if(now()-lastStart<1500){deny(command.id,'Please wait a moment, then try Talk.');return;}
    lastStart=now();
    if(!eligible(context)){deny(command.id,context?.micMuted?'Your microphone is muted in Seneschal.':context?.voiceProvider==='nvidia'&&!context.cloudConsent?'Accept NVIDIA cloud-audio consent in Voice before using Talk.':'Select an idle conversation and model in Seneschal first.');return;}
    turn={id:command.id,clientId:owner,context:{...context},phase:'listening',deadline:now()+40000,lastCommand:command.issuedAt,input:null};
    state(turn,'listening');
  }
  function submit(command) {
    if(!turn || turn.id!==command.id || turn.phase!=='listening')return;
    if(!contextFresh(turn)||!eligible(clients.get(owner)?.context)){terminal('error',errors['context-changed']);return;}
    const inputFile=`talk-${turn.id}-input.wav`;
    if(turn.context.voiceProvider==='nvidia'){
      const bytes=Object.hasOwn(command,'text')?null:readLeaseBytes(lease,inputFile,maxInputAudio,platform);
      remove(lease,inputFile);
      if(!bytes||!validWave(bytes)){terminal('error','Desktop microphone audio was unavailable. Try Talk again.');return;}
      turn.input={audioBase64:bytes.toString('base64')};
    }else{
      const text=typeof command.text==='string'?command.text.trim():'';
      if(!text||text.length>maxText||/\x00|^\s*\/|@session\[/i.test(text)){terminal('error',errors['empty-input']);return;}
      turn.input={text};
    }
    turn.phase='queued'; turn.deadline=now()+90000; state(turn,'processing');
  }
  function poll(directory,{visible=false,focused=false}={}) {
    if(lease!==directory||!validLease(directory))return;
    prune();
    if(turn && (now()>turn.deadline || !contextFresh(turn) || focused===true)) terminal('error',now()>turn.deadline?'Desktop Talk timed out. The conversation was not automatically cancelled.':errors['context-changed']);
    if(turn && visible===false)terminal('cancelled');
    flushRemovals(); flush();
    const name='talk-command.json', claimed='talk-command.claimed'; let claimedFile=false, command;
    try { const incoming=fs.lstatSync(path.join(directory,name)); if(!incoming.isFile()||incoming.isSymbolicLink()){if(incoming.isSymbolicLink())remove(directory,name);return;} fs.renameSync(path.join(directory,name),path.join(directory,claimed)); claimedFile=true;
      const bytes=readLeaseBytes(directory,claimed,Math.max(16384,maxText*4+256),platform); if(bytes)command=parseCommand(JSON.parse(bytes.toString('utf8')));
    }catch{}finally{if(claimedFile) remove(directory,claimed);}
    if(!command || command.issuedAt>now()+2000 || now()-command.issuedAt>10000)return;
    if(command.action==='start'){start(command,visible===true&&!focused);return;}
    if(!turn||turn.id!==command.id||command.issuedAt<turn.lastCommand)return;
    turn.lastCommand=command.issuedAt;
    if(command.action==='cancel'){terminal('cancelled');return;}
    if(command.action==='done'&&turn.phase==='speaking'){terminal('completed');return;}
    if(command.action==='submit') submit(command);
  }
  function act(value){
    if(!object(value)||typeof value.clientId!=='string'||!clientPattern.test(value.clientId))throw fault();
    prune();
    if(value.action==='sync'){
      if(!exact(value,['action','clientId','focused','context'])||!boolean(value.focused))throw fault();
      const context=parseContext(value.context);
      if(!clients.has(value.clientId)&&clients.size>=32){const victim=[...clients.keys()].find(id=>id!==owner);if(victim)clients.delete(victim);}
      clients.set(value.clientId,{context,seenAt:now()});
      if(value.focused)owner=value.clientId;
      if(turn&&!contextFresh(turn)) terminal('error',errors['context-changed']);
      if(turn&&value.focused)terminal('cancelled');
      if(turn && turn.clientId===value.clientId && context?.speakerMuted && turn.phase==='speaking'){terminal('completed');}
      let job=null;
      if(turn && turn.clientId===value.clientId && turn.phase==='queued' && owner===value.clientId){
        if(!eligible(context)){terminal('error',errors['context-changed']);}
        else{
          const {sessionID,directory,providerID,modelID,agent,variant,voiceProvider}=turn.context;
          job={id:turn.id,sessionID,directory,providerID,modelID,agent,variant,voiceProvider,input:turn.input};
          turn.input=null;turn.phase='claimed';turn.deadline=now()+300000;
        }
      }
      return {activeID:turn?.clientId===value.clientId?turn.id:null,job};
    }
    if(value.action!=='result'||typeof value.id!=='string'||!idPattern.test(value.id)||!['completed','error','waiting','speaking'].includes(value.status))throw fault();
    if(!turn||turn.id!==value.id||turn.clientId!==value.clientId||turn.phase!=='claimed'||!contextFresh(turn))return {activeID:null,accepted:false};
    const basic=['action','clientId','id','status'];
    if(value.status==='waiting') { if(!exact(value,basic))throw fault();return {activeID:turn.id,accepted:true}; }
    if(value.status==='error') {if(!exact(value,[...basic,'message'])||!Object.hasOwn(errors,value.message))throw fault(); terminal('error',errors[value.message]);return {activeID:null,accepted:true};}
    if(value.status==='completed'){if(!exact(value,basic))throw fault();terminal('completed');return {activeID:null,accepted:true};}
    const current=clients.get(turn.clientId).context;
    if(current.speakerMuted||turn.context.speakerMuted){terminal('completed');return {activeID:null,accepted:true};}
    if(turn.context.voiceProvider==='windows'){
      if(!exact(value,[...basic,'text'])||typeof value.text!=='string'||!value.text.trim()||value.text.length>maxText||/\x00/.test(value.text))throw fault();
      turn.phase='speaking';turn.deadline=now()+120000;state(turn,'speaking',{text:value.text});
    }else{
      if(!exact(value,[...basic,'audioBase64']))throw fault();
      const bytes=decodeReply(value.audioBase64);
      if(!bytes||!write(lease,`talk-${turn.id}-reply.wav`,`talk-${turn.id}-reply.pending`,bytes)){terminal('error',errors['voice-failed']);return {activeID:null,accepted:false};}
      turn.phase='speaking';turn.deadline=now()+120000;state(turn,'speaking',{audio:true});
    }
    return {activeID:turn.id,accepted:true};
  }
  return {
    act,
    attach(directory){if(lease!==directory){if(lease)cleanup(lease);turn=null;publish=null;seen.clear();pendingRemoval.clear();lease=validLease(directory)?directory:null;}},
    poll,
    detach(directory){if(lease===directory){cleanup(directory);turn=null;publish=null;lease=null;seen.clear();pendingRemoval.clear();}},
    cleanup,
    dispose(){if(lease)cleanup(lease);lease=null;turn=null;publish=null;clients.clear();seen.clear();pendingRemoval.clear();owner=null;}
  };
}
module.exports={ createDesktopTalkRelay, validReplyWave };
