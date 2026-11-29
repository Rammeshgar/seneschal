/* Local-first memory controls. This module never calls an AI provider or changes permissions. */
(function (root) {
  'use strict';
  const doc = root.document;
  const words = {
    'Memory':'حافظه','Personalization & Memory':'شخصی‌سازی و حافظه','Personal context, on your terms':'زمینهٔ شخصی، تحت کنترل شما','Close':'بستن',
    'Overview':'نمای کلی','Memories':'خاطرات','Suggestions':'پیشنهادها','Privacy & sharing':'حریم خصوصی و اشتراک‌گذاری','Refresh':'تازه‌سازی',
    'Off':'خاموش','Manual':'دستی','Assisted':'با تأیید شما','Automatic':'خودکار','No memory':'بدون حافظه','Unavailable':'در دسترس نیست','Loading…':'در حال بارگذاری…','Learning only':'فقط یادگیری',
    'Personal':'شخصی','Professional':'حرفه‌ای','Communication':'ارتباطات','Preferences':'ترجیحات','Project':'پروژه','Experience':'تجربه',
    'Global':'سراسری','Current project':'پروژهٔ کنونی','All projects':'همهٔ پروژه‌ها','All categories':'همهٔ دسته‌ها','Local only':'فقط محلی','Selected providers':'ارائه‌دهندگان انتخاب‌شده',
    'Pinned':'سنجاق‌شده','Paused':'متوقف','Active':'فعال','Search memories':'جستجوی خاطرات','Search suggestions':'جستجوی پیشنهادها','Add memory':'افزودن خاطره','Edit':'ویرایش','Delete':'حذف','Approve':'تأیید','Dismiss':'رد پیشنهاد','Review & edit':'بررسی و ویرایش',
    'Save memory':'ذخیرهٔ خاطره','Save changes':'ذخیرهٔ تغییرات','Cancel':'لغو','Memory text':'متن خاطره','Category':'دسته','Scope':'دامنه','Sharing':'اشتراک‌گذاری','Pin this memory':'این خاطره را سنجاق کن','Use this memory':'استفاده از این خاطره',
    'Privacy first':'اول حریم خصوصی','Memory is stored on this PC. Only relevant, permitted memories may be supplied to the selected model.':'حافظه روی این رایانه ذخیره می‌شود. فقط خاطرات مرتبط و مجاز ممکن است به مدل انتخاب‌شده داده شوند.',
    'Your decisions still control tool access. Memory never grants approvals.':'تصمیم‌های شما همچنان دسترسی ابزارها را کنترل می‌کند. حافظه هرگز مجوز نمی‌دهد.',
    'Choose a memory mode':'یک حالت حافظه را انتخاب کنید','Start with assisted memory':'شروع با حافظهٔ تأییدی','Enable manual memory':'فعال‌سازی حافظهٔ دستی',
    'Personal Memory':'حافظهٔ شخصی','Personalize how Seneschal understands you':'درک سنشال از شما را شخصی‌سازی کنید','Control what Seneschal remembers and how it is used.':'مواردی را که سنشال به خاطر می‌سپارد و نحوهٔ استفاده از آن‌ها را کنترل کنید.',
    'Memory mode':'حالت حافظه','Save mode':'ذخیرهٔ حالت','Managed on PC':'مدیریت روی رایانه','Change this mode at any time. Your saved memories and sharing preferences are kept.':'این حالت را هر زمان تغییر دهید. خاطرات ذخیره‌شده و تنظیمات اشتراک‌گذاری شما حفظ می‌شوند.',
    'Assisted is recommended for most users because you review suggestions before they become memories.':'حالت تأییدی برای بیشتر کاربران پیشنهاد می‌شود، زیرا پیش از ذخیرهٔ پیشنهادها می‌توانید آن‌ها را بررسی کنید.',
    'Select a different mode, then save to apply it.':'حالت دیگری را انتخاب کنید، سپس برای اعمال آن ذخیره کنید.',
    'Nothing is remembered by default. Turn on memory when you are ready.':'به‌طور پیش‌فرض هیچ چیزی به خاطر سپرده نمی‌شود. هنگامی که آماده‌اید حافظه را فعال کنید.',
    'Save only what you explicitly add.':'فقط مواردی را ذخیره کن که صریحاً اضافه می‌کنید.','Review suggested preferences before saving.':'ترجیحات پیشنهادی را پیش از ذخیره بررسی کنید.','Save clearly stated, low-risk preferences automatically.':'ترجیحات واضح و کم‌خطر را خودکار ذخیره کن.','Do not use or learn memories.':'از خاطرات استفاده نکن و چیز تازه‌ای یاد نگیر.',
    'Saved memories':'خاطرات ذخیره‌شده','Awaiting review':'در انتظار بررسی','Your active model provider':'ارائه‌دهندهٔ مدل فعال شما','Current conversation':'گفتگوی کنونی','Use no memory for this conversation':'برای این گفتگو از حافظه استفاده نکن',
    'No-memory mode also permanently excludes this conversation from later learning, even if you resume using memories here.':'حالت بدون حافظه این گفتگو را برای همیشه از یادگیری بعدی کنار می‌گذارد، حتی اگر دوباره استفاده از خاطرات را فعال کنید.',
    'Create or select a conversation to set its memory mode.':'برای انتخاب حالت حافظه، یک گفتگو ایجاد یا انتخاب کنید.','Memory supplied to the latest request':'حافظهٔ ارائه‌شده به آخرین درخواست','No confirmed memory use is available for this conversation yet.':'هنوز استفادهٔ تأییدشده‌ای از حافظه در این گفتگو وجود ندارد.',
    'Use memory when answering':'از حافظه در پاسخ‌ها استفاده کن','Learn from my explicit preferences':'از ترجیحات صریح من یاد بگیر','Modes and learning':'حالت‌ها و یادگیری','Provider sharing':'اشتراک‌گذاری با ارائه‌دهندگان',
    'Sharing is off by default. Select providers you trust. Individual memories must also permit selected-provider sharing.':'اشتراک‌گذاری به‌طور پیش‌فرض خاموش است. ارائه‌دهندگان مورد اعتماد را انتخاب کنید. هر خاطره نیز باید اجازهٔ اشتراک‌گذاری با آن‌ها را داشته باشد.',
    'Cloud models may receive permitted memory context in their request. They have their own data policies.':'مدل‌های ابری ممکن است زمینهٔ مجاز حافظه را در درخواست دریافت کنند. آن‌ها سیاست‌های دادهٔ خود را دارند.',
    'Allow memory in paired phone conversations':'اجازهٔ استفاده از حافظه در گفتگوهای تلفن جفت‌شده','Management of personal records remains on your PC.':'مدیریت خاطرات شخصی همچنان روی رایانهٔ شما باقی می‌ماند.',
    'No connected providers are currently listed.':'در حال حاضر هیچ ارائه‌دهندهٔ متصلی فهرست نشده است.','Remembered project':'پروژهٔ ذخیره‌شده','Choose a project before adding a project memory.':'پیش از افزودن خاطرهٔ پروژه، پروژه‌ای انتخاب کنید.',
    'No matching memories.':'خاطرهٔ منطبقی یافت نشد.','No memories yet. Add a preference you want Seneschal to remember.':'هنوز خاطره‌ای وجود ندارد. ترجیحی را که می‌خواهید سنشال به خاطر بسپارد اضافه کنید.',
    'No suggestions to review yet. These appear only when learning is enabled.':'هنوز پیشنهادی برای بررسی وجود ندارد. پیشنهادها فقط هنگام فعال بودن یادگیری ظاهر می‌شوند.',
    'Source':'منبع','Manually saved':'ذخیرهٔ دستی','Explicit preference':'ترجیح صریح','Imported':'واردشده','Updated':'به‌روزرسانی','Saved settings.':'تنظیمات ذخیره شد.','Memory saved.':'خاطره ذخیره شد.','Memory deleted.':'خاطره حذف شد.','Suggestion approved.':'پیشنهاد تأیید شد.','Suggestion dismissed.':'پیشنهاد رد شد.','Conversation memory choice saved.':'انتخاب حافظهٔ گفتگو ذخیره شد.',
    'Memory data & portability':'داده‌های حافظه و انتقال‌پذیری','Export memories':'صدور خاطرات','Import memories':'ورود خاطرات','Clear all memories':'پاک کردن همهٔ خاطرات',
    'Your exported file is readable JSON. Keep it private. Export does not erase anything.':'فایل خروجی JSON قابل خواندن است. آن را خصوصی نگه دارید. صدور چیزی را پاک نمی‌کند.',
    'Import requires a preview and your confirmation.':'ورود به نمایش پیش‌نمایش و تأیید شما نیاز دارد.','Review import':'بررسی ورود','Confirm import':'تأیید ورود','Import preview':'پیش‌نمایش ورود','Import complete.':'ورود انجام شد.','Export downloaded.':'فایل خروجی دانلود شد.',
    'Delete this memory? It will no longer be retrieved.':'این خاطره حذف شود؟ دیگر بازیابی نخواهد شد.','Dismiss this suggestion?':'این پیشنهاد رد شود؟','Permanently clear saved memories and suggestions? This cannot be undone here. Existing conversation history is not deleted.':'همهٔ خاطرات و پیشنهادها برای همیشه پاک شوند؟ این کار در اینجا قابل بازگشت نیست. تاریخچهٔ گفتگوها حذف نمی‌شود.',
    'All memories and suggestions cleared.':'همهٔ خاطرات و پیشنهادها پاک شدند.','Deleting a memory does not delete original chat history or past provider requests.':'حذف خاطره، تاریخچهٔ گفتگو یا درخواست‌های قبلی ارائه‌دهنده را حذف نمی‌کند.',
    'Memory is managed on the PC.':'حافظه روی رایانه مدیریت می‌شود.','Paired phone memory is available only when the PC owner has explicitly enabled it.':'حافظه در تلفن جفت‌شده فقط زمانی در دسترس است که مالک رایانه صریحاً آن را فعال کرده باشد.',
    'No verified connection to the memory service. Your chat still works.':'ارتباط تأییدشده‌ای با سرویس حافظه وجود ندارد. گفتگوی شما همچنان کار می‌کند.',
    'Memory could not be loaded. Retry on the PC.':'حافظه بارگذاری نشد. روی رایانه دوباره تلاش کنید.','Memory request timed out. Refresh before retrying.':'زمان درخواست حافظه تمام شد. پیش از تلاش دوباره تازه‌سازی کنید.',
    'Connected':'متصل','Not selected':'انتخاب نشده','Memory on':'حافظه روشن','Memory off':'حافظه خاموش','Review memory':'بررسی حافظه','Memory use is paused':'استفاده از حافظه متوقف است',
    'Previous conversation search is a separate capability and is not enabled here.':'جستجوی گفتگوهای قبلی قابلیت جداگانه‌ای است و در اینجا فعال نیست.',
    '1. Choose how Seneschal learns':'۱. نحوهٔ یادگیری سنشال را انتخاب کنید','2. Decide what can be shared':'۲. موارد قابل اشتراک را تعیین کنید','3. Manage the facts you keep':'۳. اطلاعاتی را که نگه می‌دارید مدیریت کنید',
    'Choose a mode below.':'یکی از حالت‌های زیر را انتخاب کنید.','Open privacy settings':'باز کردن تنظیمات حریم خصوصی','Review saved memory':'بررسی حافظهٔ ذخیره‌شده',
    'The local-only option may be used only with a verified local model.':'گزینهٔ فقط محلی تنها با مدل محلی تأییدشده قابل استفاده است.',
    'No authority or instructions are changed by this feature.':'این قابلیت هیچ اختیار یا دستورالعملی را تغییر نمی‌دهد.',
    'All memories':'همهٔ خاطرات','Choose file':'انتخاب فایل','Unsupported or invalid memory document.':'سند حافظه نامعتبر یا پشتیبانی‌نشده است.','The import preview will show up to 10 records.':'پیش‌نمایش ورود حداکثر ۱۰ مورد را نمایش می‌دهد.',
    'Use a short, single-line memory (up to 500 characters).':'یک خاطرهٔ کوتاه و تک‌خطی (حداکثر ۵۰۰ نویسه) وارد کنید.','Selected provider sharing is reset to local-only for imported memories.':'اشتراک‌گذاری خاطرات واردشده برای ارائه‌دهندگان، به حالت فقط محلی بازنشانی می‌شود.',
    'This internal conversation never receives or learns memory.':'این گفتگوی داخلی هرگز حافظه دریافت نمی‌کند یا از آن یاد نمی‌گیرد.',
    'Source conversation':'گفتگوی منبع','Source message':'پیام منبع','Model provider used':'ارائه‌دهندهٔ مدل استفاده‌شده',
    'Discard unsaved memory edits?':'تغییرات ذخیره‌نشدهٔ حافظه کنار گذاشته شوند؟','Discard unsaved memory settings?':'تنظیمات ذخیره‌نشدهٔ حافظه کنار گذاشته شوند؟',
    'Import global records only':'فقط خاطرات سراسری را وارد کن','Previous':'قبلی','Next':'بعدی','Page':'صفحه','Learning is currently paused by the host to protect forgotten memories.':'یادگیری در حال حاضر برای حفاظت از خاطرات فراموش‌شده، توسط میزبان متوقف شده است.',
    'This feature does not delete your conversations.':'این قابلیت گفتگوهای شما را حذف نمی‌کند.','Review pending suggestions':'بررسی پیشنهادهای در انتظار','Continue without memory':'ادامه بدون حافظه','Unknown':'نامشخص','Record count':'تعداد موارد','When enabled, only confirmed memories are supplied.':'در صورت فعال بودن، فقط خاطرات تأییدشده ارائه می‌شوند.',
    'Memory used in a request may become part of OpenCode conversation history. Changing models in an existing conversation can share earlier conversation text. Start a new conversation to switch to a cloud model after using local-only memory.':'حافظهٔ استفاده‌شده در یک درخواست ممکن است بخشی از تاریخچهٔ گفتگو در OpenCode شود. تغییر مدل در گفتگوی موجود ممکن است متن قبلی را به اشتراک بگذارد. برای تغییر به مدل ابری پس از استفاده از حافظهٔ فقط محلی، گفتگوی تازه‌ای آغاز کنید.',
    'Memory does not erase earlier prompts or responses when turned off.':'خاموش کردن حافظه درخواست‌ها یا پاسخ‌های قبلی را پاک نمی‌کند.',
    'Creator, direct Classic or VS Code clients, slash commands, and autonomous Board sessions do not receive or learn memory.':'سازنده، کلاینت‌های مستقیم Classic یا VS Code، فرمان‌های اسلش و جلسات خودکار برد، حافظه دریافت نمی‌کنند یا از آن یاد نمی‌گیرند.',
    'Review a selected earlier conversation':'بررسی یک گفتگوی پیشین انتخاب‌شده','Enable local history review':'فعال‌سازی بررسی محلی تاریخچه',
    'Read bounded user-authored text from this conversation and propose memories for review. No AI provider is called.':'بخشی محدود از متن نوشته‌شده توسط کاربر را در این گفتگو بخوان و خاطراتی برای بررسی پیشنهاد بده. هیچ ارائه‌دهندهٔ مدل هوش مصنوعی فراخوانده نمی‌شود.',
    'Review selected conversation':'بررسی گفتگوی انتخاب‌شده','Review this conversation locally for possible memory suggestions? Nothing will be shared with an AI provider.':'این گفتگو به‌صورت محلی برای پیشنهاد خاطرات احتمالی بررسی شود؟ هیچ داده‌ای با ارائه‌دهندهٔ مدل هوش مصنوعی به اشتراک گذاشته نمی‌شود.',
    'History review is complete. Check Suggestions.':'بررسی تاریخچه انجام شد. پیشنهادها را بررسی کنید.','Conflicting preference':'ترجیح متعارض','Choose how to handle existing memories:':'نحوهٔ برخورد با خاطرات موجود را انتخاب کنید:','Replace existing memory':'جایگزینی خاطرهٔ موجود','Keep both':'نگه داشتن هر دو','Select one existing memory to replace or keep both.':'یک خاطرهٔ موجود را برای جایگزینی انتخاب کنید یا هر دو را نگه دارید.',
    'No memory will be used here.':'در اینجا از حافظه استفاده نمی‌شود.','Conversation memory resumes, but learning from this conversation remains excluded.':'استفاده از حافظه در گفتگو از سر گرفته می‌شود، اما یادگیری از این گفتگو همچنان کنار گذاشته شده است.'
  };
  const fa = () => doc.documentElement.lang.toLowerCase().startsWith('fa');
  const t = value => fa() ? (words[value] || value) : value;
  const el = (tag, text, className) => {
    const node = doc.createElement(tag);
    if (text !== undefined) node.textContent = text;
    if (className) node.className = className;
    return node;
  };
  const tx = (tag, value, cls) => el(tag, t(value), cls);
  const by = id => doc.getElementById(id);
  const remote = () => Boolean(doc.querySelector('.remote-host-bar, body.remote-client'));
  const modeNames = {off:'Off',manual:'Manual',assisted:'Assisted',automatic:'Automatic'};
  const modeDescription = {off:'Do not use or learn memories.',manual:'Save only what you explicitly add.',assisted:'Review suggested preferences before saving.',automatic:'Save clearly stated, low-risk preferences automatically.'};
  const categories = {personal:'Personal',professional:'Professional',communication:'Communication',preferences:'Preferences',project:'Project',experience:'Experience'};
  const blank = () => ({version:1,revision:undefined,settings:{mode:'off',use:false,learn:false,allowedProviders:[],allowPhone:false},records:[],suggestions:[],noMemorySessions:[]});
  let memory = blank(), context = {}, used = null, sessionMode = null, confirmedProject = null, loaded = false, busy = false, loadError = '', requestSerial = 0, sessionSerial = 0;
  let panel = 'overview', listQuery = '', suggestionQuery = '', scopeFilter = 'all', categoryFilter = 'all', editor = null, importDocument = null, importPage=0, importGlobalOnly=false, focusReturn = null, timer = 0, settingsDirty=false, overviewModeDraft=null;
  let dialog, main, nav, status, chip, settingsCard, menuButton, homeMemory, priorContextKey = '', idleRefresh=0;
  function button(label, action, className = 'memory-button') {
    const b = tx('button', label, className); b.type = 'button'; b.addEventListener('click', action); return b;
  }
  function label(text, control, help) {
    const wrap = el('label', undefined, 'memory-label'); wrap.append(tx('span', text)); wrap.append(control);
    control.setAttribute('aria-label',t(text));
    if (help) wrap.append(tx('small', help)); return wrap;
  }
  function checkbox(text, checked, help) {
    const wrap = el('label', undefined, 'memory-check'); const input = el('input'); input.type='checkbox'; input.checked=Boolean(checked);
    const copy = el('span'); copy.append(tx('strong',text)); if(help)copy.append(tx('small',help)); wrap.append(input,copy); return {wrap,input};
  }
  function select(options, selected) {
    const node = el('select'); for(const [value,name] of options){const opt=tx('option',name);opt.value=value;node.append(opt);} node.value=selected;return node;
  }
  function normalize(data) {
    if (!data || data.version !== 1 || !data.settings || !Array.isArray(data.records) || !Array.isArray(data.suggestions)) throw new Error(t('Memory could not be loaded. Retry on the PC.'));
    return {...blank(),...data,settings:{...blank().settings,...data.settings},noMemorySessions:Array.isArray(data.noMemorySessions)?data.noMemorySessions:[]};
  }
  function setStatus(message, error=false) {
    if (!status) return;
    status.textContent = message; status.classList.toggle('memory-error',error);
  }
  async function request(path, body) {
    const controller = new AbortController(), timeout = root.setTimeout(()=>controller.abort(),12000);
    try {
      const response=await fetch(path,{method:body?'POST':'GET',credentials:'same-origin',cache:'no-store',...(body?{headers:{'Content-Type':'application/json'},body:JSON.stringify(body)}:{}),signal:controller.signal});
      const data=await response.json().catch(()=>null);
      if(!response.ok||!data)throw new Error(data?.error||t('Memory could not be loaded. Retry on the PC.'));
      return data;
    } catch(error) {
      if(error.name==='AbortError')throw new Error(t('Memory request timed out. Refresh before retrying.'));
      throw error;
    } finally {root.clearTimeout(timeout);}
  }
  function clearRenderError(){loadError='';}
  async function refresh(open=false) {
    if(remote()) {await refreshSession(); if(open) render(); return;}
    const serial=++requestSerial;
    try{
      const data=normalize(await request('/workspace/memory/state'));
      if(serial!==requestSerial)return; const wasLoaded=loaded;memory=data;loaded=true;clearRenderError();refreshChrome();if(dialog?.open&&!settingsDirty&&(!editor||!wasLoaded))render();
    }catch(error){if(serial!==requestSerial)return;loaded=false;loadError=error.message;refreshChrome();if(dialog?.open&&!settingsDirty)render();}
  }
  async function refreshSession() {
    const sid=context.sessionId||'', serial=++sessionSerial;
    if(!sid){sessionMode=null;confirmedProject=null;refreshChrome();return;}
    try{
      const result=await request('/workspace/memory/session?'+new URLSearchParams({sessionId:sid,directory:context.project||''}));
      if(serial!==sessionSerial||sid!==context.sessionId)return;
      sessionMode=Boolean(result.noMemory);confirmedProject=typeof result.projectKey==='string'?result.projectKey:null;
      if(remote()){loaded=result.available!==false;memory={...blank(),settings:{...blank().settings,...result.settings}};}
      if(result.lastUsed && (!used || used.sessionId!==sid)) {
        const last=Array.isArray(result.lastUsed)?{records:result.lastUsed}:result.lastUsed;
        used={sessionId:sid,providerID:last.providerID||'',records:Array.isArray(last.records)?last.records.slice(0,24):[],count:Math.max(0,Number(last.count)||0)};
      }
      refreshChrome();if(dialog?.open&&panel==='overview'&&!editor&&!settingsDirty)render();
    }catch(error){
      if(serial!==sessionSerial)return;
      sessionMode=null;confirmedProject=null;if(remote()){loaded=false;loadError=error.message;}
      refreshChrome();if(dialog?.open&&panel==='overview'&&!editor&&!settingsDirty)render();
    }
  }
  function setBusy(value) {
    busy=value; if(!dialog)return;
    dialog.setAttribute('aria-busy',String(value));
    for(const b of dialog.querySelectorAll('[data-memory-mutation]')) {
      if(value){if(b.dataset.memoryWasDisabled===undefined)b.dataset.memoryWasDisabled=String(b.disabled);b.disabled=true;}
      else if(b.dataset.memoryWasDisabled!==undefined){b.disabled=b.dataset.memoryWasDisabled==='true';delete b.dataset.memoryWasDisabled;}
    }
  }
  async function mutate(body, success, after) {
    if(busy||remote())return false;
    ++requestSerial;
    setBusy(true);setStatus(t('Loading…'));
    try{
      const reply=await request('/workspace/memory/mutate',{...body,sessionId:context.sessionId||undefined,directory:context.project||undefined,...(Number.isSafeInteger(memory.revision)?{revision:memory.revision}:{})});
      if(body.action==='export'){after?.(reply);setStatus(t(success||'Export downloaded.'));return true;}
      memory=normalize(reply);loaded=true;clearRenderError();editor=null;importDocument=null;settingsDirty=false;overviewModeDraft=null;after?.(reply);
      if(['clear','delete','edit','settings','dismiss','import','approve'].includes(body.action))used=null;
      setBusy(false);refreshChrome();render();setStatus(t(success||'Memory saved.'));return true;
    }catch(error){setStatus(error.message,true);return false;}
    finally{setBusy(false);}
  }
  function actionButton(text, action, cls) { const b=button(text,action,cls);b.dataset.memoryMutation='';b.disabled=busy;return b; }
  function currentProject() { return confirmedProject||context.projectKey||null; }
  function currentNoMemory(){return Boolean(context.internal)||(sessionMode===null?memory.noMemorySessions.includes(context.sessionId):sessionMode);}
  function conversationDisclosure(){return context.sessionId&&used&&used.sessionId===context.sessionId&&!currentNoMemory()?used:null;}
  async function toggleSession(checked,control) {
    if(busy||!context.sessionId)return;
    const sid=context.sessionId;++sessionSerial;control.disabled=true;setBusy(true);setStatus(t('Loading…'));
    try {
      const result=await request('/workspace/memory/session',{sessionId:sid,directory:context.project||undefined,noMemory:checked});
      if(context.sessionId!==sid)return;
      sessionMode=typeof result.noMemory==='boolean'?result.noMemory:checked;
      if(!remote()&&Array.isArray(memory.noMemorySessions))memory.noMemorySessions=checked?[...new Set([...memory.noMemorySessions,sid])]:memory.noMemorySessions.filter(id=>id!==sid);
      if(checked)used=null;setBusy(false);refreshChrome();render();setStatus(t(checked?'No memory will be used here.':'Conversation memory resumes, but learning from this conversation remains excluded.'));
      if(!remote())void refresh();
    }catch(error){control.checked=!checked;setStatus(error.message,true);}
    finally{control.disabled=false;setBusy(false);}
  }
  function modeTitle(){
    if(!loaded)return 'Unavailable';
    if(currentNoMemory())return 'No memory';
    return globalModeTitle();
  }
  function globalModeTitle(){
    if(!loaded)return remote()?'Managed on PC':loadError?'Unavailable':'Loading…';
    if(memory.settings.mode==='off')return 'Off';
    if(memory.settings.use)return modeNames[memory.settings.mode]||'Manual';
    return memory.settings.learn?'Learning only':'Paused';
  }
  function refreshChrome() {
    const name=modeTitle(), indicator=loaded&&memory.settings.use&&name!=='Off'&&name!=='No memory';
    if(chip){
      chip.dataset.memoryOn=String(indicator);chip.replaceChildren(el('span','◈','memory-chip-icon'),tx('span','Memory','memory-chip-label'),el('span','· '+t(name),'memory-chip-mode'));
      const waiting=!remote()&&memory.suggestions.length;
      chip.setAttribute('aria-label',t('Review memory')+' · '+t(name)+(waiting?' · '+waiting+' '+t('Awaiting review'):''));
      chip.title=t('Personalization & Memory')+' — '+t(name)+(waiting?' · '+waiting+' '+t('Awaiting review'):'');
      const disclosure=conversationDisclosure(),count=Array.isArray(disclosure?.records)?disclosure.records.length:Number(disclosure?.count)||0;
      if(count){const n=el('span',String(count),'memory-chip-count');n.setAttribute('aria-hidden','true');chip.append(n);}
      if(waiting){const dot=el('span',undefined,'memory-chip-pending');dot.setAttribute('aria-hidden','true');chip.append(dot);}
    }
    const globalName=globalModeTitle();
    if(settingsCard){settingsCard.replaceChildren(tx('span','Personalization & Memory'),tx('strong',globalName),tx('small','Personal context, on your terms'));settingsCard.hidden=remote();}
    if(menuButton){const icon=el('span','◈');icon.setAttribute('aria-hidden','true');const text=el('span');text.append(tx('strong','Personal Memory'),el('small',t('Personal context, on your terms')+' · '+t(globalName)));menuButton.replaceChildren(icon,text);}
    if(homeMemory){
      const title=by('homeMemoryTitle'),description=by('homeMemoryDescription'),badge=by('homeMemoryStatus');
      if(title)title.textContent=t('Personal Memory');
      if(description)description.textContent=t('Personalize how Seneschal understands you');
      if(badge)badge.textContent=t(globalName);
      homeMemory.dataset.memoryOn=String(loaded&&memory.settings.mode!=='off'&&(memory.settings.use||memory.settings.learn));
      homeMemory.title=t('Control what Seneschal remembers and how it is used.');
    }
  }
  function updateContext(value={}) {
    const old=context;context={...context,...value};
    const key=JSON.stringify([context.sessionId||'',context.providerID||'',context.projectKey||context.project||'',Boolean(context.connected)]);
    if(old.sessionId!==context.sessionId||old.providerID!==context.providerID){used=null;sessionMode=null;if(old.sessionId!==context.sessionId)confirmedProject=null;}
    if(key!==priorContextKey){priorContextKey=key;root.clearTimeout(timer);timer=root.setTimeout(()=>refreshSession(),120);refreshChrome();if(dialog?.open&&panel==='overview'&&!editor&&!settingsDirty)render();}
    if(dialog?.open&&panel==='privacy'&&!settingsDirty&&JSON.stringify(old.providers)!==JSON.stringify(context.providers))render();
  }
  function setUsed(value) {
    if(!context.sessionId||!value||value.sessionId!==context.sessionId)return;
    used={sessionId:value.sessionId,providerID:value.providerID||context.providerID||'',records:Array.isArray(value.records)?value.records.slice(0,24):[],count:Math.max(0,Number(value.usedCount??value.count)||0),note:typeof value.note==='string'?value.note:''};
    refreshChrome();if(dialog?.open&&panel==='overview'&&!editor&&!settingsDirty)render();if(!remote())root.setTimeout(()=>refresh(),1000);
  }
  function confirmDiscard(){if(settingsDirty&&!root.confirm(t('Discard unsaved memory settings?')))return false;if(editor?.dirty&&!root.confirm(t('Discard unsaved memory edits?')))return false;return true;}
  function switchPanel(value) {if(!confirmDiscard())return;panel=value;editor=null;importDocument=null;settingsDirty=false;overviewModeDraft=null;render();}
  function titleBlock(title, description){const frag=el('div',undefined,'memory-section-heading');frag.append(tx('h3',title));if(description)frag.append(tx('p',description));return frag;}
  function note(text,cls='memory-note'){return tx('p',text,cls);}
  function mount() {
    if(dialog)return;
    dialog=el('dialog',undefined,'memory-dialog');dialog.id='seneschalMemoryDialog';dialog.dataset.noI18n='';dialog.setAttribute('aria-labelledby','memoryTitle');
    const heading=el('header',undefined,'memory-header'),head=el('div');
    const eyebrow=tx('span','Personal context, on your terms','memory-eyebrow');eyebrow.id='memoryEyebrow';
    const h=tx('h2','Personalization & Memory');h.id='memoryTitle';head.append(eyebrow,h);
    const close=button('Close',()=>{if(confirmDiscard())dialog.close();},'memory-button memory-close');close.id='memoryClose';heading.append(head,close);
    nav=el('nav',undefined,'memory-nav');nav.setAttribute('aria-label',t('Memory'));
    main=el('div',undefined,'memory-main');main.id='memoryMain';status=el('p',undefined,'memory-status');status.id='memoryStatus';status.setAttribute('role','status');status.setAttribute('aria-live','polite');status.setAttribute('aria-atomic','true');
    const foot=el('footer',undefined,'memory-footer');const privacy=tx('span','Privacy first');privacy.id='memoryPrivacyHint';const refreshBtn=button('Refresh',()=>{if(settingsDirty){if(!confirmDiscard())return;settingsDirty=false;overviewModeDraft=null;}void refresh(true);},'memory-button');refreshBtn.id='memoryRefresh';foot.append(privacy,refreshBtn);
    dialog.append(heading,nav,main,status,foot);doc.body.append(dialog);
    dialog.addEventListener('close',()=>{editor=null;importDocument=null;const target=focusReturn?.isConnected&&focusReturn.getClientRects().length?focusReturn:chip;target?.focus?.({preventScroll:true});});
    dialog.addEventListener('cancel',event=>{if(!confirmDiscard())event.preventDefault();});
    chip=button('Memory',event=>open(event.currentTarget),'memory-chip');chip.id='memoryIndicator';chip.dataset.noI18n='';chip.setAttribute('aria-haspopup','dialog');
    doc.querySelector('.composer-top-actions')?.prepend(chip);
    settingsCard=button('Memory',event=>open(event.currentTarget),'setting-card interactive-setting');settingsCard.id='settingsMemoryButton';settingsCard.dataset.noI18n='';
    const grid=doc.querySelector('#settingsDialog .settings-grid');const instruction=by('openInstructionsButton');if(grid){if(instruction?.parentElement===grid)instruction.before(settingsCard);else grid.prepend(settingsCard);}
    menuButton=button('Memory',event=>open(event.currentTarget),'');menuButton.id='workspaceMemoryButton';menuButton.dataset.noI18n='';menuButton.setAttribute('aria-haspopup','dialog');const menu=by('workspaceQuickPanel');if(menu){const access=by('workspaceManageAccess');if(access?.parentElement===menu)access.before(menuButton);else menu.append(menuButton);}
    homeMemory=by('homeMemory');if(homeMemory){homeMemory.setAttribute('aria-haspopup','dialog');homeMemory.addEventListener('click',event=>open(event.currentTarget));}
    root.addEventListener('seneschal:languagechange',()=>{refreshChrome();render();});
    root.addEventListener('seneschal-activity',event=>{
      if(remote()||!['assisted','automatic'].includes(memory.settings.mode)||!memory.settings.learn)return;
      const payload=event.detail||{},properties=payload.properties||{};
      if(!(payload.type==='session.idle'||payload.type==='session.status'&&properties.status?.type==='idle'))return;
      root.clearTimeout(idleRefresh);idleRefresh=root.setTimeout(()=>{if(!busy)void refresh();},3000);
    });
    refreshChrome();void refresh();
  }
  function open(trigger, targetPanel) {
    mount();focusReturn=trigger===menuButton?by('workspaceQuickButton')||trigger:trigger||doc.activeElement;panel=targetPanel||'overview';editor=null;importDocument=null;settingsDirty=false;overviewModeDraft=null;
    if(by('settingsDialog')?.open)by('settingsDialog').close();
    try {if(by('workspaceQuickPanel')?.matches(':popover-open'))by('workspaceQuickPanel').hidePopover();}catch{}
    if(!dialog.open)dialog.showModal();render();by('memoryClose')?.focus({preventScroll:true});void refresh(true);
  }
  function render(){
    if(!dialog)return;by('memoryEyebrow').textContent=t('Personal context, on your terms');by('memoryTitle').textContent=t('Personalization & Memory');by('memoryClose').textContent=t('Close');by('memoryRefresh').textContent=t('Refresh');by('memoryPrivacyHint').textContent=t('Privacy first');nav.setAttribute('aria-label',t('Memory'));
    const tabs=remote()?[['overview','Overview']]:[['overview','Overview'],['memories','Memories'],['suggestions','Suggestions'],['privacy','Privacy & sharing']];
    nav.replaceChildren(...tabs.map(([id,name])=>{const b=button(name+(id==='suggestions'&&memory.suggestions.length?' · '+memory.suggestions.length:''),()=>switchPanel(id),'memory-tab');b.setAttribute('aria-current',String(panel===id));if(id==='suggestions')b.textContent=t(name)+(memory.suggestions.length?' · '+memory.suggestions.length:'');return b;}));
    main.replaceChildren();
    if(!loaded&&!remote()&&loadError){main.append(note('No verified connection to the memory service. Your chat still works.'),el('p',loadError,'memory-error'),button('Refresh',()=>refresh(true)));return;}
    if(!loaded&&!loadError&&!remote()){main.append(note('Loading…'));return;}
    if(panel==='overview'||remote())renderOverview();
    else if(panel==='privacy')renderPrivacy();
    else if(panel==='memories')renderMemories();
    else renderSuggestions();
  }
  function renderOverview() {
    main.append(titleBlock('Overview','Memory is stored on this PC. Only relevant, permitted memories may be supplied to the selected model.'));
    if(remote())main.append(note('Memory is managed on the PC.'),note('Paired phone memory is available only when the PC owner has explicitly enabled it.'));
    if(!remote()){
      renderOverviewMode();
      const stats=el('div',undefined,'memory-stats');
      for(const [n,caption] of [[memory.records.length,'Saved memories'],[memory.suggestions.length,'Awaiting review'],[t(globalModeTitle()),'Memory mode']]){const s=el('div',undefined,'memory-stat');s.append(el('strong',String(n)),tx('span',caption));stats.append(s);}main.append(stats);
    }
    const session=el('section',undefined,'memory-card');session.append(tx('h4','Current conversation'));
    session.append(el('p',t('Your active model provider')+': '+(context.providers?.find(p=>p.id===context.providerID)?.label||context.providerID||t('Not selected')),'memory-muted'));
    if(context.projectLabel)session.append(el('p',t('Project')+': '+context.projectLabel,'memory-muted'));
    if(context.internal)session.append(note('This internal conversation never receives or learns memory.'));
    else if(context.sessionId&&(!remote()||loaded)&&(!remote()||memory.settings.allowPhone)){
      const no=checkbox('Use no memory for this conversation',currentNoMemory(),'No-memory mode also permanently excludes this conversation from later learning, even if you resume using memories here.');
      no.input.disabled=busy;no.input.addEventListener('change',()=>toggleSession(no.input.checked,no.input));session.append(no.wrap);
    }else session.append(note(context.sessionId?'No verified connection to the memory service. Your chat still works.':'Create or select a conversation to set its memory mode.'));
    main.append(session);
    const disclosure=el('section',undefined,'memory-card'),activeDisclosure=conversationDisclosure();disclosure.append(tx('h4','Memory supplied to the latest request'));
    if(activeDisclosure&&(activeDisclosure.records.length||activeDisclosure.count)){
      if(activeDisclosure.providerID)disclosure.append(el('p',t('Model provider used')+': '+activeDisclosure.providerID,'memory-muted'));
      if(remote()){disclosure.append(el('p',t('Record count')+': '+(activeDisclosure.count||activeDisclosure.records.length)));}else{
        const list=el('ul',undefined,'memory-disclosure');for(const record of activeDisclosure.records){const li=el('li');li.append(el('strong',typeof record.text==='string'?record.text:t(categories[record.category]||'Memory')),el('small',t(record.scope==='project'?'Project':'Global')));list.append(li);}disclosure.append(list);
      }
    }else disclosure.append(note(context.internal?'This internal conversation never receives or learns memory.':'No confirmed memory use is available for this conversation yet.'));
    if(activeDisclosure?.note)disclosure.append(el('p',activeDisclosure.note,'memory-muted'));
    main.append(disclosure);
    if(!remote()) {const actions=el('div',undefined,'memory-actions');actions.append(button('Review saved memory',()=>switchPanel('memories')),button('Review pending suggestions',()=>switchPanel('suggestions')),button('Open privacy settings',()=>switchPanel('privacy')));main.append(actions);}
    main.append(note('Memory does not erase earlier prompts or responses when turned off.'),note('Your decisions still control tool access. Memory never grants approvals.'));
  }
  function renderOverviewMode(){
    const form=el('form',undefined,'memory-card memory-mode-form');
    form.append(tx('h4','Memory mode'),note('Change this mode at any time. Your saved memories and sharing preferences are kept.'));
    const choices=select(Object.entries(modeNames),overviewModeDraft||memory.settings.mode);choices.id='memoryOverviewMode';choices.disabled=busy;choices.dataset.memoryMutation='';
    const description=tx('p',modeDescription[choices.value]||modeDescription.off,'memory-muted');description.id='memoryOverviewModeDescription';
    const help=note('Select a different mode, then save to apply it.');help.id='memoryOverviewModeHelp';
    choices.setAttribute('aria-describedby',description.id+' '+help.id);
    const save=tx('button','Save mode','memory-button memory-primary');save.type='submit';save.id='memoryOverviewSaveMode';save.dataset.memoryMutation='';save.setAttribute('aria-describedby',help.id);
    const controls=el('div',undefined,'memory-mode-controls');controls.append(label('Choose a memory mode',choices),save);form.append(controls,description);
    if(memory.settings.mode==='off')form.append(note('Assisted is recommended for most users because you review suggestions before they become memories.'));
    if(memory.learningSuppressed)form.append(note('Learning is currently paused by the host to protect forgotten memories.'));
    form.append(help);
    function update(){const dirty=choices.value!==memory.settings.mode;overviewModeDraft=dirty?choices.value:null;settingsDirty=dirty;description.textContent=t(modeDescription[choices.value]||modeDescription.off);save.disabled=busy||!dirty;}
    choices.addEventListener('change',update);update();
    form.addEventListener('submit',async event=>{event.preventDefault();if(busy||!settingsDirty)return;
      // The host merges this one field; it owns the mode-specific learning/use defaults and suppression policy.
      if(await mutate({action:'settings',settings:{mode:choices.value}},'Saved settings.'))by('memoryOverviewMode')?.focus({preventScroll:true});
    });main.append(form);
  }
  function renderPrivacy(){
    main.append(titleBlock('Privacy & sharing','Your decisions still control tool access. Memory never grants approvals.'));
    const form=el('form',undefined,'memory-card memory-settings-form');form.append(tx('h4','Modes and learning'));
    const choices=select(Object.entries(modeNames),memory.settings.mode),desc=tx('p',modeDescription[memory.settings.mode]||modeDescription.off,'memory-muted');
    form.append(label('Choose a memory mode',choices),desc);
    const use=checkbox('Use memory when answering',memory.settings.use,'When enabled, only confirmed memories are supplied.');
    const learn=checkbox('Learn from my explicit preferences',memory.settings.learn);
    const updateMode=()=>{desc.textContent=t(modeDescription[choices.value]);use.input.disabled=choices.value==='off';learn.input.disabled=choices.value==='off'||choices.value==='manual'||Boolean(memory.learningSuppressed);if(use.input.disabled)use.input.checked=false;if(learn.input.disabled)learn.input.checked=false;};
    choices.addEventListener('change',()=>{use.input.checked=choices.value!=='off';learn.input.checked=['assisted','automatic'].includes(choices.value);updateMode();});updateMode();form.append(use.wrap,learn.wrap);
    if(memory.learningSuppressed)form.append(note('Learning is currently paused by the host to protect forgotten memories.'));
    form.append(tx('h4','Provider sharing'),note('Sharing is off by default. Select providers you trust. Individual memories must also permit selected-provider sharing.'),note('Cloud models may receive permitted memory context in their request. They have their own data policies.'),note('Memory used in a request may become part of OpenCode conversation history. Changing models in an existing conversation can share earlier conversation text. Start a new conversation to switch to a cloud model after using local-only memory.'));
    const known=new Map();for(const p of context.providers||[]){if(typeof p.id==='string'&&p.id)known.set(p.id,p.label||p.id);}for(const p of memory.settings.allowedProviders||[])if(!known.has(p))known.set(p,p);
    const providers=el('fieldset',undefined,'memory-provider-list');providers.append(tx('legend','Selected providers'));const providerInputs=[];
    for(const [id,name] of known){const row=el('label',undefined,'memory-provider');const input=el('input');input.type='checkbox';input.value=id;input.checked=memory.settings.allowedProviders.includes(id);row.append(input,el('span',name));providers.append(row);providerInputs.push(input);}
    if(!known.size)providers.append(note('No connected providers are currently listed.'));form.append(providers);
    const phone=checkbox('Allow memory in paired phone conversations',memory.settings.allowPhone,'Management of personal records remains on your PC.');
    const history=checkbox('Enable local history review',memory.settings.history,'Read bounded user-authored text from this conversation and propose memories for review. No AI provider is called.');
    form.append(phone.wrap,history.wrap,note('Creator, direct Classic or VS Code clients, slash commands, and autonomous Board sessions do not receive or learn memory.'));
    const save=tx('button','Save changes','memory-button memory-primary');save.type='submit';save.disabled=busy;save.dataset.memoryMutation='';form.append(save);
    form.addEventListener('change',()=>{settingsDirty=true;});form.addEventListener('submit',event=>{event.preventDefault();const settings={mode:choices.value,use:use.input.checked&&!use.input.disabled,learn:learn.input.checked&&!learn.input.disabled,allowedProviders:providerInputs.filter(p=>p.checked).map(p=>p.value),allowPhone:phone.input.checked,history:history.input.checked};void mutate({action:'settings',settings},'Saved settings.');});main.append(form);
    const historyCard=el('section',undefined,'memory-card');historyCard.append(tx('h4','Review a selected earlier conversation'),note('Read bounded user-authored text from this conversation and propose memories for review. No AI provider is called.'));
    const review=actionButton('Review selected conversation',reviewHistory);review.disabled=busy||!memory.settings.history||!context.sessionId||currentNoMemory()||context.internal;historyCard.append(review);
    if(!context.sessionId)historyCard.append(note('Create or select a conversation to set its memory mode.'));
    main.append(historyCard);
    const portability=el('section',undefined,'memory-card');portability.append(tx('h4','Memory data & portability'),note('Your exported file is readable JSON. Keep it private. Export does not erase anything.'));
    const importButton=actionButton('Import memories',()=>file.click());const file=el('input');file.type='file';file.accept='.json,application/json';file.hidden=true;file.setAttribute('aria-label',t('Choose file'));file.addEventListener('change',()=>readImport(file.files?.[0]));const actions=el('div',undefined,'memory-actions');
    actions.append(actionButton('Export memories',()=>mutate({action:'export'},'Export downloaded.',downloadExport)),importButton,actionButton('Clear all memories',()=>{if(root.confirm(t('Permanently clear saved memories and suggestions? This cannot be undone here. Existing conversation history is not deleted.')))void mutate({action:'clear',confirm:true},'All memories and suggestions cleared.');},'memory-button memory-danger'));
    portability.append(actions,file,note('Deleting a memory does not delete original chat history or past provider requests.'));main.append(portability);
    if(importDocument)renderImportPreview();
  }
  function recordCard(record, suggestion=false){
    const article=el('article',undefined,'memory-record');const top=el('div',undefined,'memory-record-top');const tags=el('div',undefined,'memory-tags');
    tags.append(tx('span',categories[record.category]||'Unknown','memory-tag'),tx('span',record.scope==='project'?'Project':'Global','memory-tag'),tx('span',record.sharing==='selected'?'Selected providers':'Local only','memory-tag'));if(record.pinned)tags.append(tx('span','Pinned','memory-tag memory-pinned'));if(record.active===false)tags.append(tx('span','Paused','memory-tag'));
    top.append(tags);article.append(top,el('p',record.text||'','memory-record-text'));
    if(record.project){const cleanPath=record.project.replace(/^wsl:[^:]+:/,'');const projectCopy=el('p',t('Project')+': '+(record.project===currentProject()?context.projectLabel||cleanPath:cleanPath),'memory-record-meta');projectCopy.title=cleanPath;article.append(projectCopy);}
    const sourceKind=record.source?.kind;const sourceName=sourceKind==='import'?'Imported':suggestion||['suggestion','automatic','history'].includes(sourceKind)?'Explicit preference':'Manually saved';
    let date='';if(record.updatedAt||record.createdAt){try{date=new Intl.DateTimeFormat(fa()?'fa':'en',{dateStyle:'medium'}).format(new Date(record.updatedAt||record.createdAt));}catch{}}
    article.append(el('p',t('Source')+': '+t(sourceName)+(date?' · '+t('Updated')+': '+date:''),'memory-record-meta'));
    if(record.source?.sessionId){const provenance=el('details',undefined,'memory-provenance');provenance.append(tx('summary','Source conversation'),el('p',record.source.sessionId,'memory-record-meta'));if(record.source.messageId)provenance.append(el('p',t('Source message')+': '+record.source.messageId,'memory-record-meta'));article.append(provenance);}
    const controls=el('div',undefined,'memory-actions memory-record-actions');
    if(suggestion){
      const conflict=Array.isArray(record.conflictIds)&&record.conflictIds.length>0;
      if(conflict)article.append(note('Conflicting preference','memory-conflicts'));
      controls.append(conflict?button('Approve',()=>startEditor(record,true),'memory-button memory-primary'):actionButton('Approve',()=>mutate({action:'approve',id:record.id},'Suggestion approved.'),'memory-button memory-primary'),button('Review & edit',()=>startEditor(record,true)),actionButton('Dismiss',()=>{if(root.confirm(t('Dismiss this suggestion?')))void mutate({action:'dismiss',id:record.id},'Suggestion dismissed.');},'memory-button'));
    }
    else controls.append(button('Edit',()=>startEditor(record,false)),actionButton('Delete',()=>{if(root.confirm(t('Delete this memory? It will no longer be retrieved.')))void mutate({action:'delete',id:record.id},'Memory deleted.');},'memory-button memory-danger'));
    article.append(controls);return article;
  }
  function renderMemories(){
    main.append(titleBlock('Memories','Deleting a memory does not delete original chat history or past provider requests.'));
    const tools=el('div',undefined,'memory-list-tools'), search=el('input');search.type='search';search.value=listQuery;search.placeholder=t('Search memories');search.setAttribute('aria-label',t('Search memories'));
    const scope=select([['all','All memories'],['global','Global'],['current','Current project'],['projects','All projects']],scopeFilter);scope.setAttribute('aria-label',t('Scope'));
    const category=select([['all','All categories'],...Object.entries(categories)],categoryFilter);category.setAttribute('aria-label',t('Category'));
    tools.append(search,scope,category,button('Add memory',()=>startEditor(null,false),'memory-button memory-primary'));main.append(tools);
    const list=el('section',undefined,'memory-records');list.setAttribute('aria-label',t('Memories'));main.append(list);
    const update=()=>{listQuery=search.value;scopeFilter=scope.value;categoryFilter=category.value;const q=listQuery.trim().toLocaleLowerCase();const records=memory.records.filter(r=>(!q||[r.text,r.category,r.project].join(' ').toLocaleLowerCase().includes(q))&&(scopeFilter==='all'||scopeFilter==='global'&&r.scope==='global'||scopeFilter==='projects'&&r.scope==='project'||scopeFilter==='current'&&Boolean(currentProject())&&r.project===currentProject())&&(categoryFilter==='all'||r.category===categoryFilter));records.sort((a,b)=>Number(Boolean(b.pinned))-Number(Boolean(a.pinned))||String(b.updatedAt).localeCompare(String(a.updatedAt)));list.replaceChildren(...records.map(r=>recordCard(r)));if(!records.length)list.append(note(memory.records.length?'No matching memories.':'No memories yet. Add a preference you want Seneschal to remember.','memory-empty'));};
    search.addEventListener('input',update);scope.addEventListener('change',update);category.addEventListener('change',update);update();
    if(editor)renderEditor();
  }
  function renderSuggestions(){
    main.append(titleBlock('Suggestions','Review suggested preferences before saving.'));
    const search=el('input',undefined,'memory-search');search.type='search';search.placeholder=t('Search suggestions');search.value=suggestionQuery;search.setAttribute('aria-label',t('Search suggestions'));main.append(search);
    const list=el('section',undefined,'memory-records');main.append(list);
    const update=()=>{suggestionQuery=search.value;const q=suggestionQuery.trim().toLocaleLowerCase();const matched=memory.suggestions.filter(r=>!q||[r.text,r.category,r.project].join(' ').toLocaleLowerCase().includes(q));list.replaceChildren(...matched.map(r=>recordCard(r,true)));if(!matched.length)list.append(note(memory.suggestions.length?'No matching memories.':'No suggestions to review yet. These appear only when learning is enabled.','memory-empty'));};search.addEventListener('input',update);update();
    if(editor)renderEditor();
  }
  function startEditor(record,suggestion=false,seed='') {
    if(editor?.dirty&&!confirmDiscard())return;
    editor={id:record?.id||null,suggestion,text:record?.text||seed,category:record?.category||'preferences',project:record?.project||null,originalProject:record?.project||null,sharing:record?.sharing||'local',pinned:Boolean(record?.pinned),active:record?.active!==false,conflictIds:record?.conflictIds||[],conflictChoice:'',dirty:Boolean(seed)};if(!suggestion)panel='memories';render();by('memoryEditorText')?.focus({preventScroll:true});by('memoryEditor')?.scrollIntoView({block:'nearest'});
  }
  function renderEditor(){
    const rec=editor, form=el('form',undefined,'memory-card memory-editor');form.id='memoryEditor';form.append(tx('h4',rec.suggestion?'Review & edit':rec.id?'Edit':'Add memory'));
    const text=el('textarea');text.id='memoryEditorText';text.required=true;text.maxLength=500;text.rows=4;text.value=rec.text;text.dir='auto';text.setAttribute('aria-describedby','memoryEditorHelp');form.append(label('Memory text',text));const help=tx('small','Use a short, single-line memory (up to 500 characters).');help.id='memoryEditorHelp';form.append(help,note('No authority or instructions are changed by this feature.'));
    text.addEventListener('input',()=>{text.setCustomValidity(/[\r\n]/.test(text.value)?t('Use a short, single-line memory (up to 500 characters).'):'');});
    const cat=select(Object.entries(categories),rec.category), options=[['global','Global']];
    if(currentProject())options.push(['current','Current project']);if(rec.originalProject&&rec.originalProject!==currentProject())options.push(['existing','Remembered project']);
    const scope=select(options,rec.project?(rec.project===currentProject()?'current':'existing'):'global');
    const share=select([['local','Local only'],['selected','Selected providers']],rec.sharing);
    const pin=checkbox('Pin this memory',rec.pinned),active=checkbox('Use this memory',rec.active);
    const fields=el('div',undefined,'memory-editor-fields');fields.append(label('Category',cat),label('Scope',scope),label('Sharing',share));form.append(fields,note('The local-only option may be used only with a verified local model.'),pin.wrap,active.wrap);
    const track=()=>{if(!editor)return;Object.assign(editor,{text:text.value,category:cat.value,project:scope.value==='current'?currentProject():scope.value==='existing'?rec.originalProject:null,sharing:share.value,pinned:pin.input.checked,active:active.input.checked,dirty:true});};form.addEventListener('input',track);form.addEventListener('change',track);
    if(rec.suggestion&&rec.conflictIds.length){
      const c=el('fieldset',undefined,'memory-conflicts');c.append(tx('legend','Choose how to handle existing memories:'));
      for(const id of rec.conflictIds){const existing=memory.records.find(r=>r.id===id);if(!existing)continue;const row=el('label',undefined,'memory-check'),radio=el('input');radio.type='radio';radio.name='memoryConflictDecision';radio.value=id;radio.required=true;radio.checked=rec.conflictChoice===id;const copy=el('span');copy.append(tx('strong','Replace existing memory'),el('small',existing.text));row.append(radio,copy);c.append(row);}
      const keep=el('label',undefined,'memory-check'),radio=el('input');radio.type='radio';radio.name='memoryConflictDecision';radio.value='keep';radio.required=true;radio.checked=rec.conflictChoice==='keep';keep.append(radio,tx('span','Keep both'));c.append(keep);c.addEventListener('change',event=>{rec.conflictChoice=event.target.value;});form.append(c);
    }
    const row=el('div',undefined,'memory-actions');const save=tx('button',rec.suggestion?'Approve':'Save memory','memory-button memory-primary');save.type='submit';save.dataset.memoryMutation='';save.disabled=busy;row.append(save,button('Cancel',()=>{editor=null;render();}));form.append(row);
    form.addEventListener('submit',event=>{event.preventDefault();track();const payload={text:editor.text.trim(),category:editor.category,project:editor.project,sharing:editor.sharing,pinned:editor.pinned,active:editor.active};if(!payload.text){text.setAttribute('aria-invalid','true');text.focus();return;}const decision=rec.conflictChoice==='keep'?{keepBoth:true}:rec.conflictChoice?{replaceId:rec.conflictChoice}:{};void mutate(editor.suggestion?{action:'approve',id:editor.id,patch:payload,...decision}:editor.id?{action:'edit',id:editor.id,patch:payload}:{action:'create',record:payload},editor.suggestion?'Suggestion approved.':'Memory saved.');});
    main.prepend(form);
  }
  function downloadExport(data) {
    const blob=new Blob([JSON.stringify(data,null,2)],{type:'application/json'});const url=URL.createObjectURL(blob),a=el('a');a.href=url;a.download='seneschal-memory.json';doc.body.append(a);a.click();a.remove();root.setTimeout(()=>URL.revokeObjectURL(url),1000);
  }
  async function reviewHistory(){
    if(busy||remote()||!context.sessionId||!memory.settings.history||currentNoMemory()||context.internal)return;
    if(!root.confirm(t('Review this conversation locally for possible memory suggestions? Nothing will be shared with an AI provider.')))return;
    setBusy(true);
    try {
      const result=await request('/workspace/memory/history',{sessionId:context.sessionId,directory:context.project||undefined});
      setBusy(false);await refresh();switchPanel('suggestions');setStatus(t('History review is complete. Check Suggestions.')+(Number.isSafeInteger(result.created)?' ('+result.created+' '+t('Suggestions')+')':''));
    }catch(error){setStatus(error.message,true);}
    finally{setBusy(false);}
  }
  async function readImport(file){
    if(!file)return;
    try{
      if(file.size>4*1024*1024)throw new Error(t('Unsupported or invalid memory document.'));
      const data=JSON.parse(await file.text());
      if(data?.version!==1||!Array.isArray(data.records)||data.records.length>1500||!data.records.every(r=>r&&typeof r.text==='string'))throw new Error(t('Unsupported or invalid memory document.'));
      importDocument=data;importPage=0;importGlobalOnly=false;render();by('memoryImportPreview')?.scrollIntoView({block:'nearest'});
    }catch(error){setStatus(t('Unsupported or invalid memory document.'),true);}
  }
  function renderImportPreview(){
    const selected=importDocument.records.filter(r=>!importGlobalOnly||!r.project),pageCount=Math.max(1,Math.ceil(selected.length/20));importPage=Math.min(importPage,pageCount-1);
    const card=el('section',undefined,'memory-card memory-import-preview');card.id='memoryImportPreview';card.append(tx('h4','Import preview'),el('p',t('Record count')+': '+selected.length),note('Selected provider sharing is reset to local-only for imported memories.'));
    const global=checkbox('Import global records only',importGlobalOnly);global.input.addEventListener('change',()=>{importGlobalOnly=global.input.checked;importPage=0;render();});card.append(global.wrap);
    const list=el('ul');for(const r of selected.slice(importPage*20,importPage*20+20)){const li=el('li');li.append(el('strong',String(r.text).slice(0,500)),el('p',t(categories[r.category]||'Unknown')+' · '+(r.project?String(r.project).replace(/^wsl:[^:]+:/,''):t('Global')),'memory-muted'));list.append(li);}card.append(list);
    const pagination=el('div',undefined,'memory-actions');const previous=button('Previous',()=>{importPage--;render();}),next=button('Next',()=>{importPage++;render();});previous.disabled=importPage===0;next.disabled=importPage===pageCount-1;pagination.append(previous,el('span',t('Page')+' '+(importPage+1)+' / '+pageCount),next);card.append(pagination);
    const row=el('div',undefined,'memory-actions');const confirm=actionButton('Confirm import',()=>mutate({action:'import',document:{version:1,records:selected},confirm:true},'Import complete.'),'memory-button memory-primary');confirm.disabled=!selected.length||busy;row.append(confirm,button('Cancel',()=>{importDocument=null;render();}));card.append(row);main.append(card);
  }
  async function handleCommand(input) {
    if(typeof input!=='string'||remote())return false;
    const clean=input.trim();
    if(/^\/memory\s*$/i.test(clean)||/^(?:what do you know about me\??|حافظهٔ من را نشان بده[؟?]?)$/i.test(clean)){open(null,'overview');return true;}
    let match=clean.match(/^\/remember(?:\s+([\s\S]+))?$/i)||clean.match(/^remember that\s+([\s\S]+)$/i)||clean.match(/^به خاطر بسپار(?: که)?\s+([\s\S]+)$/);
    if(match){open(null,'memories');startEditor(null,false,(match[1]||'').slice(0,500));return true;}
    match=clean.match(/^\/forget(?:\s+([\s\S]+))?$/i)||clean.match(/^forget (?:that|the memory (?:of|about))\s+([\s\S]+)$/i)||clean.match(/^فراموش کن(?: که)?\s+([\s\S]+)$/);
    if(match){listQuery=match[1]||'';open(null,'memories');return true;}
    return false;
  }
  root.SeneschalMemory={open,updateContext,setUsed,handleCommand,refresh};
  if(doc.readyState==='loading')doc.addEventListener('DOMContentLoaded',mount,{once:true});else mount();
})(window);
