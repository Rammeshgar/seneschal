/* User-supplied text copies, one bounded document result, no native tool grants. */
(function (root) {
  'use strict';
  const MAX_FILES = 8, MAX_BYTES = 192 * 1024;
  const TYPES = new Set(['summary', 'draft', 'organize', 'review']);
  const MINUTES = new Set([5, 15, 30, 60]);
  const ACTIVE = new Set(['preparing', 'running']);
  const TERMINAL = new Set(['completed', 'revoked', 'expired', 'failed']);
  const COPY = {
    documents:['Unattended docs','اسناد بدون حضور'], title:['Unattended document tasks','کارهای سند بدون حضور'], bounded:['Bounded','محدود'],
    policyDescription:['Run a separate document task on explicitly selected text-file copies with a time limit. No native tool permissions change, and you can revoke the task anytime.','کاری جداگانه با نسخه‌هایی از فایل‌های متنی که انتخاب می‌کنید و محدودیت زمانی اجرا کنید. مجوز ابزارهای اصلی تغییر نمی‌کند و هر زمان می‌توانید کار را لغو کنید.'],
    manage:['Manage document tasks','مدیریت کارهای سند'], revoke:['Revoke now','لغو فوری'], close:['Close','بستن'],
    eyebrow:['INDEPENDENT DOCUMENT JOB','کار مستقل سند'],
    description:['Ask your chosen model to summarize, draft, organize, or review text. Your regular chat and its approval policy stay unchanged.','از مدل منتخب بخواهید متن را خلاصه، پیش‌نویس، سازمان‌دهی یا بازبینی کند. گفت‌وگوی عادی و سیاست مجوز آن تغییر نمی‌کند.'],
    checking:['Checking the host…','در حال بررسی رایانهٔ میزبان…'], remote:['Create, revoke and download document tasks on the host PC only.','ایجاد، لغو و دریافت کارهای سند فقط روی رایانهٔ میزبان ممکن است.'],
    unavailable:['Could not verify the current task status. Retry on the host before starting anything new.','وضعیت فعلی کار تأیید نشد. پیش از آغاز کاری تازه روی میزبان دوباره تلاش کنید.'],
    ready:['Ready for a new bounded document task.','آمادهٔ کار تازهٔ سند با دامنهٔ محدود.'],
    noActive:['No active document task.','کار سند فعالی وجود ندارد.'],
    noToolGrants:['No automatic tool approvals','هیچ مجوز خودکار ابزار'], activeHeading:['Current task','کار فعلی'],
    activeTask:['Document task active','کار سند فعال است'], preparing:['Preparing','آماده‌سازی'], running:['Working','در حال کار'],
    completed:['Completed','تکمیل شد'], revoked:['Revoked','لغو شد'], expired:['Expired','مهلت پایان یافت'], failed:['Failed','ناموفق'],
    revokeNote:['Revoking stops the local task and discards a pending result. Information already sent to a model cannot be withdrawn, and charges may still apply.','لغو، کار محلی را متوقف و نتیجهٔ دریافت‌نشده را حذف می‌کند. اطلاعاتی که به مدل ارسال شده‌اند قابل بازپس‌گیری نیستند و ممکن است هزینه اعمال شود.'],
    newHeading:['Prepare a task','آماده‌سازی یک کار'], conversation:['Conversation','گفت‌وگو'], project:['Working folder','پوشهٔ کاری'],
    model:['Selected model','مدل منتخب'], notSelected:['Not selected','انتخاب نشده'], scopeHeading:['Task scope','دامنهٔ کار'], taskType:['Task type','نوع کار'],
    summary:['Summarize','خلاصه‌سازی'], draft:['Draft a document','پیش‌نویس سند'], organize:['Organize notes or data','سازمان‌دهی یادداشت یا داده'], review:['Review and suggest edits','بازبینی و پیشنهاد ویرایش'],
    timeLimit:['Time limit','محدودیت زمانی'], minutes5:['5 minutes','۵ دقیقه'], minutes15:['15 minutes','۱۵ دقیقه'], minutes30:['30 minutes','۳۰ دقیقه'], minutes60:['60 minutes','۶۰ دقیقه'],
    instructions:['What should the model produce?','مدل چه چیزی تولید کند؟'], instructionsPlaceholder:['For example: Summarize the meeting notes and list action items.','برای مثال: یادداشت جلسه را خلاصه و کارهای بعدی را فهرست کن.'],
    instructionsHelp:['Use ordinary document requests. Up to 4,000 characters; the model has no native tools, browser, shell, or delegation.','درخواست عادی سند بنویسید. حداکثر ۴۰۰۰ نویسه؛ مدل به ابزارهای اصلی، مرورگر، فرمان یا واگذاری دسترسی ندارد.'],
    files:['Input files (explicit copies)','فایل‌های ورودی (نسخه‌های صریح)'],
    filesHelp:['Choose up to eight ordinary UTF-8 text files, at most 192 KiB total. You may select files from another folder; this grants access only to those copies. No original file is modified. Draft tasks may use no files.','حداکثر هشت فایل متنی عادی UTF-8 تا مجموع ۱۹۲ کیبی‌بایت انتخاب کنید. می‌توانید فایل‌هایی از پوشهٔ دیگر انتخاب کنید؛ دسترسی فقط به همان نسخه‌ها خواهد بود. فایل اصلی تغییر نمی‌کند. برای پیش‌نویس انتخاب فایل الزامی نیست.'],
    noFiles:['No files selected.','فایلی انتخاب نشده است.'], selection:['{count} file(s) selected · {size} KiB','{count} فایل انتخاب شد · {size} کیبی‌بایت'], fileNames:['Selected file names','نام فایل‌های منتخب'],
    output:['New result filename','نام فایل نتیجهٔ تازه'], outputHelp:['A new .txt or .md result is stored on the host. Download it after completion; existing files are not overwritten.','نتیجهٔ تازهٔ txt. یا md. روی میزبان ذخیره می‌شود. پس از تکمیل آن را دریافت کنید؛ فایل‌های فعلی بازنویسی نمی‌شوند.'],
    reviewScope:['Review before starting','بازبینی پیش از آغاز'],
    disclosure:['Your instructions and selected file contents will be sent to the displayed model provider. Do not select private or sensitive material unless you are authorized and trust that provider. No broader computer access is granted.','دستورها و محتوای فایل‌های منتخب به ارائه‌دهندهٔ نمایش‌داده‌شدهٔ مدل ارسال می‌شوند. اطلاعات خصوصی یا حساس را فقط در صورت داشتن مجوز و اعتماد به ارائه‌دهنده انتخاب کنید. دسترسی گسترده‌تر به رایانه داده نمی‌شود.'],
    consent:['I authorize this exact task, selected data, model, and time limit.','این کار دقیق، داده‌های منتخب، مدل و محدودیت زمانی را مجاز می‌دانم.'],
    start:['Start document task','آغاز کار سند'], history:['Recent results','نتیجه‌های اخیر'], refresh:['Refresh','تازه‌سازی'],
    historyHelp:['Download completed results here. The recent list resets when Seneschal restarts; saved files remain in its managed data/unattended-documents/results directory. Native approvals stay unchanged.','نتیجه‌های کامل را اینجا دریافت کنید. فهرست اخیر با راه‌اندازی دوبارهٔ سنشال پاک می‌شود؛ فایل‌های ذخیره‌شده در پوشهٔ مدیریت‌شدهٔ data/unattended-documents/results باقی می‌مانند. مجوز ابزارهای اصلی تغییر نمی‌کند.'],
    noResults:['No recent document tasks.','کار سند اخیری وجود ندارد.'], quickDescription:['Run a time-limited document task','اجرای کار سند با محدودیت زمانی'],
    needContext:['Select an existing conversation, its working folder, and a connected model first.','ابتدا یک گفت‌وگوی موجود، پوشهٔ کاری آن و یک مدل متصل را انتخاب کنید.'],
    needRole:['Choose a task type and supported time limit.','نوع کار و زمان مجاز را انتخاب کنید.'],
    needInstructions:['Enter a nonempty ordinary-document request of no more than 4,000 characters.','درخواست غیرخالی سند با حداکثر ۴۰۰۰ نویسه وارد کنید.'],
    needFile:['Select at least one text file for this task type.','برای این نوع کار دست‌کم یک فایل متنی انتخاب کنید.'],
    tooMany:['Choose no more than eight files.','بیش از هشت فایل انتخاب نکنید.'],
    tooLarge:['The complete file selection must be at most 192 KiB.','مجموع فایل‌های منتخب باید حداکثر ۱۹۲ کیبی‌بایت باشد.'],
    unsafeInput:['Choose ordinary, non-hidden, nonempty .txt, .md, .csv or .tsv files with safe names. Do not use credentials or configuration files.','فایل‌های عادی، غیرمخفی و غیرخالی با نام مجاز txt.، md.، csv. یا tsv. انتخاب کنید. فایل اطلاعات ورود یا تنظیمات انتخاب نکنید.'],
    duplicate:['Choose files with distinct names.','فایل‌هایی با نام‌های متفاوت انتخاب کنید.'],
    unsafeOutput:['Choose a new, ordinary .txt or .md filename without folders or special characters, different from any input name.','نام تازهٔ عادی txt. یا md. بدون پوشه یا نویسهٔ ویژه و متفاوت از نام فایل‌های ورودی انتخاب کنید.'],
    needConsent:['Confirm the exact scope above to enable Start.','برای فعال شدن آغاز، دامنهٔ دقیق بالا را تأیید کنید.'],
    canStart:['Ready to start this authorized task.','آمادهٔ آغاز این کار مجاز.'],
    activeBlock:['Finish or revoke the current task before starting a new one.','پیش از آغاز کار جدید، کار فعلی را به پایان برسانید یا لغو کنید.'],
    sending:['Submitting the authorized task…','در حال ارسال کار مجاز…'], reading:['Reading only the selected file copies…','در حال خواندن فقط نسخه‌های منتخب فایل…'],
    cancelling:['Cancellation requested; awaiting host confirmation…','لغو درخواست شد؛ در انتظار تأیید میزبان…'],
    cancelledBefore:['Cancelled before sending the files to the host.','پیش از ارسال فایل‌ها به میزبان لغو شد.'],
    changedScope:['The conversation, model, or task scope changed. Review it again before starting.','گفت‌وگو، مدل یا دامنهٔ کار تغییر کرد. پیش از آغاز دوباره بازبینی کنید.'],
    invalidText:['A selected file is empty, is not valid UTF-8 text, or contains unsupported binary data.','فایل منتخب خالی است، متن UTF-8 معتبر نیست یا دادهٔ دودویی نامعتبر دارد.'],
    startFailed:['The host could not confirm the requested start. Refresh its status before trying again.','میزبان آغاز کار را تأیید نکرد. پیش از تلاش دوباره وضعیت را تازه‌سازی کنید.'],
    revokeFailed:['Revocation was not confirmed. Refresh the host status and retry if the task is still active.','لغو تأیید نشد. وضعیت میزبان را تازه کنید و اگر کار فعال است دوباره تلاش کنید.'],
    downloadFailed:['Could not download the local result. Try again on the host PC.','دریافت نتیجهٔ محلی ممکن نشد. روی رایانهٔ میزبان دوباره تلاش کنید.'],
    scopePreview:['{type} · {count} file(s) · {time} · output: {name} · model: {model}','{type} · {count} فایل · {time} · خروجی: {name} · مدل: {model}'],
    status:['Status','وضعیت'], result:['Result filename','نام فایل نتیجه'], deadline:['Deadline','مهلت'], fileCount:['Input files','فایل‌های ورودی'], authorizedFiles:['Authorized file copies','نسخه‌های مجاز فایل'], download:['Download result','دریافت نتیجه'], lastKnownActive:['Last known task was active','آخرین وضعیت کار: فعال'],
    resultMeta:['{type} · {model} · {time}','{type} · {model} · {time}'], unknown:['Unknown','نامشخص']
  };

  function safeName(name, output = false) {
    if (typeof name !== 'string' || name.length < 1 || name.length > 100 || name!==name.normalize('NFC') || !/^[\p{L}\p{N}][\p{L}\p{N} _.-]*$/u.test(name) || name.includes('..') || /[ .]$/.test(name)) return false;
    if (!(output ? /\.(txt|md)$/i : /\.(txt|md|csv|tsv)$/i).test(name)) return false;
    const stem = name.slice(0,name.lastIndexOf('.'));
    if (!stem||/[ .]$/.test(stem)||/^(con|prn|aux|nul|com[0-9]|lpt[0-9])(?:\.|$)/i.test(stem)) return false;
    return !/(?:^|[ ._-])(?:agents?|skill|claude|gemini|general|opencode|secrets?|credentials?|tokens?|passwords?|private[-_ ]?keys?|auth|settings|config|instructions?|prompts?|env|vault|ssh|keys?|id[-_]rsa|id[-_]ed25519)(?:$|[ ._-])/i.test(stem);
  }
  // Metadata only: selecting or reviewing files must not read any file content.
  function describeFiles(items, taskType) {
    const files = Array.from(items || []);
    let total = 0;
    if (files.length > MAX_FILES) return {files,total,error:'tooMany'};
    const seen = new Set();
    for (const file of files) {
      if (!file || !safeName(file.name) || !Number.isSafeInteger(file.size) || file.size < 1) return {files,total,error:'unsafeInput'};
      const name = file.name.toLowerCase();
      if (seen.has(name)) return {files,total,error:'duplicate'};
      seen.add(name); total += file.size;
      if (total > MAX_BYTES) return {files,total,error:'tooLarge'};
    }
    if (!files.length && taskType !== 'draft') return {files,total,error:'needFile'};
    return {files,total,error:''};
  }
  if (typeof module !== 'undefined' && module.exports) {
    module.exports = {safeName, describeFiles, MAX_FILES, MAX_BYTES};
  }
  if (!root || !root.document) return;
  const doc = root.document, $ = id => doc.getElementById(id);
  const t = (key, values = {}) => {
    const pair = COPY[key] || [key,key];
    let label = pair[doc.documentElement.lang === 'fa' ? 1 : 0];
    for (const [k,v] of Object.entries(values)) label = label.split(`{${k}}`).join(String(v));
    return label;
  };
  const text = (node,value) => { if(node && node.textContent !== value) node.textContent = value; };
  const utf8Length = value => new root.TextEncoder().encode(value).length;
  const safeText = value => typeof value === 'string' ? value.slice(0,300) : '';
  const modelText = ctx => ctx?.model?.providerID && ctx?.model?.modelID ? `${ctx.modelLabel || ctx.model.modelID} · ${ctx.model.providerID}` : t('notSelected');
  const timeText = value => Number.isFinite(value) && value > 0 ? new Intl.DateTimeFormat(doc.documentElement.lang==='fa'?'fa':'en',{dateStyle:'short',timeStyle:'short'}).format(value) : t('unknown');
  function localHost() {
    return !doc.body.classList.contains('remote-client') && ['127.0.0.1','localhost','[::1]'].includes(root.location.hostname);
  }
  let hostRequest, getContext, initialized = false, focusReturn = null, state = {active:null,recent:[]};
  let connection = 'checking', statusInFlight = false, lastCheck = 0, revision = 0, pendingStart = null, revoking = false;
  let consentKey = '', contextKey = '', current = {}, lastHistorySignature = '', lastActiveSignature = '';
  const downloads = new Set();

  function contextSnapshot() {
    try {
      const value = getContext?.() || {};
      return {sessionID:typeof value.sessionID==='string'?value.sessionID:'',directory:typeof value.directory==='string'?value.directory:'',project:typeof value.project==='string'?value.project:'',model:{providerID:typeof value.model?.providerID==='string'?value.model.providerID:'',modelID:typeof value.model?.modelID==='string'?value.model.modelID:''},modelLabel:typeof value.modelLabel==='string'?value.modelLabel:''};
    } catch { return {}; }
  }
  function contextFingerprint(value) { return JSON.stringify([value.sessionID,value.directory,value.model?.providerID,value.model?.modelID]); }
  function validContext(value) { return /^ses[a-zA-Z0-9_-]{1,253}$/.test(value.sessionID||'') && typeof value.directory==='string' && value.directory.startsWith('/') && value.directory!=='/' && !value.directory.endsWith('/') && /^[a-zA-Z0-9._-]{1,128}$/.test(value.model?.providerID||'') && /^[a-zA-Z0-9._:/-]{1,200}$/.test(value.model?.modelID||''); }
  function clearConsent() { consentKey=''; if($('unattendedConsent')) $('unattendedConsent').checked=false; }
  function syncContext() {
    current = contextSnapshot(); const key = contextFingerprint(current);
    if (contextKey !== key) { contextKey=key; clearConsent(); }
    text($('unattendedContextSession'),current.sessionID||t('notSelected'));
    text($('unattendedContextDirectory'),current.directory||t('notSelected'));
    text($('unattendedContextModel'),modelText(current));
  }
  function captureDraft() {
    const taskType=$('unattendedTaskType').value, minutes=Number($('unattendedTimeLimit').value), instructions=$('unattendedInstructions').value.trim(), outputName=$('unattendedOutputName').value;
    const selection=describeFiles($('unattendedFiles').files,taskType);
    return {taskType,minutes,instructions,outputName,selection};
  }
  function scopeKey(ctx,draft) { return JSON.stringify([contextFingerprint(ctx),draft.taskType,draft.minutes,draft.instructions,draft.outputName,draft.selection.files.map(f=>[f.name,f.size,f.lastModified])]); }
  function draftError(draft) {
    if (!TYPES.has(draft.taskType) || !MINUTES.has(draft.minutes)) return 'needRole';
    if (!draft.instructions.length || draft.instructions.length>4000 || utf8Length(draft.instructions)>12*1024 || /[\x00-\x08\x0b\x0c\x0e-\x1f\x7f-\x9f\ufffd]/u.test(draft.instructions)) return 'needInstructions';
    if (draft.selection.error) return draft.selection.error;
    if (!safeName(draft.outputName,true)||draft.selection.files.some(file=>file.name.toLowerCase()===draft.outputName.toLowerCase())) return 'unsafeOutput';
    return '';
  }
  function baseBlock() {
    if (!localHost()) return 'remote';
    if (pendingStart) return pendingStart.cancelled?'cancelling':pendingStart.stage==='reading'?'reading':'sending';
    if (revoking) return 'cancelling';
    if (connection!=='ready') return connection==='checking'?'checking':'unavailable';
    if (state.active) return 'activeBlock';
    if (!validContext(current)) return 'needContext';
    return '';
  }
  function errorMessage(label, detail = '') {
    const node=$('unattendedDocumentError');
    node.hidden=!label; text(node,label?`${t(label)}${detail ? ` ${safeText(detail)}` : ''}`:'');
  }
  function renderFileSelection(draft) {
    const list=$('unattendedFileList'), files=draft.selection.files;
    const summary=files.length?t('selection',{count:files.length,size:(Math.max(0,draft.selection.total)/1024).toFixed(1)}):t('noFiles');
    // View metadata and names only, never selected file contents.
    const message=draft.selection.error && draft.selection.error!=='needFile'? `${summary} — ${t(draft.selection.error)}`:summary;
    text($('unattendedFileSummary'),message);
    const signature=JSON.stringify(files.map(file=>[file.name,file.size]));
    if(list.dataset.signature!==signature){
      list.dataset.signature=signature;list.replaceChildren();
      for (const file of files.slice(0,MAX_FILES+1)) {const item=doc.createElement('li');item.dir='auto';item.textContent=file.name;list.append(item);}
    }
    list.hidden=!files.length;list.setAttribute('aria-label',t('fileNames'));
  }
  function renderForm() {
    const draft=captureDraft(), block=baseBlock(), invalid=draftError(draft), canGrant=!block&&!invalid;
    const consent=$('unattendedConsent'), key=scopeKey(current,draft);
    if(consent.checked && consentKey!==key) clearConsent();
    $('unattendedTaskFields').disabled=Boolean(block); consent.disabled=!canGrant;
    $('unattendedStart').disabled=!(canGrant && consent.checked && consentKey===key);
    $('unattendedInstructions').setAttribute('aria-invalid',String(invalid==='needInstructions'&&draft.instructions.length>0));
    $('unattendedFiles').setAttribute('aria-invalid',String(['unsafeInput','tooMany','tooLarge','duplicate'].includes(draft.selection.error)));
    $('unattendedOutputName').setAttribute('aria-invalid',String(invalid==='unsafeOutput'));
    text($('unattendedStartHelp'),t(block||invalid||(!consent.checked?'needConsent':'canStart')));
    text($('unattendedScopePreview'),t('scopePreview',{type:t(draft.taskType),count:draft.selection.files.length,time:t(`minutes${draft.minutes}`),name:draft.outputName||t('notSelected'),model:modelText(current)}));
    renderFileSelection(draft);
  }
  function detailPair(parent,key,value) {
    const wrapper=doc.createElement('div'), label=doc.createElement('dt'), content=doc.createElement('dd');
    label.textContent=t(key);content.textContent=value||t('unknown');content.dir='auto';wrapper.append(label,content);parent.append(wrapper);
  }
  function renderActive() {
    const active=state.active, panel=$('unattendedActiveTask'), preview=$('unattendedActiveSummary');
    panel.hidden=!active&&!pendingStart;
    const signature=JSON.stringify([active,pendingStart?.stage,pendingStart?.cancelled,doc.documentElement.lang]);
    if(lastActiveSignature===signature)return;lastActiveSignature=signature;preview.replaceChildren();
    if(active) {
      detailPair(preview,'status',t(active.status));detailPair(preview,'result',active.outputName);
      detailPair(preview,'conversation',active.sessionID);detailPair(preview,'project',active.directory);
      detailPair(preview,'model',`${active.providerID} / ${active.modelID}`);detailPair(preview,'deadline',timeText(active.expiresAt));
      detailPair(preview,'taskType',t(active.taskType));detailPair(preview,'fileCount',String(active.fileCount));
      detailPair(preview,'authorizedFiles',active.files.length?active.files.join(' · '):t('noFiles'));
    } else if(pendingStart) {
      detailPair(preview,'status',t(pendingStart.cancelled?'cancelling':pendingStart.stage==='reading'?'reading':'sending'));
      detailPair(preview,'result',pendingStart.draft.outputName);detailPair(preview,'conversation',pendingStart.context.sessionID);
      detailPair(preview,'model',modelText(pendingStart.context));
      detailPair(preview,'authorizedFiles',pendingStart.draft.selection.files.length?pendingStart.draft.selection.files.map(file=>file.name).join(' · '):t('noFiles'));
    }
  }
  function renderHistory() {
    const container=$('unattendedResults'), list=state.recent;
    const signature=JSON.stringify([list,doc.documentElement.lang,[...downloads]]);
    $('unattendedHistoryEmpty').hidden=list.length>0;
    if(lastHistorySignature===signature)return;lastHistorySignature=signature;container.replaceChildren();
    for(const entry of list) {
      const card=doc.createElement('article');card.className='unattended-result';card.dataset.state=entry.status;
      const head=doc.createElement('div');head.className='unattended-result-head';
      const name=doc.createElement('strong');name.dir='auto';name.textContent=entry.outputName;
      const status=doc.createElement('span');status.textContent=t(entry.status);head.append(name,status);card.append(head);
      const meta=doc.createElement('p');meta.className='unattended-result-meta';meta.dir='auto';meta.textContent=t('resultMeta',{type:t(entry.taskType),model:`${entry.providerID} / ${entry.modelID}`,time:timeText(entry.completedAt||entry.createdAt)});card.append(meta);
      if(entry.message){const note=doc.createElement('p');note.className='unattended-note';note.textContent=safeText(entry.message);card.append(note);}
      if(entry.status==='completed'){
        const actions=doc.createElement('div');actions.className='unattended-actions';
        const button=doc.createElement('button');button.type='button';button.className='secondary-button';button.textContent=t('download');button.disabled=downloads.has(entry.id)||!localHost();
        button.dataset.unattendedDownload=entry.id;button.setAttribute('aria-label',`${t('download')}: ${entry.outputName}`);button.addEventListener('click',()=>void downloadResult(entry.id));actions.append(button);card.append(actions);
      }
      container.append(card);
    }
  }
  function render() {
    if (!initialized) return;
    syncContext();
    const local=localHost(), active=Boolean(state.active), operating=active||Boolean(pendingStart);
    const headline=!local?t('remote'):revoking?t('cancelling'):pendingStart?t(pendingStart.cancelled?'cancelling':pendingStart.stage==='reading'?'reading':'sending'):active?(connection==='unavailable'?`${t('lastKnownActive')} · ${t('unavailable')}`:`${t('activeTask')} · ${t(state.active.status)}`):connection==='ready'?t('noActive'):t(connection==='checking'?'checking':'unavailable');
    text($('unattendedStripStatus'),headline);text($('unattendedPolicyStatus'),headline);
    text($('unattendedRailStatus'),!local?t('remote'):operating?headline:t('noToolGrants'));
    $('unattendedDocumentStrip').hidden=!(local&&operating);
    for(const button of doc.querySelectorAll('[data-unattended-revoke]')) {button.hidden=!(local&&operating);button.disabled=revoking||Boolean(pendingStart?.cancelled);}
    const conn=$('unattendedConnectionStatus');conn.dataset.state=!local||connection==='unavailable'?'warning':operating?'active':'ready';
    text(conn,!local?t('remote'):operating?headline:connection==='ready'?t('ready'):t(connection==='checking'?'checking':'unavailable'));
    $('unattendedRefresh').disabled=!local||statusInFlight||Boolean(pendingStart)||revoking;
    renderActive();renderForm();renderHistory();
  }
  function localize() {
    for(const node of doc.querySelectorAll('[data-ud-label]')) text(node,t(node.dataset.udLabel));
    for(const node of doc.querySelectorAll('[data-ud-placeholder]')) node.placeholder=t(node.dataset.udPlaceholder);
    render();
  }
  function summary(value) {
    if(!value||typeof value.id!=='string'||!/^doc_[a-f0-9]{32}$/.test(value.id)||!TYPES.has(value.taskType)||!safeName(value.outputName,true)||typeof value.sessionID!=='string'||typeof value.directory!=='string'||typeof value.providerID!=='string'||typeof value.modelID!=='string'||!Array.isArray(value.files)||value.files.length>MAX_FILES||value.fileCount!==value.files.length||value.files.some(name=>!safeName(name))) throw Error('Invalid task summary');
    return {id:value.id,status:value.status,sessionID:value.sessionID,directory:value.directory,providerID:value.providerID,modelID:value.modelID,taskType:value.taskType,outputName:value.outputName,fileCount:value.files.length,files:[...value.files],createdAt:Number(value.createdAt)||0,expiresAt:Number(value.expiresAt)||0,completedAt:Number(value.completedAt)||0,message:safeText(value.message)};
  }
  function setStatus(result) {
    if(!result||!Array.isArray(result.recent)||!(result.active===null||typeof result.active==='object')||result.recent.length>100)throw Error('Invalid host task status');
    const active=result.active===null?null:summary(result.active), recent=result.recent.map(summary);
    if((active&&!ACTIVE.has(active.status))||recent.some(entry=>!TERMINAL.has(entry.status)))throw Error('Invalid host task status');
    state={active,recent};connection='ready';lastCheck=Date.now();
  }
  async function checkStatus(force=false) {
    if(!initialized||!localHost()||statusInFlight||pendingStart||revoking)return;
    const now=Date.now(), interval=state.active||$('unattendedDocumentDialog').open?3000:12000;
    if(!force&&now-lastCheck<interval)return;
    const version=revision; statusInFlight=true; lastCheck=now; render();
    try {const result=await hostRequest({action:'status'});if(version===revision)setStatus(result);}
    catch {if(version===revision)connection='unavailable';}
    finally {statusInFlight=false;render();}
  }
  // Read only after a validated, checked consent and an explicit submit action.
  async function readCopies(task) {
    const copies=[]; let bytes=0;
    for(const file of task.draft.selection.files){
      if(task.cancelled)return null;
      const buffer=await file.arrayBuffer();
      if(task.cancelled)return null;
      if(buffer.byteLength<1||buffer.byteLength>MAX_BYTES||buffer.byteLength!==file.size)throw Error(t('invalidText'));
      bytes+=buffer.byteLength;if(bytes>MAX_BYTES)throw Error(t('tooLarge'));
      let contents;try{contents=new root.TextDecoder('utf-8',{fatal:true}).decode(buffer);}catch{throw Error(t('invalidText'));}
      if(!contents.length||/[\x00-\x08\x0b\x0c\x0e-\x1f\x7f-\x9f\ufffd]/u.test(contents))throw Error(t('invalidText'));
      copies.push({name:file.name,text:contents});
    }
    return copies;
  }
  async function startTask(event) {
    event.preventDefault();syncContext();
    const draft=captureDraft(), key=scopeKey(current,draft), block=baseBlock(), invalid=draftError(draft);
    if(block||invalid||!$('unattendedConsent').checked||consentKey!==key){errorMessage(block||invalid||'needConsent');render();return;}
    const task={context:current,draft,key,stage:'reading',cancelled:false};
    pendingStart=task;revision++;render();errorMessage('');
    let sent=false, queuedRevokeID=null, cancelledBefore=false;
    try {
      const files=await readCopies(task);
      if(!files||task.cancelled){cancelledBefore=true;return;}
      // Recheck the exact user-authorized snapshot just before any bytes leave this page.
      if(!localHost()||!$('unattendedConsent').checked||consentKey!==key||scopeKey(contextSnapshot(),captureDraft())!==key){errorMessage('changedScope');return;}
      task.stage='sending';render(); sent=true;
      const result=await hostRequest({action:'start',consent:true,sessionID:task.context.sessionID,directory:task.context.directory,model:task.context.model,taskType:draft.taskType,instructions:draft.instructions,files,outputName:draft.outputName,minutes:draft.minutes});
      setStatus(result);clearConsent();$('unattendedFiles').value='';$('unattendedInstructions').value='';
      if(task.cancelled&&state.active&&state.active.sessionID===task.context.sessionID)queuedRevokeID=state.active.id;
    } catch(error) {
      if(sent){connection='unavailable';errorMessage('startFailed',safeText(error?.message));}
      else if(!task.cancelled)errorMessage('invalidText',safeText(error?.message));
    } finally {
      pendingStart=null;clearConsent();render();
      if(cancelledBefore)errorMessage('cancelledBefore');
      if(queuedRevokeID)void revokeActive(queuedRevokeID);
      else if(connection==='unavailable')void checkStatus(true);
    }
  }
  async function revokeActive(id=state.active?.id) {
    if(!localHost()||revoking)return;
    if(pendingStart&&!state.active){pendingStart.cancelled=true;render();return;}
    if(!id||state.active?.id!==id)return;
    revoking=true;revision++;clearConsent();render();errorMessage('');
    try {setStatus(await hostRequest({action:'revoke',id}));}
    catch(error){connection='unavailable';errorMessage('revokeFailed',safeText(error?.message));}
    finally {revoking=false;render();if(connection==='unavailable')void checkStatus(true);}
  }
  async function downloadResult(id) {
    if(!localHost()||downloads.has(id)||!state.recent.some(entry=>entry.id===id&&entry.status==='completed'))return;
    downloads.add(id);renderHistory();errorMessage('');
    try {
      const result=await hostRequest({action:'download',id});
      if(!result||!safeName(result.name,true)||typeof result.text!=='string')throw Error('Invalid local result');
      const blob=new root.Blob([result.text],{type:'text/plain;charset=utf-8'}),url=root.URL.createObjectURL(blob),link=doc.createElement('a');
      link.href=url;link.download=result.name;doc.body.append(link);link.click();link.remove();root.setTimeout(()=>root.URL.revokeObjectURL(url),2000);
    }catch(error){errorMessage('downloadFailed',safeText(error?.message));}
    finally{downloads.delete(id);renderHistory();const button=[...$('unattendedResults').querySelectorAll('[data-unattended-download]')].find(node=>node.dataset.unattendedDownload===id);if($('unattendedDocumentDialog').open)button?.focus({preventScroll:true});}
  }
  function open(trigger) {
    if(!initialized)return;
    focusReturn=trigger||doc.activeElement;
    const quick=$('workspaceQuickPanel');if(quick?.matches(':popover-open')){quick.hidePopover();focusReturn=$('workspaceQuickButton');}
    const dialog=$('unattendedDocumentDialog');clearConsent();errorMessage('');render();
    if(!dialog.open){dialog.showModal();$('unattendedDocumentClose').focus({preventScroll:true});}
    void checkStatus(true);
  }
  function refresh() { if(initialized){render();void checkStatus(false);} }
  function init(options={}) {
    if(initialized||typeof options.request!=='function'||typeof options.getContext!=='function'||!$('unattendedDocumentDialog'))return;
    hostRequest=options.request;getContext=options.getContext;initialized=true;
    for(const trigger of doc.querySelectorAll('[data-unattended-open]'))trigger.addEventListener('click',()=>open(trigger));
    for(const trigger of doc.querySelectorAll('[data-unattended-revoke]'))trigger.addEventListener('click',()=>void revokeActive());
    const dialog=$('unattendedDocumentDialog');
    $('unattendedDocumentClose').addEventListener('click',()=>dialog.close());
    dialog.addEventListener('close',()=>{if(!pendingStart)clearConsent();const target=focusReturn?.isConnected&&focusReturn.getClientRects().length?focusReturn:$('workspaceQuickButton');target?.focus({preventScroll:true});});
    $('unattendedRefresh').addEventListener('click',()=>void checkStatus(true));
    $('unattendedDocumentForm').addEventListener('submit',event=>void startTask(event));
    for(const id of ['unattendedTaskType','unattendedTimeLimit','unattendedInstructions','unattendedFiles','unattendedOutputName']) {
      const input=$(id), changed=()=>{clearConsent();errorMessage('');render();};input.addEventListener('input',changed);input.addEventListener('change',changed);
    }
    $('unattendedConsent').addEventListener('change',()=>{
      syncContext();const draft=captureDraft();
      if($('unattendedConsent').checked&&!baseBlock()&&!draftError(draft))consentKey=scopeKey(current,draft);else clearConsent();render();
    });
    root.addEventListener('seneschal:languagechange',()=>{clearConsent();localize();});
    root.addEventListener('focus',()=>void checkStatus(true));
    doc.addEventListener('visibilitychange',()=>{if(!doc.hidden)void checkStatus(true);});
    root.setInterval(()=>{if(!doc.hidden||state.active||pendingStart)refresh();},3500);
    localize();void checkStatus(true);
  }
  root.SeneschalUnattendedDocuments={init,refresh,open};
})(typeof window !== 'undefined'?window:null);
