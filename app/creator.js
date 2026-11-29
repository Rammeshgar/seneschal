/* Creator v1. Generated content is a validated declarative document, never code. */
(function (root) {
  'use strict';
  const doc = root.document, schema = root.SeneschalExtensionSchema;
  let editingId = '',targetMode='panel',activePage='',managing=false;
  let modelPreference = ''; try { modelPreference = localStorage.getItem('seneschal-creator-model') || ''; } catch {}
  let host = {}, registry = { revision: 0, extensions: [] }, checked = null, busy = false, controller = null, timer = 0, returnFocus;
  let syncTimer=0,syncDelay=15000,authorDirty=false,removingID='',deleteReturnFocus;
  const authorDrafts=new Map();
  const drafts = new Map(), $ = id => doc.getElementById(id);
  const remote = () => doc.body.classList.contains('remote-client');
  function node(tag, text, className, raw = false) {
    const n = doc.createElement(tag);
    if (text !== undefined) n.textContent = text;
    if (raw) n.dataset.noI18n = '';
    if (className) n.className = className; return n;
  }
  function button(label, action) { const n = node('button', label); n.type = 'button'; n.addEventListener('click', action); return n; }
  function status(text, error = false) { $('creatorStatus').textContent = text; $('creatorStatus').classList.toggle('creator-error', error); if (error) $('creatorViewerStatus').textContent = text; }
  async function request(body, dataOnly = false, revisionOnly=false) {
    const abort=new AbortController(),timeout=root.setTimeout(()=>abort.abort(),12000);
    try {
      const response=await fetch(revisionOnly?'/workspace/extensions/revision':dataOnly?'/workspace/extensions/data':'/workspace/extensions',body?{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body),signal:abort.signal}:{signal:abort.signal});
      const result=await response.json().catch(()=>({error:'Restart Seneschal when tasks finish, then reload to load Creator.'}));
      if(!response.ok)throw Error(result.error||'Creator could not connect to the PC.');return result;
    } catch(error) { if(error.name==='AbortError')throw Error('The PC did not respond in time. Your draft is kept. Refresh the list to check whether the last save reached it before retrying.');throw error; }
    finally {root.clearTimeout(timeout);}
  }
  function scheduleSync(){
    root.clearTimeout(syncTimer);syncTimer=0;if(doc.hidden)return;
    syncTimer=root.setTimeout(async()=>{try{if(!busy&&!$('creatorDialog').open&&!$('creatorViewer').open&&!drafts.size&&!authorDirty&&!checked){const latest=await request(null,false,true);if(latest.revision!==registry.revision)await refresh();}syncDelay=15000;}catch{syncDelay=Math.min(60000,syncDelay*2);}scheduleSync();},syncDelay);
  }
  function version(record) { return record.versions.find(item => item.hash === record.activeHash); }
  function setBusy(value) {
    busy = value; $('creatorDialog').setAttribute('aria-busy', String(value));
    for (const id of ['creatorGenerate', 'creatorSample', 'creatorValidate', 'creatorInstall', 'creatorRefresh', 'creatorRequest', 'creatorSource', 'creatorModel', 'creatorPlacement', 'creatorTemplate', 'creatorNew','creatorTargetManage','creatorTargetPanel','creatorTargetWorkspace','workspaceReview','workspacePreset','workspaceUseDefault','creatorModelSearch','creatorModelSearchClear','creatorDeleteConfirm','creatorDeleteCancel']) $(id).disabled = value;
    for(const control of doc.querySelectorAll('#workspaceDesignFields input,#workspaceDesignFields select,#workspaceDesignFields textarea,.workspace-order-row button')){if(value){control.dataset.wasDisabled=String(control.disabled);control.disabled=true;}else if(control.dataset.wasDisabled!==undefined){control.disabled=control.dataset.wasDisabled==='true';delete control.dataset.wasDisabled;}}
    for(const control of doc.querySelectorAll('[data-feature-action]'))control.disabled=value;
    $('creatorInstall').disabled = value || !checked; $('creatorCancel').hidden = !controller;
  }
  function reconcileDrafts(previous,next) {
    for(const [key,value] of drafts) {
      const [id,blockID]=key.split(':'),before=previous.extensions.find(item=>item.id===id),after=next.extensions.find(item=>item.id===id);
      const old=before && version(before).manifest.blocks.find(block=>block.id===blockID),block=after && version(after).manifest.blocks.find(block=>block.id===blockID);
      if(!old || !block || old.type!==block.type){drafts.delete(key);continue;}
      if(block.type==='form') {
        const compatible={};
        for(const field of block.fields) if(old.fields.some(f=>f.id===field.id&&f.type===field.type) && Object.hasOwn(value,field.id) && (field.type!=='select'||value[field.id]===''||field.options.includes(value[field.id]))) compatible[field.id]=value[field.id];
        drafts.set(key,compatible);
      }
    }
  }
  async function mutate(body) {
    if (busy) { status('Wait for the current operation to finish, or cancel generation first.'); return false; }
    setBusy(true);
    try { const previous=registry; registry = await request({ ...body, revision: registry.revision }, body.action === 'data'); reconcileDrafts(previous,registry); $('creatorViewerStatus').textContent = ''; $('creatorPanelStatus').textContent = ''; renderInstalled(); renderSlots(); return true; }
    catch (error) { status(error.message, true); $('creatorPanelStatus').textContent = error.message; return false; }
    finally { setBusy(false); }
  }
  async function refresh() {
    try { const previous=registry; registry = await request(); reconcileDrafts(previous,registry); draftMode(); renderInstalled(); renderSlots(); status(''); }
    catch (error) { status(error.message, true); }
  }
  function modelsChanged() {
    const select=$('creatorModel');if(!select)return;
    const list=host.models?.()||[],current=host.currentModel?.(),query=$('creatorModelSearch').value.trim().toLocaleLowerCase();select.replaceChildren();
    const matches=list.filter(model=>[model.name,model.id,model.providerName,model.providerID].join(' ').toLocaleLowerCase().includes(query));
    const same=node('option',current?`Use chat model · ${current.name||current.id}`:'Use current chat model');same.value='';select.append(same);
    const groups=new Map();
    for(const model of matches){const provider=model.providerName||model.providerID;if(!groups.has(provider)){const group=node('optgroup');group.label=provider;groups.set(provider,group);select.append(group);}const option=node('option',model.name||model.id,'',true);option.value=model.value;groups.get(provider).append(option);}
    if(modelPreference&&!matches.some(m=>m.value===modelPreference)){const selected=list.find(m=>m.value===modelPreference),option=node('option',selected?`Selected · ${selected.name||selected.id}`:'Saved model unavailable · choose another');option.value=modelPreference;option.disabled=!selected;select.append(option);}
    select.value=modelPreference;$('creatorModelSearchClear').hidden=!query;
    $('creatorModelResults').textContent=query?(matches.length?`${matches.length} of ${list.length} models match. Your selected model is kept.`:'No matching models. Clear the search or keep your selected model.'):`${list.length} connected models. Search by name or provider.`;
    $('creatorModelHint').textContent=modelPreference?'Used only by Creator. Your chat model stays unchanged. Its provider’s normal limits and charges apply.':'Follows your chat model when you start generation. You can choose a separate model here.';
  }
  function invalidate() { checked = null; $('workspacePreviewSave').disabled=true; $('creatorInstall').disabled = true; $('creatorPreview').replaceChildren(node('p', 'Validate the document to see exactly what will be installed.')); }
  function readDocument() {
    const raw = $('creatorSource').value.trim().replace(/^```(?:json)?\s*/i, '').replace(/\s*```$/, '');
    return schema.validate(JSON.parse(raw));
  }
  async function validate() {
    if (busy) return;
    invalidate(); setBusy(true);
    try {
      const draft = readDocument(); if(!draft.workspace) draft.placement = $('creatorPlacement').value; $('creatorSource').value = JSON.stringify(draft, null, 2);
      const result = await request({ action: 'validate', manifest: draft }); checked = result; $('workspacePreviewSave').disabled=false;
      const existing = registry.extensions.find(item => item.id === result.manifest.id);
      $('creatorInstall').textContent = result.manifest.workspace ? 'Save workspace design' : existing ? 'Update this feature' : 'Install this version';
      const preview = $('creatorPreview'); preview.replaceChildren();
      renderPanel(preview, { id: result.manifest.id, activeHash: result.hash, data: {}, versions: [{ hash: result.hash, manifest: result.manifest }] }, true);
      const previous = existing && version(existing).manifest;
      const removed = previous?.blocks.filter(block => !result.manifest.blocks.some(next => next.id === block.id && next.type === block.type)).map(block => block.label) || [];
      for(const block of previous?.blocks || []) {const next=result.manifest.blocks.find(item=>item.id===block.id&&item.type===block.type);if(block.type==='form'&&next)for(const field of block.fields)if(!next.fields.some(item=>item.id===field.id&&item.type===field.type))removed.push(block.label+' / '+field.label);}
      status(`Ready to install · ${result.manifest.name} · ${result.manifest.workspace?'Workspace design':placementLabel(result.manifest.placement)}${removed.length ? '\nRemoved blocks lose their saved inputs: ' + removed.join(', ') : ''}`);
    } catch (error) { status(error.message, true); }
    finally { setBusy(false); }
    if(checked && root.innerWidth<=680)$('creatorPreview').scrollIntoView({block:'nearest',behavior:root.matchMedia('(prefers-reduced-motion: reduce)').matches?'instant':'smooth'});
  }
  function draftMode() { const record=registry.extensions.find(item=>item.id===editingId); $('creatorDraftMode').textContent=editingId?'Editing · '+(record?version(record).manifest.name:editingId):(targetMode==='workspace'?'New workspace design':'New panel'); }
  function setDocument(manifest) { authorDirty=true; setTarget(manifest.workspace?'workspace':'panel',false);if(manifest.workspace)root.SeneschalWorkspace?.fill(manifest.workspace);$('creatorPlacement').value = manifest.placement || 'right'; $('creatorSource').value = JSON.stringify(manifest, null, 2); invalidate(); }
  function fieldKey(record, block) { return `${record.id}:${block.id}`; }
  function renderPanel(target, record, preview = false) {
    const manifest = version(record).manifest;
    const card = node('section', undefined, 'creator-panel'); card.dataset.noI18n = '';
    card.append(node('h3', manifest.name, '', true), node('p', manifest.description, '', true));
    if(manifest.workspace) {
      const config=manifest.workspace;card.append(node('p',`${config.contentWidth}px content · ${config.leftWidth}px / ${config.rightWidth}px sidebars · ${config.density} spacing`),node('p','Home screen, color materials, typography, section visibility and navigation order are included.'));
      if(preview)card.append(button('Try design on screen',()=>root.SeneschalWorkspace?.preview(config)));
    }
    for (const block of manifest.blocks) {
      const area = node('section', undefined, 'creator-block'), title = node('h4', block.label, '', true); area.append(title);
      if (block.type === 'text') area.append(node('p', block.text, '', true));
      if (block.type === 'notes') {
        const input = node('textarea'), key = fieldKey(record, block), id = `creator-note-${record.id}-${block.id}-${preview ? 'preview' : target.id}`;
        input.id = id; input.setAttribute('aria-label', block.label); input.value = preview ? block.text : drafts.get(key) ?? record.data[block.id] ?? block.text;
        const state = node('span', 'Saved', 'creator-save-state'); state.setAttribute('role', 'status');
        const save = button('Save', async () => {
          if (preview) { state.textContent = 'Preview only · nothing saved to your panels.'; return; }
          const value = input.value;
          if (await mutate({ action: 'data', id: record.id, hash: record.activeHash, data: { ...record.data, [block.id]: value } })) { if (drafts.get(key) === value) drafts.delete(key); renderSlots(); }
        });
        input.maxLength = 16000; input.addEventListener('input', () => { if (!preview) drafts.set(key, input.value); state.textContent = 'Unsaved changes'; });
        if (drafts.has(key) && !preview) state.textContent = 'Unsaved changes';
        area.append(input, save, state);
      }
      if (block.type === 'checklist') {
        block.items.forEach((item, index) => {
          const label = node('label', undefined, 'creator-check'), input = node('input'); input.type = 'checkbox'; input.checked = Boolean(record.data[block.id]?.[index]);
          input.addEventListener('change', async () => {
            if (preview) return;
            const values = block.items.map((_, i) => i === index ? input.checked : Boolean(record.data[block.id]?.[i]));
            const ok = await mutate({ action: 'data', id: record.id, hash: record.activeHash, data: { ...record.data, [block.id]: values } });
            if (!ok) input.checked = !input.checked;
          });
          label.append(input, node('span', item, '', true)); area.append(label);
        });
      }
      if (block.type === 'timer') renderTimer(area,record,block,preview);
      if (['calculator','converter','counter','table','form'].includes(block.type)) renderUtility(area,record,block,preview);
      card.append(area);
    }
    target.append(card); updateTimers();
  }
  async function saveBlock(record,block,value,preview) {
    if(preview) {record.data[block.id]=value;return true;}
    return mutate({action:'data',id:record.id,hash:record.activeHash,data:{...record.data,[block.id]:value}});
  }
  function renderTimer(area,record,block,preview) {
    const state=schema.timerState(record.data[block.id],block.minutes), running=state.deadline>Date.now();
    const output=node('output',undefined,'creator-timer');output.dataset.deadline=String(state.deadline||0);output.dataset.minutes=String(state.minutes);output.dataset.remaining=String(state.remainingSeconds);output.setAttribute('aria-label',block.label);output.setAttribute('role','timer');output.setAttribute('aria-live','off');
    const durationLabel=node('label','Focus duration (minutes)','creator-duration'), input=node('input');input.type='number';input.min='1';input.max='120';input.step='1';input.value=String(state.minutes);input.disabled=running;input.dataset.timerDuration='';durationLabel.append(input);
    const feedback=node('p',undefined,'creator-inline-status');feedback.setAttribute('role','status');feedback.dataset.timerFeedback='';
    const change=async value=>{if(await saveBlock(record,block,value,preview) && preview) {area.replaceChildren(node('h4',block.label,'',true));renderTimer(area,record,block,true);updateTimers();}};
    input.addEventListener('change',()=>{const minutes=Number(input.value);if(!Number.isInteger(minutes)||minutes<1||minutes>120){input.setAttribute('aria-invalid','true');feedback.textContent='Choose 1–120 minutes.';return;}void change({minutes,deadline:null,remainingSeconds:minutes*60});});
    const actions=node('div',undefined,'creator-actions');
    const start=button(state.remainingSeconds<state.minutes*60 && !state.deadline?'Resume':'Start',()=>{
      const remaining=state.deadline && state.deadline<=Date.now()?state.minutes*60:state.remainingSeconds;
      void change({...state,deadline:Date.now()+remaining*1000,remainingSeconds:remaining});
    }); start.disabled=running;start.dataset.timerStart='';
    const pause=button('Pause',()=>void change({...state,deadline:null,remainingSeconds:Math.max(0,Math.ceil((state.deadline-Date.now())/1000))}));pause.disabled=!running;pause.dataset.timerPause='';
    const reset=button('Reset',()=>void change({minutes:state.minutes,deadline:null,remainingSeconds:state.minutes*60}));
    actions.append(start,pause,reset);
    area.append(node('p','A personal countdown for your focus time. It does not control AI work; generation stops as soon as it finishes.'),durationLabel,output,actions,feedback,node('small','Change the duration while stopped. No alarm is guaranteed when the app is closed.'));
  }
  function renderUtility(area,record,block,preview) {
    if(block.type==='calculator') {
      const label=node('label','Expression'),input=node('input'); input.type='text';input.inputMode='decimal';input.maxLength=256;input.placeholder='(24 + 6) × 1.2';input.dir='ltr';label.append(input);
      const result=node('output','Enter an expression','creator-calculator-result');result.setAttribute('aria-live','polite');
      const calculate=()=>{try{result.textContent=String(schema.calculate(input.value));input.removeAttribute('aria-invalid');}catch(e){result.textContent=e.message;input.setAttribute('aria-invalid','true');}};
      input.addEventListener('keydown',e=>{if(e.key==='Enter'){e.preventDefault();calculate();}});
      const keys=node('div',undefined,'creator-keypad');
      for(const value of ['7','8','9','÷','4','5','6','×','1','2','3','−','0','.','(',')','C','⌫','=','+']) keys.append(button(value,()=>{
        if(value==='=')return calculate(); if(value==='C')input.value='';else if(value==='⌫')input.value=input.value.slice(0,-1);else input.value+=value;
        input.focus({preventScroll:true});input.setSelectionRange(input.value.length,input.value.length);
      }));
      for(const key of keys.children){const names={'C':'Clear expression','⌫':'Delete last character','=':'Calculate','%':'Remainder'};key.title=names[key.textContent]||`Enter ${key.textContent}`;if(names[key.textContent])key.setAttribute('aria-label',names[key.textContent]);}
      area.append(label,result,keys,node('small','Runs instantly on this device. Supports + − × ÷, %, powers (^), parentheses, pi, sqrt, abs, round, min and max. % means remainder.'));
    }
    if(block.type==='converter') {
      const sets={Length:{m:1,cm:.01,mm:.001,km:1000,in:.0254,ft:.3048,mi:1609.344},Mass:{kg:1,g:.001,lb:.45359237,oz:.028349523125},Temperature:{'°C':1,'°F':1,K:1}};
      const make=(label,control)=>{const n=node('label',label);n.append(control);return n;};
      const category=node('select'),from=node('select'),to=node('select'),input=node('input'),output=node('output',undefined,'creator-calculator-result');input.type='number';input.step='any';input.value='1';output.setAttribute('aria-live','polite');
      for(const key of Object.keys(sets)){const opt=node('option',key);opt.value=key;category.append(opt);}
      function convert(){const v=Number(input.value);if(input.value===''||!Number.isFinite(v)){output.textContent='Enter a number.';return;}let result;
        if(category.value==='Temperature'){const c=from.value==='°F'?(v-32)*5/9:from.value==='K'?v-273.15:v;result=to.value==='°F'?c*9/5+32:to.value==='K'?c+273.15:c;}
        else result=v*sets[category.value][from.value]/sets[category.value][to.value];
        output.textContent=Number(result.toPrecision(10))+' '+to.value;
      }
      function options(){from.replaceChildren();to.replaceChildren();for(const unit of Object.keys(sets[category.value]))for(const select of [from,to]){const opt=node('option',unit);opt.value=unit;select.append(opt);}to.selectedIndex=1;convert();}
      category.addEventListener('change',options);for(const n of [from,to,input])n.addEventListener('input',convert);options();
      area.append(make('Category',category),make('Value',input),make('From',from),make('To',to),output,node('small','Local length, mass and temperature conversion. No model call.'));
    }
    if(block.type==='counter') {
      const value=record.data[block.id]??block.initial,output=node('output',String(value),'creator-timer');output.setAttribute('aria-live','polite');
      const change=async next=>{const v=Number(Math.max(block.min,Math.min(block.max,next)).toFixed(6));if(await saveBlock(record,block,v,preview) && preview){area.replaceChildren(node('h4',block.label,'',true));renderUtility(area,record,block,true);}};
      const actions=node('div',undefined,'creator-actions'),minus=button('−',()=>change(value-block.step)),plus=button('+',()=>change(value+block.step));minus.setAttribute('aria-label','Decrease '+block.label);plus.setAttribute('aria-label','Increase '+block.label);minus.disabled=value<=block.min;plus.disabled=value>=block.max;
      actions.append(minus,plus,button('Reset',()=>change(block.initial)));area.append(output,actions,node('small',`Range ${block.min}–${block.max} · step ${block.step}`));
    }
    if(block.type==='table') {
      const wrap=node('div',undefined,'creator-table-scroll');wrap.tabIndex=0;wrap.setAttribute('role','region');wrap.setAttribute('aria-label',block.label+' table');const table=node('table'),caption=node('caption',block.label,'',true),head=node('thead'),tr=node('tr');for(const column of block.columns){const th=node('th',column,'',true);th.scope='col';tr.append(th);}head.append(tr);const body=node('tbody');for(const row of block.rows){const tr=node('tr');for(const value of row)tr.append(node('td',value,'',true));body.append(tr);}table.append(caption,head,body);wrap.append(table);area.append(wrap);
    }
    if(block.type==='form') {
      const key=fieldKey(record,block),values={...(preview?{}:drafts.get(key))||record.data[block.id]||{}},form=node('form');
      const feedback=node('span',!preview && drafts.has(key)?'Unsaved changes':'Saved','creator-save-state');feedback.setAttribute('role','status');
      for(const field of block.fields){const label=node('label',field.label,'',true),control=node(field.type==='select'?'select':'input');
        if(field.type==='select'){const empty=node('option','Choose…');empty.value='';control.append(empty);for(const choice of field.options){const option=node('option',choice,'',true);option.value=choice;control.append(option);}}
        else {control.type=field.type==='checkbox'?'checkbox':field.type==='number'?'number':'text';if(field.type==='text')control.maxLength=2000;if(field.type==='number'){control.step='any';control.min='-1000000000000';control.max='1000000000000';}}
        if(field.type==='checkbox'){control.checked=Boolean(values[field.id]);label.className='creator-check';}else control.value=values[field.id]??'';
        control.addEventListener('input',()=>{values[field.id]=field.type==='checkbox'?control.checked:field.type==='number' && control.value!==''?Number(control.value):control.value;if(!preview)drafts.set(key,{...values});feedback.textContent='Unsaved changes';});label.append(control);form.append(label);
      }
      const save=button('Save',async()=>{if(!form.reportValidity())return;if(preview){feedback.textContent='Preview only · nothing saved.';return;}const value={...values};if(await saveBlock(record,block,value,false)){drafts.delete(key);renderSlots();}});form.addEventListener('submit',e=>{e.preventDefault();save.click();});form.append(save,feedback);area.append(form,node('small','Saved locally to this panel. Does not submit to another service.'));
    }
  }
  function updateTimers() {
    root.clearTimeout(timer); timer = 0;
    let running = false;
    for (const output of doc.querySelectorAll('.creator-timer')) {
      const deadline = Number(output.dataset.deadline), seconds = deadline ? Math.max(0, Math.ceil((deadline - Date.now()) / 1000)) : Number(output.dataset.remaining ?? Number(output.dataset.minutes) * 60);
      output.textContent = deadline && !seconds ? 'Finished' : `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`;
      const block=output.closest('.creator-block'),active=deadline>Date.now();
      if(block?.querySelector('[data-timer-start]')){block.querySelector('[data-timer-start]').disabled=active;block.querySelector('[data-timer-pause]').disabled=!active;block.querySelector('[data-timer-duration]').disabled=active;if(deadline&&!seconds){block.querySelector('[data-timer-start]').textContent='Restart';block.querySelector('[data-timer-feedback]').textContent='Focus time complete.';}}
      if (active && output.getClientRects().length) running = true;
    }
    if (running && !doc.hidden) timer = root.setTimeout(updateTimers, 1000);
  }
  function syncTargetButtons(){
    $('creatorTargetManage').setAttribute('aria-pressed',String(managing));
    $('creatorTargetPanel').setAttribute('aria-pressed',String(!managing&&targetMode==='panel'));
    $('creatorTargetWorkspace').setAttribute('aria-pressed',String(!managing&&targetMode==='workspace'));
  }
  function setView(management){
    managing=management;$('creatorAuthor').hidden=managing;$('creatorSteps').hidden=managing;syncTargetButtons();
    $('creatorDialog').classList.toggle('creator-managing',managing);
  }
  function setTarget(mode,fill=true) {
    targetMode=mode;$('creatorNew').textContent=mode==='workspace'?'New design':'New feature';syncTargetButtons();
    $('workspaceDesignFields').hidden=mode!=='workspace';$('creatorPlacement').closest('label').hidden=mode==='workspace';$('creatorSample').closest('.creator-template-row').hidden=mode==='workspace';
    $('creatorRequestLabel').textContent=mode==='workspace'?'Describe your whole workspace':'Describe your feature';
    $('creatorCapabilities').textContent=mode==='workspace'?'Design the home screen, navigation order, sidebar sizes, content width, colors, typography and section visibility. Use the controls below or ask your selected model.':'Build calculators, converters, notes, checklists, timers, counters, forms and tables. Place them on the home screen, above chat or input, in either sidebar, or as full workspace pages.';
    if(fill&&mode==='workspace')root.SeneschalWorkspace?.fill();
  }
  function showPage(id) {
    const record=registry.extensions.find(item=>item.id===id&&item.enabled&&!version(item).manifest.workspace);if(!record)return;
    activePage=id;$('creatorWorkspacePageTitle').textContent=version(record).manifest.name;$('creatorWorkspacePageBody').replaceChildren();renderPanel($('creatorWorkspacePageBody'),record);
    $('creatorWorkspacePage').hidden=false;doc.querySelector('.conversation-content').classList.add('creator-page-open');
    for(const button of $('creatorWorkspaceNav').children)button.setAttribute('aria-pressed',String(button.dataset.panel===id));
    root.dispatchEvent(new CustomEvent('seneschal:layoutchange'));
  }
  function hidePage(){activePage='';$('creatorWorkspacePage').hidden=true;doc.querySelector('.conversation-content').classList.remove('creator-page-open');for(const button of $('creatorWorkspaceNav').children)button.setAttribute('aria-pressed','false');root.dispatchEvent(new CustomEvent('seneschal:layoutchange'));}
  function renderSlots() {
    const slots={left:$('creatorLeftPanelSlot'),right:$('creatorPanelSlot'),home:$('creatorHomeSlot'),chat:$('creatorChatSlot'),composer:$('creatorComposerSlot')};if(!slots.right)return;
    const expanded=new Map([...doc.querySelectorAll('.creator-installed-panel')].map(el=>[el.dataset.featureId,el.open]));
    const focused=doc.activeElement,focusID=focused?.id,selection=focused?.tagName==='TEXTAREA'?[focused.selectionStart,focused.selectionEnd]:null;
    for(const slot of Object.values(slots))slot?.replaceChildren();$('creatorWorkspaceNav').replaceChildren();
    const disabled=new URLSearchParams(root.location.search).get('extensions')==='off',enabled=disabled?[]:registry.extensions.filter(item=>item.enabled);
    const design=enabled.find(item=>version(item).manifest.workspace);root.SeneschalWorkspace?.profile(design?version(design).manifest.workspace:null);
    for(const record of enabled) {
      const manifest=version(record).manifest;if(manifest.workspace)continue;
      if(['page','toolbar'].includes(manifest.placement)) {const openButton=button(manifest.name,()=>showPage(record.id));openButton.dataset.noI18n='';openButton.dataset.panel=record.id;$('creatorWorkspaceNav').append(openButton);continue;}
      const details=node('details',undefined,'creator-installed-panel');details.dataset.featureId=record.id;details.open=expanded.get(record.id)??true;if(details.open)details.dataset.motionSkip='';details.append(node('summary',manifest.name,'',true),featureActions(record));
      const content=node('div');content.id='creator-slot-'+record.id;details.append(content);renderPanel(content,record);(slots[manifest.placement]||slots.right)?.append(details);
    }
    $('creatorPanelsSection').hidden=!slots.right.children.length;$('creatorLeftPanelsSection').hidden=!slots.left.children.length;$('creatorWorkspaceNav').hidden=!$('creatorWorkspaceNav').children.length;
    if(activePage){if(enabled.some(item=>item.id===activePage))showPage(activePage);else hidePage();}
    if($('creatorViewer').open){const record=enabled.find(item=>item.id===$('creatorViewer').dataset.extension);$('creatorViewerBody').replaceChildren();if(record)renderPanel($('creatorViewerBody'),record);else $('creatorViewer').close();}
    updateTimers();if(focusID){const input=$(focusID);input?.focus({preventScroll:true});if(input&&selection)input.setSelectionRange(...selection);}
  }
  function placementLabel(value){return ({left:'Left sidebar',right:'Right sidebar',home:'Home screen',chat:'Above messages',composer:'Above input',page:'Workspace page',toolbar:'Workspace navigation'})[value]||'Workspace';}
  function editFeature(id,trigger){if(busy){status('Finish or cancel the current operation first.',true);return;}const record=registry.extensions.find(item=>item.id===id);if(!record)return;if($('creatorViewer').open)$('creatorViewer').close();editingId=id;setDocument(version(record).manifest);authorDirty=false;draftMode();$('creatorRequest').value='';void open(trigger).then(()=>{$('creatorRequest').scrollIntoView({block:'nearest'});status('Describe the changes you want, or adjust the controls. Preview before updating.');});}
  function askDelete(id,trigger){
    if(busy)return;const record=registry.extensions.find(item=>item.id===id);if(!record)return;removingID=id;deleteReturnFocus=trigger||doc.activeElement;
    const design=Boolean(version(record).manifest.workspace);$('creatorDeleteTitle').textContent=design?'Delete workspace design?':'Delete feature?';$('creatorDeleteConfirm').textContent=design?'Delete design':'Delete feature';$('creatorDeleteName').textContent=version(record).manifest.name;$('creatorDeleteError').hidden=true;
    $('creatorDeleteExplanation').textContent=design?'This removes the saved design and its version history. If it is active, the standard workspace returns. Other features, chats and files stay intact.':'This removes the feature, its saved inputs and version history. Your chats, files and other features stay intact. To keep its data, choose Cancel and use Hide instead.';
    $('creatorDeleteDialog').showModal();$('creatorDeleteCancel').focus({preventScroll:true});
  }
  function featureActions(record){
    const actions=node('div',undefined,'feature-actions');actions.setAttribute('role','group');actions.setAttribute('aria-label','Manage '+version(record).manifest.name);
    for(const [label,action] of [['Edit',event=>editFeature(record.id,event.currentTarget)],['Hide',()=>mutate({action:'enabled',id:record.id,enabled:false})],['Delete',event=>askDelete(record.id,event.currentTarget)]]){const control=button(label,action);control.dataset.featureAction=record.id;control.id='feature-'+record.id+'-'+label.toLowerCase();control.setAttribute('aria-label',label+' '+version(record).manifest.name);if(label==='Delete')control.classList.add('creator-delete');actions.append(control);}return actions;
  }
  function renderInstalled() {
    const list=$('creatorInstalled');list.replaceChildren();const query=$('creatorFeatureSearch').value.trim().toLocaleLowerCase();let count=0;
    const features=registry.extensions.filter(item=>!version(item).manifest.workspace).length,designs=registry.extensions.length-features;
    $('homeFeaturesCount').textContent=registry.extensions.length?`${features} ${features===1?'feature':'features'} · ${designs} ${designs===1?'design':'designs'}`:'No features yet · try a template';
    for(const record of registry.extensions){const active=version(record),manifest=active.manifest,location=manifest.workspace?'Workspace design':placementLabel(manifest.placement);if(query&&![manifest.name,manifest.description,location,root.SeneschalI18n?.t(location)].join(' ').toLocaleLowerCase().includes(query))continue;count++;
      const row=node('article',undefined,'creator-installed');row.dataset.featureId=record.id;row.append(node('strong',manifest.name,'',true),node('small',`${record.enabled?'Active':'Hidden'} · ${location}`));
      const openButton=button('Open',()=>openPanel(record.id));openButton.disabled=!record.enabled;row.append(openButton);
      row.append(button('Edit',event=>editFeature(record.id,event.currentTarget)),button(record.enabled?'Hide':'Show',()=>mutate({action:'enabled',id:record.id,enabled:!record.enabled})));
      const remove=button('Delete',event=>askDelete(record.id,event.currentTarget));remove.className='creator-delete';row.append(remove);
      for(const control of row.querySelectorAll('button'))control.dataset.featureAction=record.id;
      if(record.versions.length>1){const select=node('select');select.setAttribute('aria-label',`Version of ${manifest.name}`);for(const [index,saved]of record.versions.entries()){const option=node('option',`Version ${index+1} · ${new Date(saved.createdAt).toLocaleString()}`);option.value=saved.hash;option.selected=saved.hash===record.activeHash;select.append(option);}row.append(select,button('Restore version',()=>{const message='Restore this checked version? Compatible saved inputs are kept.';if(select.value!==record.activeHash&&root.confirm(root.SeneschalI18n?.t(message)||message))void mutate({action:'restore',id:record.id,hash:select.value});}));}
      list.append(row);
    }
    if(!count){list.append(node('p',query?'No matching features. Clear the search to see all.':'No features yet. Try a template or describe what you want to add.'));if(query)list.append(button('Clear search',()=>{$('creatorFeatureSearch').value='';renderInstalled();}));}
  }
  function changeTarget(mode){
    if(mode===targetMode)return;
    let workspaceDraft=null;if(targetMode==='workspace')try{workspaceDraft=root.SeneschalWorkspace?.read();}catch{}
    const fields=targetMode==='workspace'?[...doc.querySelectorAll('[data-workspace-field],[data-workspace-section]')].map(input=>({key:input.dataset.workspaceField||input.dataset.workspaceSection,section:Boolean(input.dataset.workspaceSection),value:input.value,checked:input.checked})):[];
    authorDrafts.set(targetMode,{source:$('creatorSource').value,request:$('creatorRequest').value,placement:$('creatorPlacement').value,editingId,dirty:authorDirty,workspace:workspaceDraft,fields});
    const saved=authorDrafts.get(mode);setTarget(mode);invalidate();
    if(saved){editingId=saved.editingId;$('creatorSource').value=saved.source;$('creatorRequest').value=saved.request;$('creatorPlacement').value=saved.placement;if(saved.workspace)root.SeneschalWorkspace?.fill(saved.workspace);for(const field of saved.fields||[]){const input=doc.querySelector(`[data-workspace-${field.section?'section':'field'}="${field.key}"]`);if(input){input.value=field.value;input.checked=field.checked;}}authorDirty=saved.dirty;status('Your draft is kept. Preview it before installing.');}
    else{const design=mode==='workspace'&&registry.extensions.find(item=>item.enabled&&version(item).manifest.workspace);editingId=design?.id||'';$('creatorSource').value='';$('creatorRequest').value='';if(design)setDocument(version(design).manifest);authorDirty=false;status('');}draftMode();
  }
  function prepareFeature(){
    changeTarget('panel');
    if(editingId&&!authorDirty){editingId='';$('creatorSource').value='';$('creatorRequest').value='';invalidate();draftMode();}
    else if(authorDirty)status('Your draft is kept. Continue it, or choose New feature to start again.');
  }
  function openPanel(id) {
    const record = registry.extensions.find(item => item.id === id); if (!record) return;
    const manifest=version(record).manifest;if(manifest.workspace){editingId=record.id;setDocument(manifest);void open();return;}
    if(['page','toolbar'].includes(manifest.placement)){if($('creatorDialog').open)$('creatorDialog').close();showPage(id);return;}
    $('creatorViewer').dataset.extension = id; $('creatorViewerBody').replaceChildren(); renderPanel($('creatorViewerBody'), record);
    if (!$('creatorViewer').open) $('creatorViewer').showModal(); updateTimers();
  }
  async function generate() {
    if (busy) return;
    const description = $('creatorRequest').value.trim(); if (!description) { $('creatorRequest').focus(); status('Describe the panel you want first.', true); return; }
    if (!host.generate) { status('Creator is waiting for the workspace to connect.', true); return; }
    let current; if(editingId)try { current = readDocument(); } catch {}
    const requestedTarget=targetMode;controller = new AbortController(); invalidate(); setBusy(true); status('Creating…'); let created = false;
    try {
      const manifest = await host.generate({ request: description, current, target:targetMode, modelValue: $('creatorModel').value, signal: controller.signal, onProgress: message => status(message) });
      const draft=schema.validate(manifest);if(Boolean(draft.workspace)!==(requestedTarget==='workspace'))throw Error('The model returned the wrong kind of design. Nothing was installed. Try again or use the workspace controls.');if(editingId && draft.id!==editingId)throw Error('The model changed the panel id. Nothing was installed. Use New panel if you want a separate tool.');
      setDocument(draft); created = true; status('Draft created. Validate the preview before installing.');
    } catch (error) { status(error.name === 'AbortError' ? 'Generation cancelled. Nothing was installed.' : error.message, error.name !== 'AbortError'); }
    finally { controller = null; setBusy(false); }
    if (created && $('creatorDialog').open) await validate();
  }
  async function open(trigger, description, management=false) {
    const dialog=$('creatorDialog'),menu=$('workspaceToolsPanel'),menuOpen=menu?.matches(':popover-open');
    if(!dialog.open)returnFocus=menuOpen&&menu.contains(trigger||doc.activeElement)?$('workspaceToolsButton'):trigger||doc.activeElement;
    if(menuOpen)menu.hidePopover();
    setView(management);$('creatorRemoteHint').hidden = !remote();
    if (typeof description === 'string') $('creatorRequest').value = description;
    if (!dialog.open) dialog.showModal();
    dialog.querySelector('.creator-body').scrollTop=0;
    (management?$('creatorFeatureSearch'):$('creatorRequest')).focus({preventScroll:true});
    draftMode(); modelsChanged(); await refresh();
  }
  async function manage(trigger){await open(trigger,undefined,true);}
  function close() { controller?.abort(); $('creatorDialog').close(); returnFocus?.focus?.({ preventScroll: true }); }
  function init() {
    if (!$('creatorDialog') || !schema) return;
    $('creatorOpen').addEventListener('click', event => manage(event.currentTarget)); $('creatorManage').addEventListener('click', event => manage(event.currentTarget));
    $('creatorClose').addEventListener('click', close); $('creatorDialog').addEventListener('cancel', event => { event.preventDefault(); close(); });
    $('creatorGenerate').addEventListener('click', generate); $('creatorCancel').addEventListener('click', () => controller?.abort());
    $('creatorSample').addEventListener('click', async () => { editingId='';draftMode();setDocument(schema.templates[$('creatorTemplate').value] || schema.sample); await validate(); });
    $('creatorNew').addEventListener('click',()=>{editingId='';authorDirty=false;draftMode();$('creatorRequest').value='';$('creatorSource').value='';invalidate();status('Describe a new panel, or choose a template. Existing panels stay as they are.');$('creatorRequest').focus();});
    $('creatorModelSearch').addEventListener('input',modelsChanged);$('creatorModelSearchClear').addEventListener('click',()=>{$('creatorModelSearch').value='';modelsChanged();$('creatorModelSearch').focus();});$('creatorFeatureSearch').addEventListener('input',renderInstalled);
    $('creatorModel').addEventListener('change',()=>{modelPreference=$('creatorModel').value;try{localStorage.setItem('seneschal-creator-model',modelPreference);}catch{}modelsChanged();});
    $('creatorPlacement').addEventListener('change',invalidate);
    $('creatorRequest').addEventListener('input',()=>{authorDirty=true;if(checked){invalidate();status('Your request changed. Create a fresh preview before installing.');}});
    $('creatorTargetManage').addEventListener('click',()=>{setView(true);$('creatorDialog').querySelector('.creator-body').scrollTop=0;});
    $('creatorTargetPanel').addEventListener('click',()=>{if(managing)prepareFeature();else changeTarget('panel');setView(false);});
    $('creatorTargetWorkspace').addEventListener('click',()=>{changeTarget('workspace');setView(false);});
    $('workspaceReview').addEventListener('click',async()=>{if(busy)return;try{let previous;try{previous=readDocument();}catch{}const config=root.SeneschalWorkspace.read();setDocument({schemaVersion:1,id:editingId||'my-workspace',name:editingId&&previous?.workspace?previous.name:'My workspace',description:'A personal design for the whole Seneschal workspace.',blocks:[],workspace:config});await validate();}catch(error){status(error.message,true);}});
    for(const type of ['input','change'])$('workspaceDesignFields').addEventListener(type,()=>{authorDirty=true;if(checked)invalidate();});
    root.addEventListener('seneschal:workspace-edit',()=>{authorDirty=true;if(checked)invalidate();});
    $('creatorWorkspaceBack').addEventListener('click',hidePage);
    $('creatorWorkspaceEdit').addEventListener('click',event=>editFeature(activePage,event.currentTarget));$('creatorWorkspaceDelete').addEventListener('click',event=>askDelete(activePage,event.currentTarget));
    $('creatorViewerEdit').addEventListener('click',event=>editFeature($('creatorViewer').dataset.extension,event.currentTarget));$('creatorViewerDelete').addEventListener('click',event=>askDelete($('creatorViewer').dataset.extension,event.currentTarget));
    $('creatorDeleteCancel').addEventListener('click',()=>$('creatorDeleteDialog').close());$('creatorDeleteDialog').addEventListener('cancel',event=>{if(busy)event.preventDefault();});
    $('creatorDeleteDialog').addEventListener('close',()=>{const fallback=$('creatorDialog').open?$('creatorFeatureSearch'):$('creatorWorkspacePage').hidden?$('homeCreator'):$('creatorWorkspaceBack');(deleteReturnFocus?.isConnected&&deleteReturnFocus.getClientRects().length?deleteReturnFocus:fallback)?.focus({preventScroll:true});removingID='';});
    $('creatorDeleteConfirm').addEventListener('click',async()=>{if(!removingID||busy)return;const id=removingID,isDesign=Boolean(registry.extensions.find(item=>item.id===id)?.versions.some(item=>item.manifest.workspace));if(await mutate({action:'remove',id})){for(const key of drafts.keys())if(key.startsWith(id+':'))drafts.delete(key);if(isDesign)root.SeneschalWorkspace?.undo();if(editingId===id){editingId='';authorDirty=false;$('creatorSource').value='';$('creatorRequest').value='';invalidate();draftMode();}for(const [mode,draft]of authorDrafts)if(draft.editingId===id)authorDrafts.delete(mode);$('creatorDeleteDialog').close();status('Deleted. Your other features and chats are unchanged.');}else{$('creatorDeleteError').textContent=$('creatorStatus').textContent||'Could not delete. Refresh the list and try again.';$('creatorDeleteError').hidden=false;}});
    root.SeneschalWorkspace?.configure({save:()=>{$('creatorInstall').click();},reset:async()=>{if(controller)controller.abort();const expires=Date.now()+5000;while(busy&&Date.now()<expires)await new Promise(r=>setTimeout(r,50));const active=registry.extensions.find(item=>item.enabled&&version(item).manifest.workspace);if(active)await mutate({action:'enabled',id:active.id,enabled:false});}});
    $('creatorGuide').addEventListener('click' ,()=>root.SeneschalGuide?.open('creator'));
    root.addEventListener('seneschal:modelschange',modelsChanged);
    $('creatorValidate').addEventListener('click', validate); $('creatorSource').addEventListener('input',()=>{authorDirty=true;invalidate();});
    $('creatorInstall').addEventListener('click', async () => {
      if (!checked) return;
      let manifest; try { manifest = readDocument(); } catch (error) { status(error.message, true); return; }
      if (JSON.stringify(manifest) !== JSON.stringify(checked.manifest)) { invalidate(); status('The draft changed. Validate it again before installing.', true); return; }
      if (await mutate({ action: 'install', id: manifest.id, manifest, hash: checked.hash })) { editingId=manifest.id;authorDirty=false;checked=null;$('creatorInstall').disabled=true;draftMode();root.SeneschalWorkspace?.undo();status('Installed and active. Your workspace has been updated.');if(['left','right'].includes(manifest.placement||'right')&&!manifest.workspace)host.revealPanels?.(manifest.placement || 'right');if(['page','toolbar'].includes(manifest.placement))showPage(manifest.id); }
    });
    $('creatorRefresh').addEventListener('click', refresh);
    $('creatorViewerClose').addEventListener('click', () => $('creatorViewer').close());
    $('creatorViewer').addEventListener('close', () => { updateTimers(); });
    doc.addEventListener('visibilitychange',()=>{updateTimers();scheduleSync();}); root.addEventListener('pagehide', () => { controller?.abort(); root.clearTimeout(timer);root.clearTimeout(syncTimer); });
    root.addEventListener('seneschal:languagechange', renderInstalled);
    void refresh();scheduleSync();
  }
  root.SeneschalCreator = { configure(options) { host = options; modelsChanged(); }, open, async create(trigger){await open(trigger);if(!$('creatorDialog').open)return;prepareFeature();$('creatorRequest').focus({preventScroll:true});},manage, refresh, openPanel, closeForPreview(){ $('creatorDialog').close(); } };
  if (doc.readyState === 'loading') doc.addEventListener('DOMContentLoaded', init, { once: true }); else init();
})(window);
