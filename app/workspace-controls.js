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
    if(!$('panelSizesDialog'))return;initSizing();initMotion();initQuickMenu();bindDialogDismissal();
  }
  root.SeneschalWorkspaceControls={reveal,resetSizes:()=>reset(),sizes:()=>({left:value('left'),right:value('right')})};
  if(doc.readyState==='loading')doc.addEventListener('DOMContentLoaded',init,{once:true});else init();
})(window);
