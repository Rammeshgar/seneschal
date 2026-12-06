/* User-selected ordinary file copies; one approved Build message, no native tool grants. */
(function (root) {
  'use strict';
  const MAX_FILES=8, MAX_BYTES=192*1024, MINUTES=new Set([5,15,30,60]);
  const ACTIVE=new Set(['checking','armed']), TERMINAL=new Set(['used','revoked','expired']);
  const COPY={
    title:['Preapproved task reads','خواندن‌های از پیش تأییدشدهٔ کار'], bounded:['Current task only','فقط کار فعلی'],
    policyDescription:['Authorize selected text-file copies for the next typed Build message in one conversation. The selected model can use those references without needing to read the originals. Native tool requests still follow the saved policy.','نسخه‌های منتخب فایل متنی را برای پیام تایپی بعدی ساخت در یک گفت‌وگو مجاز کنید. مدل می‌تواند بدون خواندن فایل اصلی از منابع استفاده کند. درخواست ابزارهای اصلی همچنان تابع سیاست ذخیره‌شده‌اند.'],
    manage:['Manage task read scope','مدیریت محدودهٔ خواندن کار'], quickDescription:['Authorize file copies for the next Build task','مجازکردن نسخه‌های فایل برای کار ساخت بعدی'],
    revoke:['Revoke now','لغو فوری'], close:['Close','بستن'], eyebrow:['NORMAL BUILD CONVERSATION · EXPLICIT DATA SCOPE','گفت‌وگوی عادی ساخت · محدودهٔ صریح داده‌ها'],
    description:['Choose ordinary text-file copies for a single task in the current Build conversation. No original file is modified. This does not grant native tool approvals, shell commands, network actions, or broad folder access.','نسخهٔ فایل‌های متنی عادی را برای یک کار در گفت‌وگوی ساخت فعلی انتخاب کنید. فایل اصلی تغییر نمی‌کند. این گزینه مجوز ابزارهای اصلی، فرمان‌ها، عملیات شبکه یا دسترسی گسترده به پوشه‌ها را صادر نمی‌کند.'],
    activeHeading:['Current authorization','مجوز فعلی'], revokeNote:['Revoke removes unused copies and prevents future attachment. Information already sent to a model cannot be withdrawn; stop a running task separately if needed.','لغو، نسخه‌های استفاده‌نشده را حذف می‌کند و مانع پیوست بعدی می‌شود. داده‌ای که به مدل فرستاده شده قابل بازگردانی نیست؛ در صورت نیاز کار درحال اجرا را جداگانه متوقف کنید.'],
    prepareHeading:['Prepare the next Build task','آماده‌سازی کار ساخت بعدی'], scopeHeading:['Choose the exact scope','محدودهٔ دقیق را انتخاب کنید'],
    conversation:['Conversation','گفت‌وگو'], directory:['Working folder','پوشهٔ کاری'], model:['Selected model','مدل منتخب'], role:['Agent role','نقش دستیار'], build:['Build','ساخت'],
    timeLimit:['Authorization expires after','زمان انقضای مجوز'], minutes5:['5 minutes','۵ دقیقه'], minutes15:['15 minutes','۱۵ دقیقه'], minutes30:['30 minutes','۳۰ دقیقه'], minutes60:['60 minutes','۶۰ دقیقه'],
    files:['Reference files (explicit copies)','فایل‌های مرجع (نسخه‌های صریح)'], fileHelp:['Choose 1–8 ordinary UTF-8 files, at most 192 KiB total. You may select files outside the project. Only those copies are included, never folder access or credentials.','۱ تا ۸ فایل متنی عادی UTF-8 با مجموع حداکثر ۱۹۲ کیبی‌بایت انتخاب کنید. می‌توانید فایل‌هایی خارج از پروژه انتخاب کنید. فقط نسخه‌های منتخب شامل می‌شوند نه دسترسی پوشه یا اطلاعات ورود.'],
    fileNames:['Selected file names','نام‌های فایل‌های منتخب'], noFiles:['No files selected.','فایلی انتخاب نشده است.'], selection:['{count} file(s) selected · {size} KiB','{count} فایل انتخاب شد · {size} کیبی‌بایت'],
    consent:['I authorize these exact file copies for one Build message in this conversation, using the displayed model.','همین نسخه‌های دقیق فایل را برای یک پیام ساخت در این گفت‌وگو با مدل نمایش‌داده‌شده مجاز می‌کنم.'],
    historyWarning:['Management and initial attachment are PC-only. The selected provider receives these copies as part of normal conversation history on the next typed Build send; they can appear on paired devices. Later messages or model switches may include that history. Sent data cannot be recalled. Start a new conversation to keep later providers separate.','مدیریت و پیوست اولیه فقط روی رایانهٔ میزبان است. ارائه‌دهندهٔ منتخب این نسخه‌ها را همراه تاریخچهٔ عادی گفت‌وگو در ارسال تایپی بعدی ساخت دریافت می‌کند؛ ممکن است روی دستگاه‌های جفت‌شده نیز نمایش داده شوند. پیام‌های بعدی یا تغییر مدل ممکن است آن تاریخچه را شامل شوند. دادهٔ فرستاده‌شده قابل بازگردانی نیست. برای جدا نگه‌داشتن ارائه‌دهندگان بعدی، گفت‌وگوی تازه‌ای آغاز کنید.'],
    preview:['Scope: {count} file(s) · one typed Build send · expires in {minutes} min. No model request is made by authorizing.','محدوده: {count} فایل · یک ارسال تایپی ساخت · انقضا پس از {minutes} دقیقه. مجازکردن به‌تنهایی درخواستی به مدل ارسال نمی‌کند.'],
    enable:['Authorize next Build task','مجازکردن کار ساخت بعدی'], lastHeading:['Last authorization','آخرین مجوز'], lastNote:['References are attached once. Authorize a new scope for another task. Authorizations are held only in the running host.','منابع فقط یک بار پیوست می‌شوند. برای کار دیگری محدودهٔ تازه‌ای مجاز کنید. مجوزها فقط در حافظهٔ میزبان درحال اجرا نگه داشته می‌شوند.'],
    noActive:['No preapproved references.','مرجعی از پیش تأیید نشده است.'], checkingHost:['Checking the host…','درحال بررسی میزبان…'], ready:['Ready to authorize a task.','آمادهٔ مجازکردن کار.'], unavailable:['Could not verify the host. Check the connection and try again.','تأیید میزبان ممکن نشد. اتصال را بررسی و دوباره تلاش کنید.'],
    remote:['Manage task read scopes on the host PC only.','محدودهٔ خواندن کار را فقط در رایانهٔ میزبان مدیریت کنید.'],
    needContext:['Select an ordinary conversation, a working folder, and a model first.','ابتدا یک گفت‌وگوی عادی، پوشهٔ کاری و مدل را انتخاب کنید.'], needRole:['Select the Build role for this authorization.','برای این مجوز نقش ساخت را انتخاب کنید.'],
    activeBlock:['Revoke the current authorization or use it before creating another one.','پیش از ایجاد مجوز جدید، مجوز فعلی را لغو کنید یا از آن استفاده کنید.'],
    needFile:['Select at least one ordinary text file.','حداقل یک فایل متنی عادی انتخاب کنید.'], tooMany:['Choose no more than eight files.','بیش از هشت فایل انتخاب نکنید.'], tooLarge:['Choose files no larger than 192 KiB in total.','فایل‌ها در مجموع حداکثر ۱۹۲ کیبی‌بایت باشند.'],
    unsafeInput:['Choose ordinary, non-hidden, nonempty .txt, .md, .csv or .tsv files with safe names. Do not select credentials or configuration files.','فایل‌های عادی غیرمخفی و غیرخالی با نام مجاز txt.، md.، csv. یا tsv. انتخاب کنید. اطلاعات ورود یا فایل‌های تنظیمات را انتخاب نکنید.'], duplicate:['Choose files with distinct names.','فایل‌ها باید نام‌های متمایز داشته باشند.'], invalidText:['Choose valid ordinary UTF-8 text files. Nothing was authorized.','فایل‌های متنی عادی و معتبر UTF-8 انتخاب کنید. مجوزی صادر نشد.'],
    needConsent:['Confirm the exact scope before authorizing.','پیش از مجازکردن، محدودهٔ دقیق را تأیید کنید.'], changedScope:['The scope changed. Review it and confirm again.','محدوده تغییر کرد. آن را بررسی و دوباره تأیید کنید.'],
    reading:['Reading the selected copies…','درحال خواندن نسخه‌های منتخب…'], sending:['Authorizing the scope with the host…','درحال مجازکردن محدوده نزد میزبان…'], cancelling:['Revoking authorization…','درحال لغو مجوز…'], cancelled:['The pending authorization was cancelled.','مجوز درانتظار لغو شد.'],
    startFailed:['Could not confirm authorization. Check the current host status before trying again.','تأیید مجوز ممکن نشد. پیش از تلاش دوباره وضعیت فعلی میزبان را بررسی کنید.'], revokeFailed:['Could not confirm revocation. Check the connection and try again.','تأیید لغو ممکن نشد. اتصال را بررسی و دوباره تلاش کنید.'],
    checking:['Verifying conversation and scope','درحال تأیید گفت‌وگو و محدوده'], armed:['Authorized for next Build send','مجاز برای ارسال ساخت بعدی'], used:['Authorization consumed; not reusable','مجوز استفاده شد و قابل استفادهٔ دوباره نیست'], revoked:['Revoked','لغوشده'], expired:['Expired','منقضی'],
    matching:['{count} reference file(s) ready for the next typed Build send.','{count} فایل مرجع آمادهٔ ارسال تایپی بعدی ساخت.'], mismatch:['Authorization is active in another conversation, folder, role, or model. It will not be attached here.','مجوز در گفت‌وگو، پوشه، نقش یا مدل دیگری فعال است و اینجا پیوست نمی‌شود.'], expiredLocal:['The authorization has expired. Checking host status…','مجوز منقضی شده است. درحال بررسی وضعیت میزبان…'], unknownActive:['Host status is unconfirmed; review before using this authorization.','وضعیت میزبان تأیید نشده است؛ پیش از استفاده از مجوز بررسی کنید.'],
    status:['Status','وضعیت'], expiry:['Expires','انقضا'], authorizedFiles:['Authorized file names','نام‌های فایل‌های مجاز'], notSelected:['Not selected','انتخاب نشده'], unknown:['Unknown','نامشخص']
  };

  function safeName(name) {
    if(typeof name!=='string'||name.length<1||name.length>100||name!==name.normalize('NFC')||!/^[\p{L}\p{N}][\p{L}\p{N} _.-]*$/u.test(name)||name.includes('..')||/[ .]$/.test(name)||!/\.(txt|md|csv|tsv)$/i.test(name))return false;
    const stem=name.slice(0,name.lastIndexOf('.'));
    if(!stem||/[ .]$/.test(stem)||/^(con|prn|aux|nul|com[0-9]|lpt[0-9])(?:\.|$)/i.test(stem))return false;
    return !/(?:^|[ ._-])(?:agents?|skill|claude|gemini|general|opencode|secrets?|credentials?|tokens?|passwords?|private[-_ ]?keys?|auth|settings|config|instructions?|prompts?|env|vault|ssh|keys?|id[-_]rsa|id[-_]ed25519)(?:$|[ ._-])/i.test(stem);
  }
  // Selection metadata is safe to review. Reading bytes requires checked consent and an explicit submit action.
  function describeFiles(items) {
    const files=Array.from(items||[]);let total=0;
    if(files.length>MAX_FILES)return {files,total,error:'tooMany'};
    if(!files.length)return {files,total,error:'needFile'};
    const seen=new Set();
    for(const file of files){
      if(!file||!safeName(file.name)||!Number.isSafeInteger(file.size)||file.size<1)return {files,total,error:'unsafeInput'};
      const name=file.name.toLowerCase();if(seen.has(name))return {files,total,error:'duplicate'};
      seen.add(name);total+=file.size;if(total>MAX_BYTES)return {files,total,error:'tooLarge'};
    }
    return {files,total,error:''};
  }
  function validContext(ctx) {
    return !!ctx&&/^ses[a-zA-Z0-9_-]{1,253}$/.test(ctx.sessionId||'')&&typeof ctx.directory==='string'&&ctx.directory.startsWith('/')&&ctx.directory!=='/'&&!ctx.directory.endsWith('/')&&ctx.directory.length<=2048&&!/[\x00-\x1f\x7f\\*?]/.test(ctx.directory)&&!ctx.directory.slice(1).split('/').some(part=>!part||part==='.'||part==='..')&&ctx.agent==='build'&&/^[a-zA-Z0-9._-]{1,128}$/.test(ctx.model?.providerID||'')&&/^[a-zA-Z0-9._:/-]{1,200}$/.test(ctx.model?.modelID||'');
  }
  function sameScope(active,ctx,now) {return Boolean(active&&active.status==='armed'&&active.expiresAt>now&&validContext(ctx)&&active.sessionId===ctx.sessionId&&active.directory===ctx.directory&&active.model.providerID===ctx.model.providerID&&active.model.modelID===ctx.model.modelID);}
  function sameFileSelection(left,right) {return left.length===right.length&&left.every((file,i)=>file===right[i]);}
  if(typeof module!=='undefined'&&module.exports)module.exports={safeName,describeFiles,validContext,sameScope,sameFileSelection,MAX_FILES,MAX_BYTES};
  if(!root||!root.document)return;
  const doc=root.document,$=id=>doc.getElementById(id);
  const t=(key,values={})=>{const pair=COPY[key]||[key,key];let label=pair[doc.documentElement.lang==='fa'?1:0];for(const [k,v] of Object.entries(values))label=label.split(`{${k}}`).join(String(v));return label;};
  const text=(node,value)=>{if(node&&node.textContent!==value)node.textContent=value;};
  const textValue=value=>typeof value==='string'?value.slice(0,2000):'';
  const timeText=value=>Number.isFinite(value)&&value>0?new Intl.DateTimeFormat(doc.documentElement.lang==='fa'?'fa':'en',{dateStyle:'short',timeStyle:'short'}).format(value):t('unknown');
  const localHost=()=>!doc.body.classList.contains('remote-client')&&['127.0.0.1','localhost','[::1]'].includes(root.location.hostname);
  let hostRequest,getContext,initialized=false,focusReturn=null,state={active:null,last:null};
  let connection='checking',statusInFlight=false,lastCheck=0,revision=0,pending=null,revoking=false;
  let consentKey='',consentFiles=[],contextKey='',current={},lastActiveSignature='',lastLastSignature='';

  function contextSnapshot(){
    try {const value=getContext?.()||{};return {sessionId:typeof (value.sessionId||value.sessionID)==='string'?(value.sessionId||value.sessionID):'',directory:typeof value.directory==='string'?value.directory:'',model:{providerID:typeof value.model?.providerID==='string'?value.model.providerID:'',modelID:typeof value.model?.modelID==='string'?value.model.modelID:''},modelLabel:typeof value.modelLabel==='string'?value.modelLabel:'',agent:typeof(value.agent||value.role)==='string'?(value.agent||value.role):''};}catch{return {};}
  }
  const contextFingerprint=ctx=>JSON.stringify([ctx.sessionId,ctx.directory,ctx.model?.providerID,ctx.model?.modelID,ctx.agent]);
  function modelText(ctx){const ids=ctx.model?.providerID&&ctx.model?.modelID?`${ctx.model.providerID} / ${ctx.model.modelID}`:'';return ctx.modelLabel&&ids?`${ctx.modelLabel} · ${ids}`:ids||t('notSelected');}
  function clearConsent(){consentKey='';consentFiles=[];if($('taskReferenceConsent'))$('taskReferenceConsent').checked=false;}
  function syncContext(){current=contextSnapshot();const key=contextFingerprint(current);if(contextKey!==key){contextKey=key;clearConsent();}text($('taskReferenceContextSession'),current.sessionId||t('notSelected'));text($('taskReferenceContextDirectory'),current.directory||t('notSelected'));text($('taskReferenceContextModel'),modelText(current));text($('taskReferenceContextRole'),current.agent==='build'?t('build'):current.agent||t('notSelected'));}
  const draft=()=>({minutes:Number($('taskReferenceTime').value),selection:describeFiles($('taskReferenceFiles').files)});
  const fingerprint=(ctx,value)=>JSON.stringify([contextFingerprint(ctx),value.minutes,value.selection.files.map(file=>[file.name,file.size,file.lastModified])]);
  function block(){if(!localHost())return 'remote';if(pending)return pending.cancelled?'cancelling':pending.stage==='reading'?'reading':'sending';if(revoking)return 'cancelling';if(connection!=='ready')return connection==='checking'?'checkingHost':'unavailable';if(state.active)return 'activeBlock';if(current.sessionId&&current.agent!=='build')return 'needRole';if(!validContext(current))return 'needContext';return '';}
  const draftError=value=>!MINUTES.has(value.minutes)?'changedScope':value.selection.error;
  function errorMessage(label){const node=$('taskReferenceError');node.hidden=!label;text(node,label?t(label):'');}
  function renderFileSelection(value){
    const list=$('taskReferenceFileList'),files=value.selection.files,total=value.selection.total;
    const summary=files.length?t('selection',{count:files.length,size:(Math.max(0,total)/1024).toFixed(1)}):t('noFiles');
    text($('taskReferenceFileSummary'),value.selection.error&&value.selection.error!=='needFile'?`${summary} — ${t(value.selection.error)}`:summary);
    const signature=JSON.stringify(files.map(file=>[file.name,file.size]));
    if(list.dataset.signature!==signature){list.replaceChildren();list.dataset.signature=signature;for(const file of files){const li=doc.createElement('li');li.textContent=textValue(file.name);li.dir='auto';list.append(li);}}
    list.hidden=!files.length;list.setAttribute('aria-label',t('fileNames'));
    $('taskReferenceFiles').setAttribute('aria-invalid',String(!!value.selection.error&&value.selection.error!=='needFile'));
  }
  function renderForm(){
    const value=draft(),blocking=block(),invalid=draftError(value),key=fingerprint(current,value),consistent=consentKey===key&&sameFileSelection(consentFiles,value.selection.files);
    if($('taskReferenceConsent').checked&&!consistent)clearConsent();
    renderFileSelection(value);
    text($('taskReferencePreview'),t('preview',{count:value.selection.files.length,minutes:value.minutes}));
    $('taskReferenceFields').disabled=Boolean(blocking);
    $('taskReferenceConsent').disabled=Boolean(blocking||invalid);
    $('taskReferenceEnable').disabled=Boolean(blocking||invalid||!$('taskReferenceConsent').checked||!consistent);
    text($('taskReferenceFormHelp'),t(blocking||invalid||(!$('taskReferenceConsent').checked?'needConsent':'ready')));
    $('taskReferenceForm').setAttribute('aria-busy',String(Boolean(pending||revoking)));
  }
  function pair(parent,key,value){const div=doc.createElement('div'),dt=doc.createElement('dt'),dd=doc.createElement('dd');dt.textContent=t(key);dd.textContent=value||t('unknown');dd.dir='auto';div.append(dt,dd);parent.append(div);}
  function renderDetails(container,summary){
    container.replaceChildren();if(!summary)return;
    pair(container,'status',t(summary.status));pair(container,'conversation',summary.sessionId);pair(container,'directory',summary.directory);pair(container,'model',modelText(summary));pair(container,'authorizedFiles',summary.files.join(', '));pair(container,'expiry',timeText(summary.expiresAt));
  }
  function renderActive(){
    $('taskReferenceActive').hidden=!state.active&&!pending; const preview=state.active||(pending?{status:pending.cancelled?'cancelling':pending.stage,sessionId:pending.context.sessionId,directory:pending.context.directory,model:pending.context.model,files:pending.value.selection.files.map(file=>file.name),expiresAt:null}:null);
    const signature=JSON.stringify([preview,doc.documentElement.lang]);if(lastActiveSignature!==signature){lastActiveSignature=signature;renderDetails($('taskReferenceActiveDetails'),preview);}
    $('taskReferenceLast').hidden=!state.last; const endSignature=JSON.stringify([state.last,doc.documentElement.lang]);if(lastLastSignature!==endSignature){lastLastSignature=endSignature;renderDetails($('taskReferenceLastDetails'),state.last);}
  }
  function headline(){
    if(!localHost())return t('remote');if(revoking)return t('cancelling');if(pending)return t(pending.cancelled?'cancelling':pending.stage==='reading'?'reading':'sending');
    if(state.active){if(state.active.expiresAt<=Date.now())return t('expiredLocal');if(connection!=='ready')return t('unknownActive');if(state.active.status==='checking')return t('checking');return sameScope(state.active,current,Date.now())?t('matching',{count:state.active.fileCount}):t('mismatch');}
    if(connection==='checking')return t('checkingHost');if(connection!=='ready')return t('unavailable');return t('noActive');
  }
  function render(){if(!initialized)return;syncContext();const operating=Boolean(state.active||pending),local=localHost(),label=headline();text($('taskReferenceStripStatus'),label);text($('taskReferencePolicyStatus'),label);text($('taskReferenceRailStatus'),label);text($('taskReferenceStatus'),label);$('taskReferenceStrip').hidden=!(local&&operating);$('taskReferenceStatus').dataset.state=!local||connection==='unavailable'||(state.active&&!sameScope(state.active,current,Date.now())&&state.active.status==='armed')?'warning':operating?'active':'ready';for(const btn of doc.querySelectorAll('[data-task-reference-revoke]')){btn.hidden=!(local&&operating);btn.disabled=revoking||Boolean(pending?.cancelled&&!state.active);}renderActive();renderForm();}
  function localize(){for(const node of doc.querySelectorAll('[data-tr-label]'))text(node,t(node.dataset.trLabel));render();}
  function summary(value){
    if(!value||typeof value.id!=='string'||!/^ref_[a-f0-9]{32}$/.test(value.id)||typeof value.sessionId!=='string'||typeof value.directory!=='string'||!value.model||typeof value.model.providerID!=='string'||typeof value.model.modelID!=='string'||!Array.isArray(value.files)||value.files.length>MAX_FILES||value.fileCount!==value.files.length||!value.files.length||value.files.some(name=>!safeName(name)))throw Error('Invalid host authorization');
    return {id:value.id,status:value.status,sessionId:value.sessionId,directory:value.directory,model:{providerID:value.model.providerID,modelID:value.model.modelID},files:[...value.files],fileCount:value.files.length,createdAt:Number(value.createdAt)||0,expiresAt:Number(value.expiresAt)||0,completedAt:Number(value.completedAt)||0};
  }
  function setStatus(result){if(!result||!('active' in result)||!('last' in result))throw Error('Invalid host status');const active=result.active===null?null:summary(result.active),last=result.last===null?null:summary(result.last);if((active&&!ACTIVE.has(active.status))||(last&&!TERMINAL.has(last.status)))throw Error('Invalid host status');state={active,last};connection='ready';lastCheck=Date.now();}
  function samePending(task,active){return !!active&&active.sessionId===task.context.sessionId&&active.directory===task.context.directory&&active.model.providerID===task.context.model.providerID&&active.model.modelID===task.context.model.modelID&&active.createdAt>=task.startedAt-1000&&active.files.length===task.value.selection.files.length&&active.files.every((name,i)=>name===task.value.selection.files[i].name);}
  async function checkStatus(force=false){
    if(!initialized||!localHost()||statusInFlight||pending?.stage==='reading'||revoking)return;const now=Date.now(),interval=state.active||$('taskReferenceDialog').open||pending?2000:10000;if(!force&&now-lastCheck<interval)return;
    const version=revision;statusInFlight=true;lastCheck=now;
    try{const result=await hostRequest({action:'status'});if(version===revision)setStatus(result);}catch{if(version===revision)connection='unavailable';}finally{statusInFlight=false;render();}
  }
  // The only file-byte read path. It runs after consent and explicit form submit.
  async function readCopies(task){const copies=[];let total=0;for(const file of task.value.selection.files){if(task.cancelled)return null;const buffer=await file.arrayBuffer();if(task.cancelled)return null;if(buffer.byteLength<1||buffer.byteLength>MAX_BYTES||buffer.byteLength!==file.size)throw Error('invalidText');total+=buffer.byteLength;if(total>MAX_BYTES)throw Error('invalidText');let result;try{result=new root.TextDecoder('utf-8',{fatal:true}).decode(buffer);}catch{throw Error('invalidText');}if(!result||/[\x00-\x08\x0b\x0c\x0e-\x1f\x7f-\x9f\ufffd]/u.test(result))throw Error('invalidText');copies.push({name:file.name,text:result});}return copies;}
  async function enableScope(event){
    event.preventDefault();syncContext();const value=draft(),key=fingerprint(current,value),blocking=block(),invalid=draftError(value);if(blocking||invalid||!$('taskReferenceConsent').checked||consentKey!==key||!sameFileSelection(consentFiles,value.selection.files)){errorMessage(blocking||invalid||'needConsent');render();return;}
    const task={context:current,value,key,stage:'reading',cancelled:false,directlyRevoked:false,startedAt:Date.now()};pending=task;revision++;render();errorMessage('');let sent=false,revokeId='';
    try{const files=await readCopies(task);if(!files||task.cancelled)return;const live=draft();if(!localHost()||!$('taskReferenceConsent').checked||consentKey!==key||fingerprint(contextSnapshot(),live)!==key||!sameFileSelection(task.value.selection.files,live.selection.files)){errorMessage('changedScope');return;}task.stage='sending';render();sent=true;
      const result=await hostRequest({action:'enable',consent:true,sessionId:task.context.sessionId,directory:task.context.directory,model:task.context.model,minutes:value.minutes,files});revision++;if(!task.directlyRevoked){setStatus(result);if(task.cancelled&&samePending(task,state.active))revokeId=state.active.id;}$('taskReferenceFiles').value='';
    }catch{if(sent){connection='unavailable';errorMessage('startFailed');}else if(!task.cancelled)errorMessage('invalidText');}finally{pending=null;clearConsent();if(task.cancelled&&!sent)errorMessage('cancelled');render();if(revokeId)void revokeById(revokeId);else if(sent)void checkStatus(true);}
  }
  async function revokeById(id){if(!localHost()||!state.active||state.active.id!==id||revoking)return;revoking=true;revision++;errorMessage('');render();try{setStatus(await hostRequest({action:'revoke',id}));}catch{connection='unavailable';errorMessage('revokeFailed');}finally{revoking=false;render();void checkStatus(true);}}
  function revokeActive(){if(!localHost())return;if(pending){pending.cancelled=true;clearConsent();if(state.active&&pending.stage==='sending'){pending.directlyRevoked=true;void revokeById(state.active.id);}else{render();void checkStatus(true);}return;}if(state.active)void revokeById(state.active.id);}
  function scopeForPrompt(ctx){if(!initialized||!localHost()||pending||revoking)return null;return sameScope(state.active,ctx,Date.now())?state.active.id:null;}
  function onConsumed(result){if(!initialized||!result||typeof result.id!=='string')return;revision++;if(state.active?.id===result.id){state={active:null,last:{...state.active,status:'used',completedAt:Date.now()}};render();}void checkStatus(true);}
  function open(trigger){if(!initialized)return;focusReturn=trigger||doc.activeElement;const quick=$('workspaceQuickPanel');if(quick?.matches(':popover-open')){quick.hidePopover();focusReturn=$('workspaceQuickButton');}const dialog=$('taskReferenceDialog');clearConsent();errorMessage('');render();if(!dialog.open){dialog.showModal();$('taskReferenceClose').focus({preventScroll:true});}void checkStatus(true);}
  function refresh(){if(initialized){render();void checkStatus(false);}}
  function init(options={}){
    if(initialized||typeof options.request!=='function'||typeof options.getContext!=='function'||!$('taskReferenceDialog'))return;hostRequest=options.request;getContext=options.getContext;initialized=true;
    for(const trigger of doc.querySelectorAll('[data-task-reference-open]'))trigger.addEventListener('click',()=>open(trigger));for(const trigger of doc.querySelectorAll('[data-task-reference-revoke]'))trigger.addEventListener('click',revokeActive);
    const dialog=$('taskReferenceDialog');$('taskReferenceClose').addEventListener('click',()=>dialog.close());dialog.addEventListener('close',()=>{if(!pending)clearConsent();const target=focusReturn?.isConnected&&focusReturn.getClientRects().length?focusReturn:$('workspaceQuickButton');target?.focus({preventScroll:true});});
    $('taskReferenceForm').addEventListener('submit',event=>void enableScope(event));
    for(const id of ['taskReferenceTime','taskReferenceFiles']){const field=$(id),changed=()=>{clearConsent();errorMessage('');render();};field.addEventListener('input',changed);field.addEventListener('change',changed);}
    $('taskReferenceConsent').addEventListener('change',()=>{syncContext();const value=draft();if($('taskReferenceConsent').checked&&!block()&&!draftError(value)){consentKey=fingerprint(current,value);consentFiles=[...value.selection.files];}else clearConsent();render();});
    root.addEventListener('seneschal:languagechange',()=>{clearConsent();localize();});root.addEventListener('focus',()=>void checkStatus(true));doc.addEventListener('visibilitychange',()=>{if(!doc.hidden)void checkStatus(true);});root.setInterval(()=>{if(!doc.hidden||state.active||pending)refresh();},2000);localize();void checkStatus(true);
  }
  root.SeneschalTaskReferences={init,refresh,open,scopeForPrompt,onConsumed};
})(typeof window!=='undefined'?window:null);
