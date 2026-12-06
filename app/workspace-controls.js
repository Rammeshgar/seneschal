/* Device-local panel sizing and bounded surface motion. No model calls. */
(function (root) {
  'use strict';
  const doc=root.document,$=id=>doc.getElementById(id),key='seneschal-panel-widths.v1';
  const sides={left:{panel:'.sidebar',minimum:220,maximum:380,base:'--sidebar'},right:{panel:'#inspector',minimum:260,maximum:440,base:'--inspector'}};
  let widths={},drag=null,frame=0,resizeFrame=0;
  try {const saved=JSON.parse(root.localStorage.getItem(key)||'{}');for(const side of Object.keys(sides))if(Number.isFinite(saved?.[side]))widths[side]=Math.max(sides[side].minimum,Math.min(sides[side].maximum,saved[side]));}catch{}
  const clamp=(n,a,b)=>Math.max(a,Math.min(b,n));
  function limits(side) {const s=sides[side],drawer=root.innerWidth<=(side==='left'?680:1120);return [s.minimum,Math.max(s.minimum,Math.min(s.maximum,drawer?root.innerWidth-28:root.innerWidth*(side==='left'?.28:.31)))];}
  function base(side) {return parseFloat(root.getComputedStyle(doc.documentElement).getPropertyValue(sides[side].base))||(side==='left'?248:294);}
  function value(side) {const [min,max]=limits(side);return Math.round(clamp(widths[side]??base(side),min,max));}
  function save(){try{root.localStorage.setItem(key,JSON.stringify(widths));$('panelSizesStatus').textContent='Saved on this device.';}catch{$('panelSizesStatus').textContent='Applied for now. This browser could not save the sizes.';}}
  function apply() {
    const dimensions=Object.keys(sides).map(side=>({side,width:value(side),bounds:limits(side)}));
    for(const {side,width,bounds:[min,max]} of dimensions) {
      const slider=$(side+'PanelWidth'),handle=$(side+'PanelResize');
      // The authored width stays separate, so saved workspace designs remain intact.
      if(widths[side]!==undefined)doc.documentElement.style.setProperty('--panel-'+side+'-width',width+'px');else doc.documentElement.style.removeProperty('--panel-'+side+'-width');
      if(slider){slider.min=min;slider.max=Math.floor(max);slider.value=width;$(side+'PanelWidthValue').textContent=width+' px';}
      if(handle){handle.setAttribute('aria-valuemin',min);handle.setAttribute('aria-valuemax',Math.floor(max));handle.setAttribute('aria-valuenow',width);handle.setAttribute('aria-valuetext',width+' pixels');}
    }
  }
  function set(side,width,persist=true){const [min,max]=limits(side);widths[side]=Math.round(clamp(width,min,max));apply();if(persist)save();}
  function changed(){root.dispatchEvent(new CustomEvent('seneschal:layoutchange'));}
  function reset(side){if(side)delete widths[side];else widths={};apply();save();changed();}
  function finish(cancel=false){
    if(!drag)return;const previous=drag;drag=null;root.cancelAnimationFrame(frame);frame=0;
    if(cancel){if(previous.saved===undefined)delete widths[previous.side];else widths[previous.side]=previous.saved;apply();}else{set(previous.side,previous.next,false);save();}
    doc.documentElement.classList.remove('panel-resizing');if(previous.handle.hasPointerCapture(previous.pointer))previous.handle.releasePointerCapture(previous.pointer);changed();
  }
  function start(side,event){
    if(event.button!==0||drag)return;const handle=event.currentTarget,rect=doc.querySelector(sides[side].panel).getBoundingClientRect(),[min,max]=limits(side);
    event.preventDefault();drag={side,handle,pointer:event.pointerId,x:event.clientX,start:rect.width,next:rect.width,saved:widths[side],sign:side==='left'?1:-1,min,max};
    handle.focus({preventScroll:true});handle.setPointerCapture(event.pointerId);doc.documentElement.classList.add('panel-resizing');
  }
  function initSizing(){
    for(const side of Object.keys(sides)){
      const panel=doc.querySelector(sides[side].panel);if(!panel)continue;
      panel.id ||= side+'WorkspaceSidebar';const handle=doc.createElement('button');handle.type='button';handle.id=side+'PanelResize';handle.className='panel-resize-handle panel-resize-'+side;
      handle.setAttribute('role','separator');handle.setAttribute('aria-orientation','vertical');handle.setAttribute('aria-label','Resize '+side+' sidebar');handle.setAttribute('aria-controls',panel.id);handle.title='Drag to resize. Arrow keys resize; Home or double-click resets.';panel.append(handle);
      handle.addEventListener('pointerdown',event=>start(side,event));
      handle.addEventListener('pointermove',event=>{if(!drag||drag.pointer!==event.pointerId)return;drag.next=clamp(drag.start+(event.clientX-drag.x)*drag.sign,drag.min,drag.max);if(!frame)frame=root.requestAnimationFrame(()=>{frame=0;if(drag)set(drag.side,drag.next,false);});});
      handle.addEventListener('pointerup',event=>{if(drag?.pointer===event.pointerId)finish();});handle.addEventListener('pointercancel',event=>{if(drag?.pointer===event.pointerId)finish(true);});handle.addEventListener('lostpointercapture',()=>finish(true));
      handle.addEventListener('dblclick',()=>reset(side));
      handle.addEventListener('keydown',event=>{if(event.key==='Escape'&&drag){event.preventDefault();finish(true);return;}if(event.key==='Home'){event.preventDefault();reset(side);}else if(['ArrowLeft','ArrowRight'].includes(event.key)){event.preventDefault();const step=(event.shiftKey?32:8)*(event.key==='ArrowRight'?1:-1)*(side==='left'?1:-1);set(side,value(side)+step);changed();}});
      $(side+'PanelWidth')?.addEventListener('input',event=>{set(side,Number(event.target.value));changed();});
    }
    $('panelSizesOpen')?.addEventListener('click',()=>{const menu=$('workspaceToolsPanel');if(menu?.matches(':popover-open'))menu.hidePopover();apply();$('panelSizesStatus').textContent='';$('panelSizesDialog').showModal();$('leftPanelWidth').focus({preventScroll:true});});
    $('panelSizesClose')?.addEventListener('click',()=>$('panelSizesDialog').close());$('panelSizesReset')?.addEventListener('click',()=>reset());
    doc.addEventListener('keydown',event=>{if(event.key==='Escape'&&drag){event.preventDefault();event.stopPropagation();finish(true);}},true);
    root.addEventListener('resize',()=>{finish(true);if(!resizeFrame)resizeFrame=root.requestAnimationFrame(()=>{resizeFrame=0;apply();});});
    root.addEventListener('seneschal:layoutreset',()=>reset());
    root.addEventListener('seneschal:layoutchange',apply);apply();
  }
  const playing=new Map(),reduced=root.matchMedia('(prefers-reduced-motion: reduce)');
  function stopMotion(){for(const [node,animation]of playing){animation.cancel();node.removeAttribute('data-ui-revealing');}playing.clear();}
  function reveal(node,kind='panel'){
    if(!node?.animate||node.closest('dialog:not([open]),[hidden]')||doc.hidden||reduced.matches||doc.documentElement.classList.contains('theme-changing'))return;
    playing.get(node)?.cancel();if(playing.size>12)return;
    const large=node.id==='aresStage'||node.id==='atmospherePreview',page=kind==='page';
    const animation=node.animate([{opacity:0,translate:large?'0 0':page?'12px 0':'0 10px',scale:large?'1':'.99'},{opacity:1,translate:'0 0',scale:'1'}],{duration:kind==='section'?220:kind==='popover'?260:360,easing:'cubic-bezier(.16,1,.3,1)'});
    playing.set(node,animation);node.setAttribute('data-ui-revealing','');
    const clear=()=>{if(playing.get(node)===animation){playing.delete(node);node.removeAttribute('data-ui-revealing');}};animation.onfinish=clear;animation.oncancel=clear;
  }
  function initMotion(){
    doc.addEventListener('toggle',event=>{const el=event.target;if(event.newState!=='open')return;if(el.matches('dialog,[popover]'))reveal(el,el.hasAttribute('popover')?'popover':'panel');else if(el.matches('details')){if(el.hasAttribute('data-motion-skip')){el.removeAttribute('data-motion-skip');return;}for(const child of [...el.children].filter(n=>n.tagName!=='SUMMARY').slice(0,4))reveal(child,'section');}},true);
    new root.MutationObserver(records=>{for(const r of records){const el=r.target;if(r.attributeName==='hidden'&&!el.hidden&&el.matches('#welcomeView,.creator-workspace-page,.model-picker-menu,.studio-panel,.activity-panel,[role=tabpanel],.inspector-section-body'))reveal(el,'page');if(r.attributeName==='class'&&el.matches('.studio-panel')&&el.classList.contains('active')&&!(r.oldValue||'').split(' ').includes('active'))reveal(el,'page');if(r.attributeName==='class'&&el.matches('.inspector-block,.rail-section')&&!el.classList.contains('collapsed')&&(r.oldValue||'').split(' ').includes('collapsed'))for(const child of [...el.children].filter(n=>!n.matches('.block-title,.rail-heading,.pulse-summary')).slice(0,4))reveal(child,'section');if(r.attributeName==='class'&&el.matches('.sidebar,.inspector')&&el.classList.contains('open'))reveal(el.querySelector('.side-scroll,.inspector-scroll'),'section');}}).observe(doc.body,{subtree:true,attributes:true,attributeFilter:['hidden','class'],attributeOldValue:true});
    doc.addEventListener('click',event=>{const tab=event.target.closest?.('[role=tab][aria-controls]');if(tab)root.queueMicrotask(()=>{const panel=$(tab.getAttribute('aria-controls'));if(panel&&!panel.hidden)reveal(panel,'page');});});
    root.addEventListener('seneschal:surface-open',event=>reveal(event.detail?.element,event.detail?.kind||'page'));
    reduced.addEventListener('change',()=>{if(reduced.matches)stopMotion();});doc.addEventListener('visibilitychange',()=>{if(doc.hidden)stopMotion();});root.addEventListener('pagehide',()=>{finish(true);stopMotion();root.cancelAnimationFrame(resizeFrame);});
  }
  function positionQuickMenu(){
    const panel=$('workspaceQuickPanel');if(!panel?.matches(':popover-open'))return;
    const rect=$('workspaceQuickButton').getBoundingClientRect(),width=panel.offsetWidth,height=panel.offsetHeight,margin=12;
    if(doc.body.classList.contains('phone-chat')){
      panel.style.left='';
      panel.style.insetInlineStart='auto';panel.style.insetInlineEnd=margin+'px';panel.style.top=(rect.bottom+8)+'px';
      panel.style.maxHeight=Math.max(68,root.innerHeight-rect.bottom-20)+'px';return;
    }
    panel.style.insetInlineStart='';panel.style.insetInlineEnd='';panel.style.maxHeight='';
    const left=clamp(rect.right-width,margin,Math.max(margin,root.innerWidth-width-margin)),preferred=rect.top-height-8,top=preferred>=margin?preferred:clamp(rect.bottom+8,margin,Math.max(margin,root.innerHeight-height-margin));
    panel.style.left=left+'px';panel.style.top=top+'px';
  }
  function action(kind,trigger){
    const panel=$('workspaceQuickPanel'),fromMenu=panel?.matches(':popover-open');if(fromMenu){panel.hidePopover();trigger=$('workspaceQuickButton');}trigger?.focus({preventScroll:true});
    if(kind==='creator')void root.SeneschalCreator?.manage(trigger);
    else if(kind==='access')$('openApprovalButton').click();
    else if(kind==='guide')root.SeneschalGuide?.open();
  }
  function initQuickMenu(){
    const trigger=$('workspaceQuickButton'),panel=$('workspaceQuickPanel');if(!trigger||!panel)return;
    trigger.setAttribute('aria-label','Workspace menu');panel.addEventListener('toggle',event=>{const open=event.newState==='open';trigger.setAttribute('aria-expanded',String(open));if(open){root.SeneschalFeatureHelp?.hide?.();positionQuickMenu();$('workspaceCreator').focus({preventScroll:true});}});
    $('workspaceQuickClose').addEventListener('click',()=>{panel.hidePopover();trigger.focus({preventScroll:true});});
    for(const [id,kind]of [['workspaceCreator','creator'],['workspaceManageAccess','access'],['workspaceQuickGuide','guide'],['homeCreator','creator'],['homeManageAccess','access']])$(id)?.addEventListener('click',event=>action(kind,event.currentTarget));
    root.addEventListener('resize',()=>{if(panel.matches(':popover-open'))panel.hidePopover();});
  }
  const isPersian=()=>doc.documentElement.lang==='fa';
  const localized=(english,persian)=>isPersian()?persian:english;
  function initSessionHeader(){
    const header=$('sessionHeader'),button=$('sessionHeaderToggle'),details=$('sessionHeaderDetails');
    if(!header||!button||!details)return;
    const storageKey='seneschal-chat-header-collapsed.v1';let collapsed=false;
    try{collapsed=root.localStorage.getItem(storageKey)==='1';}catch{}
    function render(){
      header.classList.toggle('is-compact',collapsed);details.hidden=collapsed&&!doc.body.classList.contains('phone-chat');
      button.setAttribute('aria-expanded',String(!collapsed));
      const label=collapsed?localized('Restore chat header','باز کردن سربرگ گفتگو'):localized('Minimize chat header','جمع کردن سربرگ گفتگو');
      button.setAttribute('aria-label',label);
      button.title=collapsed?localized('Restore the chat header and conversation actions.','سربرگ گفتگو و دکمه‌های گفتگو را باز کنید.'):localized('Minimize chat header; keep the conversation title, status and Stop control visible.','سربرگ گفتگو را جمع کنید؛ نام گفتگو، وضعیت و دکمهٔ توقف نمایان می‌مانند.');
    }
    button.addEventListener('click',()=>{collapsed=!collapsed;render();try{root.localStorage.setItem(storageKey,collapsed?'1':'0');}catch{}changed();});
    root.addEventListener('seneschal:languagechange',render);root.addEventListener('seneschal:phone-layout',render);render();
  }
  // This is a separate, user-enabled Windows window. Only recognized status,
  // motion preference, language and this page's transient focus are sent to
  // the existing PC-local host. Focus is not the same as the saved opt-in.
  function initDesktopCompanion(){
    const button=$('aresDesktopPresence'),menu=$('aresDesktopPresenceMenu'),hint=$('aresDesktopPresenceHint');
    if(!button||!menu||!hint)return;
    const local=root.location.protocol==='http:'&&root.location.hostname==='127.0.0.1'&&!doc.body.classList.contains('remote-client');
    if(!local)return;
    const controls=[button,menu], valid=new Set(['idle','working','reading','researching','building','planning','using-tools','tool-finished','awaiting-approval','awaiting-answer','turn-ended','error','retrying','reconnecting','listening','speaking','preparing-voice','transcribing','ready','mic-muted','thinking']);
    const reduced=root.matchMedia('(prefers-reduced-motion: reduce)');
    // A random page-lifetime identifier distinguishes overlapping local tabs;
    // it is not a user identifier and is never persisted. Focus versions make
    // an unloading page's final false update win over reordered requests.
    let clientId;
    try { clientId=root.crypto.randomUUID().replace(/-/g,''); }
    catch { clientId=Array.from({length:32},()=>Math.floor(Math.random()*16).toString(16)).join(''); }
    let focusVersion=0,departing=false,resumeAttempted=false,confirmationTimer=null,lastReportedFocus=null;
    let supported=null,enabled=false,active=false,restorePending=false,visible=null,busy=false,pending=false,message='',reachable=true,operation='';
    for(const control of controls)control.hidden=false;
    hint.hidden=false;
    const descriptions={
      ready:()=>localized('Desktop companion is off. Enable it to show the animated mascot when you minimize or switch away from Seneschal. It hides while you use the workspace.','همراه رومیزی خاموش است. آن را روشن کنید تا هنگام کوچک کردن سنشال یا رفتن به برنامه‌ای دیگر نمایان شود. هنگام استفاده از سنشال پنهان می‌ماند.'),
      visible:()=>localized('Desktop companion is on and its Windows window is visible. It hides while you use Seneschal. Click again to turn it off.','همراه رومیزی روشن و پنجرهٔ ویندوز آن نمایان است. هنگام استفاده از سنشال پنهان می‌شود. برای خاموش کردن دوباره کلیک کنید.'),
      hidden:()=>localized('Desktop companion is on but its Windows window is hidden. It appears when you minimize or switch away from Seneschal. Click again to turn it off.','همراه رومیزی روشن است اما پنجرهٔ ویندوز آن پنهان است. هنگام کوچک کردن سنشال یا رفتن به برنامه‌ای دیگر نمایان می‌شود. برای خاموش کردن دوباره کلیک کنید.'),
      uncertain:()=>localized('Desktop companion is on. Its Windows window visibility has not been confirmed yet. Click again to turn it off.','همراه رومیزی روشن است. نمایان بودن پنجرهٔ ویندوز هنوز تأیید نشده است. برای خاموش کردن دوباره کلیک کنید.'),
      unavailable:()=>localized('Desktop companion is enabled, but its Windows window is not running. Turn it off and on to retry.','همراه رومیزی فعال است، اما پنجرهٔ ویندوز آن در حال اجرا نیست. برای تلاش دوباره آن را خاموش و روشن کنید.'),
      unsupported:()=>localized('The native desktop companion is not available on this PC.','همراه رومیزی بومی در این رایانه در دسترس نیست.'),
      checking:()=>localized('Checking desktop companion availability…','در حال بررسی دسترسی به همراه رومیزی…'),
      opening:()=>localized('Opening the Windows desktop mascot. This may take a few seconds.','در حال باز کردن همراه رومیزی ویندوز؛ ممکن است چند ثانیه طول بکشد.'),
      restoring:()=>localized('Restoring your enabled desktop companion after Seneschal restarted…','در حال بازیابی همراه رومیزی فعال پس از راه‌اندازی دوبارهٔ سنشال…'),
      closing:()=>localized('Closing the desktop companion…','در حال بستن همراه رومیزی…'),
      failure:()=>localized('Could not confirm the desktop companion. Click again to retry.','وضعیت همراه رومیزی تأیید نشد. برای تلاش دوباره کلیک کنید.'),
      startFailed:()=>enabled?descriptions.unavailable():localized('The Windows mascot did not open. Click again to retry.','همراه ویندوز باز نشد. برای تلاش دوباره کلیک کنید.'),
      stopFailed:()=>localized('Could not close the desktop companion. Use its Close button or try again.','همراه رومیزی بسته نشد. از دکمهٔ بستن خود همراه استفاده کنید یا دوباره تلاش کنید.'),
      stopped:()=>localized('Desktop companion is off. You can turn it on again here.','همراه رومیزی خاموش است. می‌توانید دوباره از همین‌جا آن را روشن کنید.')
    };
    function displayState(){
      if(!reachable)return 'unknown';
      if(supported===null||operation==='start'||operation==='resume'||operation==='stop'||(restorePending&&!resumeAttempted))return 'pending';
      if(!supported)return 'unavailable';
      if(!enabled)return 'off';
      if(!active)return 'unavailable';
      return visible===true?'visible':visible===false?'hidden':'unknown';
    }
    function getDescription(){return (descriptions[operation==='start'?'opening':operation==='resume'?'restoring':operation==='stop'?'closing':message]||descriptions[!reachable?'failure':supported===null?'checking':!supported?'unsupported':restorePending&&!resumeAttempted?'restoring':!enabled?'ready':!active?'unavailable':visible===true?'visible':visible===false?'hidden':'uncertain'])();}
    function render(){
      const action=enabled?localized('Turn off desktop companion','خاموش کردن همراه رومیزی'):localized('Turn on desktop companion','روشن کردن همراه رومیزی');
      const detail=getDescription(),status=displayState();
      const label=button.querySelector('[data-desktop-label]');if(label)label.textContent=status==='pending'?localized('Desktop…','رومیزی…'):status==='unknown'?localized('Desktop status','وضعیت رومیزی'):status==='unavailable'?localized('Desktop issue','وضعیت رومیزی'):enabled?localized('Desktop on','رومیزی روشن'):localized('Desktop off','رومیزی خاموش');
      button.setAttribute('aria-label',localized('Desktop companion','همراه رومیزی'));
      menu.textContent=action;
      for(const control of controls){
        control.disabled=busy||(supported===false&&!enabled);
        control.setAttribute('aria-pressed',String(enabled));
        control.setAttribute('aria-busy',String(operation==='start'||operation==='resume'||operation==='stop'));
        control.dataset.desktopState=status;
        control.title=detail;
        if(!reachable)control.dataset.connection='unknown';else delete control.dataset.connection;
      }
      // Do not announce every heartbeat when nothing changed.
      if(hint.textContent!==detail)hint.textContent=detail;
    }
    function toast(){
      const region=$('toastRegion');if(!region)return;
      const item=doc.createElement('div');item.className='toast'+(!reachable||['startFailed','stopFailed'].includes(message)?' warn':'');item.textContent=getDescription();
      region.append(item);root.setTimeout(()=>item.remove(),5500);
    }
    function snapshot(value,focused=!departing&&!doc.hidden&&doc.hasFocus()){
      const current=value||root.SeneschalAres?.statusSnapshot?.();
      const choice=root.SeneschalAres?.motionStyle?.();
      const style=['expressive','professional','minimal'].includes(choice)?choice:'expressive';
      const state=valid.has(current?.state)?current.state:'reconnecting';
      const mouth=!departing&&state==='speaking'&&root.SeneschalNvidiaVoice?.desktopMouth?.();
      return {state,motion:style!=='minimal'&&!reduced.matches&&$('aresMotion')?.getAttribute('aria-pressed')!=='true',language:isPersian()?'fa':'en',style,workspaceFocused:Boolean(focused),clientId,focusVersion:++focusVersion,...(mouth?{mouth}:{})};
    }
    function clearVisibilityCheck(){if(confirmationTimer!==null){root.clearTimeout(confirmationTimer);confirmationTimer=null;}}
    function checkVisibilityOnce(){
      if(departing)return;
      clearVisibilityCheck();
      // The Windows helper applies focus on its own short poll. One delayed
      // read confirms the new visibility without waiting for the heartbeat.
      confirmationTimer=root.setTimeout(()=>{confirmationTimer=null;if(!departing&&active)void perform('status');},1000);
    }
    async function perform(action, value, announce=false){
      if(departing)return;
      if(busy){pending=true;return;}
      busy=true;operation=action;render();
      try{
        const body={action};
        if(action==='start'||action==='update'||action==='resume')Object.assign(body,snapshot(value));
        const response=await root.fetch('/workspace/desktop-companion',{method:'POST',credentials:'same-origin',headers:{'Content-Type':'application/json'},body:JSON.stringify(body),signal:AbortSignal.timeout(45000)});
        if(!response.ok)throw Error('Desktop companion unavailable');
        const result=await response.json();
        if(typeof result?.supported!=='boolean'||typeof result?.active!=='boolean'||typeof result?.enabled!=='boolean'||typeof result?.restorePending!=='boolean'||!(result.visible===null||typeof result.visible==='boolean'))throw Error('Invalid desktop companion status');
        supported=result.supported;active=result.active;enabled=result.enabled;restorePending=result.restorePending;visible=result.visible;reachable=true;
        if(typeof body.workspaceFocused==='boolean'){
          const changedFocus=lastReportedFocus!==body.workspaceFocused;lastReportedFocus=body.workspaceFocused;
          if(active&&(changedFocus||action==='start'||action==='resume'))checkVisibilityOnce();
        }
        if(!active)clearVisibilityCheck();
        if(!enabled)lastReportedFocus=null;
        if(!restorePending)resumeAttempted=false;
        message=(action==='start'||action==='resume')&&!active?'startFailed':action==='stop'&&enabled?'stopFailed':action==='stop'?'stopped':'';
      }catch{reachable=false;message=action==='start'||action==='resume'?'startFailed':action==='stop'?'stopFailed':'failure';}
      finally{
        busy=false;operation='';render();
        if(announce)toast();
        if(!departing&&reachable&&supported&&enabled&&restorePending&&!active&&!resumeAttempted){
          resumeAttempted=true;pending=false;void perform('resume');
        }else if(pending){pending=false;if(!departing&&(enabled||active))void perform('update');}
      }
    }
    async function toggle(){
      if(busy||(supported===false&&!enabled))return;
      if(!reachable||supported===null){await perform('status');if(!reachable||(supported!==true&&!enabled)||busy)return;}
      const action=enabled?'stop':'start';message='';await perform(action,undefined,true);
    }
    const heartbeat=()=>void perform(enabled||active?'update':'status');
    const statusChanged=event=>{if(enabled||active||busy)void perform('update',event.detail);};
    for(const control of controls)control.addEventListener('click',()=>void toggle());
    root.addEventListener('seneschal:companion-status',statusChanged);
    root.addEventListener('seneschal:companion-mouth',()=>{if(enabled||active)heartbeat();});
    root.addEventListener('seneschal:languagechange',()=>{render();if(enabled||active)heartbeat();});
    root.addEventListener('seneschal:companion-motion',()=>{if(enabled||active)heartbeat();});
    root.addEventListener('focus',heartbeat);
    root.addEventListener('blur',heartbeat);
    doc.addEventListener('visibilitychange',heartbeat);
    root.addEventListener('pagehide',()=>{
      departing=true;pending=false;clearVisibilityCheck();
      if(!enabled&&!active&&operation!=='start'&&operation!=='resume')return;
      // Keepalive releases the page's transient focus even when it closes mid-
      // request. This is still only an update, never opt-in or activation.
      void root.fetch('/workspace/desktop-companion',{method:'POST',credentials:'same-origin',headers:{'Content-Type':'application/json'},body:JSON.stringify({action:'update',...snapshot(undefined,false)}),keepalive:true}).catch(()=>{});
    });
    root.addEventListener('pageshow',()=>{if(departing){departing=false;heartbeat();}});
    reduced.addEventListener('change',()=>{if(enabled||active)heartbeat();});
    const motion=$('aresMotion');
    if(motion)new root.MutationObserver(()=>{if(enabled||active)heartbeat();}).observe(motion,{attributes:true,attributeFilter:['aria-pressed']});
    root.setInterval(heartbeat,25000);
    // Reattach to a running companion and report this page's focus immediately.
    // Only the host's confirmed prior opt-in may authorize a one-shot resume.
    // Native Close or a current startup failure never requests it again.
    render();void perform('status').then(()=>{if(!busy&&active)heartbeat();});
  }
  // Only ordinary panels opt in to backdrop dismissal. Critical decisions
  // never use this path, and normal panels use their existing Close/Cancel
  // action so dirty-state checks, return navigation and focus are preserved.
  const dismissibleDialogs=[
    ['#settingsDialog','button[value="cancel"]'],['#archivedSessionsDialog','button[value="cancel"]'],
    ['#chatGPTDialog','button[value="cancel"]'],['#providerDialog','#providerCancelButton','#providerConnectButton:disabled'],
    ['#instructionDialog','#closeInstructionsButton'],['#seneschalMemoryDialog','#memoryClose'],
    ['#creatorDialog','#creatorClose'],['#creatorViewer','#creatorViewerClose'],
    ['#guideDialog','#guideClose'],['#panelSizesDialog','#panelSizesClose'],
    ['#atmosphereDialog','#atmosphereClose'],['#atmospherePreview','#atmospherePreviewClose'],
    ['.maintenance-modal','#maintenanceClose','#checkAppUpdate:disabled,#checkEngineUpdate:disabled'],
    ['.phone-access-modal','#phoneAccessClose'],['.activity-workspace','[data-action="close"]'],
    ['#projectDialog',null],['#renameSessionDialog','#cancelSessionRename','#saveSessionTitleButton:disabled'],
    ['#renameProjectDialog','#cancelProjectRename'],['#moveSessionDialog','#cancelSessionMove','#confirmMoveSessionButton:disabled'],
    ['#messageEditDialog','#cancelMessageEditButton'],['#browserDialog',null],
    ['#vscodeDialog','#cancelVsCodeButton'],['#agentEditorDialog','#cancelAgentEditorButton'],
    ['#agentBoardDialog','#closeAgentBoardButton','#agentBoardState.running,#agentBoardState.paused'],
    ['#agentBoardHistoryDialog','#closeAgentBoardHistoryButton'],['#commandDialog',null],['#protocolDialog','#closeProtocolButton']
  ];
  function bindDialogDismissal(){
    let start=null, tap=null;
    const outside=(event,dialog)=>{const rect=dialog.getBoundingClientRect();return event.clientX<rect.left||event.clientX>=rect.right||event.clientY<rect.top||event.clientY>=rect.bottom;};
    const policy=dialog=>dialog?.matches?.('dialog:modal')?dismissibleDialogs.find(rule=>dialog.matches(rule[0])):null;
    const available=(dialog,rule)=>Boolean(rule&&!dialog.matches('[aria-busy="true"]')&&!dialog.querySelector('[aria-busy="true"]')&&(!rule[2]||!dialog.querySelector(rule[2]))&&!(dialog.id==='creatorViewer'&&$('creatorDialog')?.matches('[aria-busy="true"]')));
    const near=(event,point)=>Math.hypot(event.clientX-point.x,event.clientY-point.y)<=10;
    doc.addEventListener('pointerdown',event=>{
      start=tap=null;const dialog=event.target,rule=policy(dialog);
      if(event.isPrimary&&event.button===0&&available(dialog,rule)&&outside(event,dialog))start={dialog,rule,pointer:event.pointerId,x:event.clientX,y:event.clientY};
    },true);
    doc.addEventListener('pointermove',event=>{if(start?.pointer===event.pointerId&&!near(event,start))start=null;},true);
    doc.addEventListener('pointercancel',()=>{start=tap=null;},true);
    doc.addEventListener('pointerup',event=>{
      tap=null;if(start?.pointer===event.pointerId&&event.target===start.dialog&&near(event,start)&&outside(event,start.dialog))tap=start;start=null;
    },true);
    doc.addEventListener('click',event=>{
      const candidate=tap;tap=null;
      if(!candidate||event.target!==candidate.dialog||event.button!==0||!near(event,candidate)||!outside(event,candidate.dialog))return;
      const {dialog,rule}=candidate;if(policy(dialog)!==rule||!available(dialog,rule))return;
      const close=rule[1]&&dialog.querySelector(rule[1]);if(rule[1]&&(!close||close.disabled||close.hidden))return;
      event.preventDefault();event.stopPropagation();
      if(close)close.click();
      else if(typeof dialog.requestClose==='function')dialog.requestClose('cancel');
      else if(dialog.dispatchEvent(new Event('cancel',{cancelable:true})))dialog.close('cancel');
    },true);
  }
  function init(){
    if(!$('panelSizesDialog'))return;initSizing();initMotion();initQuickMenu();initSessionHeader();initDesktopCompanion();bindDialogDismissal();
  }
  root.SeneschalWorkspaceControls={reveal,resetSizes:()=>reset(),sizes:()=>({left:value('left'),right:value('right')})};
  if(doc.readyState==='loading')doc.addEventListener('DOMContentLoaded',init,{once:true});else init();
})(window);
