/* Whole-workspace design runtime. Validated settings, no generated CSS or code. */
(function(root){
 'use strict';const doc=root.document,$=id=>doc.getElementById(id),schema=root.SeneschalExtensionSchema;
 let committed=null,temporary=null,restoring=false,ready=false,baseCopy,host={};const anchors=new Map(),inline=new Map();
 const safeMode=new URLSearchParams(root.location.search).get('layout')==='default'||new URLSearchParams(root.location.search).get('extensions')==='off';
 const labels={mascot:'Mascot',panels:'Your panels',projects:'Projects',pinned:'Pinned sessions',sessions:'Sessions',permissions:'Permissions',tools:'Active tools',browser:'Agent browser',creative:'Creative bridge',code:'Code workspace',paid:'Paid API guard',providers:'Providers',log:'Protocol log'};
 const leftNode=id=>$( {mascot:'aresLeftSidebarSlot',panels:'creatorLeftPanelsSection',projects:'projectsRailSection',pinned:'pinnedSessionsRailSection',sessions:'sessionsRailSection'}[id]);
 const rightNode=id=>id==='panels'?$('creatorPanelsSection'):id==='log'?$('protocolLog')?.closest('details'):doc.querySelector(`[data-inspector-section="${id==='paid'?'budget':id}"]`);
 function remember(node){if(!node||anchors.has(node))return;const marker=doc.createComment('workspace layout position');node.before(marker);anchors.set(node,marker);}
 function variable(name,value){if(!inline.has(name))inline.set(name,doc.documentElement.style.getPropertyValue(name));doc.documentElement.style.setProperty(name,value);}
 function rgb(hex){return [1,3,5].map(i=>parseInt(hex.slice(i,i+2),16));}
 function hex(v){return '#'+v.map(n=>Math.max(0,Math.min(255,Math.round(n))).toString(16).padStart(2,'0')).join('');}
 function mix(a,b,t){return hex(rgb(a).map((v,i)=>v+(rgb(b)[i]-v)*t));}
 function luminance(c){const v=rgb(c).map(n=>{n/=255;return n<=.04045?n/12.92:((n+.055)/1.055)**2.4;});return v[0]*.2126+v[1]*.7152+v[2]*.0722;}
 function contrast(a,b){const x=luminance(a),y=luminance(b);return (Math.max(x,y)+.05)/(Math.min(x,y)+.05);}
 function readable(color,background){let c=color;const target=luminance(background)>.3?'#102c29':'#f4f5ed';for(let i=0;i<20&&contrast(c,background)<4.6;i++)c=mix(c,target,.17);return c;}
 function palette(config){
   const day=doc.documentElement.dataset.theme==='day',base=day?config.dayBase:config.nightBase;
   const ink=contrast('#f3f6f5',base)>contrast('#17332d',base)?'#f3f6f5':'#17332d';
   variable('color-scheme',luminance(base)>.3?'light':'dark');
   const raised=mix(base,ink,day?.12:.035),accent=readable(config.accent,raised);
   for(const [key,value] of Object.entries({'--canvas':base,'--canvas-deep':mix(base,'#000000',day?.08:.25),'--raised':raised,'--raised-2':mix(base,ink,.08),'--recessed':mix(base,day?'#162f28':'#000000',day?.06:.18),'--ink':ink,'--muted':readable(mix(base,ink,.63),raised),'--faint':readable(mix(base,ink,.58),raised),'--forest':accent,'--workspace-on-accent':contrast('#f3f6f5',accent)>contrast('#102c29',accent)?'#f3f6f5':'#102c29','--forest-deep':mix(accent,base,.35),'--line':mix(base,ink,.18),'--line-strong':mix(base,ink,.32)}))variable(key,value);
 }
 function welcomeCopy(selector,source,custom=false){
   const element=doc.querySelector(selector);
   element.toggleAttribute('data-no-i18n',custom);
   if(custom)element.dir='auto';else element.removeAttribute('dir');
   element.textContent=source;
 }
 function restore(){
   restoring=true;for(const [name,value] of inline){if(value)doc.documentElement.style.setProperty(name,value);else doc.documentElement.style.removeProperty(name);}inline.clear();
   for(const [node,anchor] of anchors)if(anchor.parentNode)anchor.after(node);
   for(const element of doc.querySelectorAll('[data-layout-hidden]')){element.removeAttribute('data-layout-hidden');}
   doc.documentElement.classList.remove('workspace-customized');
   if(baseCopy){
     welcomeCopy('#welcomePeriod',doc.documentElement.dataset.theme==='day'?'Day Atelier':'Night Studio');
     welcomeCopy('#welcomeView h1 em',baseCopy.tagline);
     welcomeCopy('#welcomeView .welcome-copy',baseCopy.description);
   }
   restoring=false;
 }
 function apply(config){
   if(!ready)return;restore();if(!config||safeMode){root.dispatchEvent(new CustomEvent('seneschal:layoutchange'));return;}
   config=schema.workspace(config);doc.documentElement.classList.add('workspace-customized');
   palette(config);for(const [name,value] of Object.entries({'--sidebar':config.leftWidth+'px','--inspector':config.rightWidth+'px','--workspace-content-width':config.contentWidth+'px','--workspace-radius':config.radius+'px','--workspace-font-size':({compact:14,comfortable:16,spacious:18})[config.density]+'px','--workspace-card-space':({compact:12,comfortable:18,spacious:24})[config.density]+'px','--display':config.font==='modern'?'"Segoe UI Variable Display",system-ui,sans-serif':'"Palatino Linotype","Book Antiqua",Georgia,serif'}))variable(name,value);
   const show=(node,value)=>{if(node&&!value)node.setAttribute('data-layout-hidden','');};
   show(doc.querySelector('.command-search'),config.showSearch);show(doc.querySelector('#welcomeView .home-workbench'),config.showQuickCards);show(leftNode('projects'),config.showProjects);show(leftNode('pinned'),config.showPinned);show(leftNode('sessions'),config.showSessions);show($('inspectorPulseSection'),config.showPulse);
   for(const name of config.hiddenSections)show(rightNode(name),false);
   const left=doc.querySelector('.side-scroll');for(const id of config.leftOrder){const node=leftNode(id);if(node&&node.parentNode===left)left.append(node);}
   const right=$('inspectorContent');for(const id of config.rightOrder){const node=rightNode(id);if(node&&node.parentNode===right)right.append(node);}
   const slot=$('aresSidebarSlot'),pulse=$('inspectorPulseSection');if(slot&&pulse){if(config.companionOrder==='pulse-first')slot.before(pulse);else pulse.before(slot);}
   if(config.homeTitle)welcomeCopy('#welcomePeriod',config.homeTitle,true);
   welcomeCopy('#welcomeView h1 em',config.homeTagline,config.homeTagline!==schema.workspaceDefaults.homeTagline);
   welcomeCopy('#welcomeView .welcome-copy',config.homeDescription,config.homeDescription!==schema.workspaceDefaults.homeDescription);
   root.dispatchEvent(new CustomEvent('seneschal:layoutchange'));
 }
 function profile(value){const next=value?schema.workspace(value):null;if(JSON.stringify(committed)===JSON.stringify(next))return;committed=next;if(!temporary)apply(committed);}
 function preview(value){temporary=schema.workspace(value);apply(temporary);$('workspacePreviewNotice').hidden=false;root.SeneschalCreator?.closeForPreview?.();$('workspacePreviewUndo').focus({preventScroll:true});}
 function undo(){temporary=null;apply(committed);$('workspacePreviewNotice').hidden=true;}
 function reset(){temporary=null;committed=null;apply(null);$('workspacePreviewNotice').hidden=true;root.dispatchEvent(new CustomEvent('seneschal:layoutreset'));host.reset?.();}
 function orderControl(target,key,values){
   target.replaceChildren();for(const [index,id]of values.entries()){const row=doc.createElement('div');row.className='workspace-order-row';const label=doc.createElement('span');label.textContent=labels[id];row.append(label);
   for(const [text,delta]of [['↑',-1],['↓',1]]){const button=doc.createElement('button');button.type='button';button.textContent=text;button.disabled=index+delta<0||index+delta>=values.length;button.setAttribute('aria-label',`Move ${labels[id]} ${delta<0?'up':'down'}`);button.onclick=()=>{[values[index],values[index+delta]]=[values[index+delta],values[index]];orderControl(target,key,values);root.dispatchEvent(new CustomEvent('seneschal:workspace-edit'));};row.append(button);}target.append(row);}
   target.dataset.order=JSON.stringify(values);
 }
 function fill(config=committed||schema.workspaceDefaults){
   config=schema.workspace(config);for(const input of doc.querySelectorAll('[data-workspace-field]')){const value=config[input.dataset.workspaceField];if(input.type==='checkbox')input.checked=value;else input.value=value;}
   for(const input of doc.querySelectorAll('[data-workspace-section]'))input.checked=!config.hiddenSections.includes(input.dataset.workspaceSection);
   orderControl($('workspaceLeftOrder'),'leftOrder',[...config.leftOrder]);orderControl($('workspaceRightOrder'),'rightOrder',[...config.rightOrder]);
 }
 function read(){const result={};for(const input of doc.querySelectorAll('[data-workspace-field]'))result[input.dataset.workspaceField]=input.type==='checkbox'?input.checked:input.type==='number'?Number(input.value):input.value;
   result.leftOrder=JSON.parse($('workspaceLeftOrder').dataset.order);result.rightOrder=JSON.parse($('workspaceRightOrder').dataset.order);result.hiddenSections=[...doc.querySelectorAll('[data-workspace-section]:not(:checked)')].map(input=>input.dataset.workspaceSection);return schema.workspace(result);
 }
 function init(){if(!schema||!$('workspaceDesignFields'))return;ready=true;
   const source=selector=>{const node=doc.querySelector(selector);return root.SeneschalI18n?.sourceLabel(node)||node.textContent;};
   baseCopy={tagline:source('#welcomeView h1 em'),description:source('#welcomeView .welcome-copy')};
   for(const id of schema.leftSections)remember(leftNode(id));for(const id of schema.rightSections)remember(rightNode(id));remember($('aresSidebarSlot'));remember($('inspectorPulseSection'));
   $('workspacePreviewUndo').onclick=undo;$('workspacePreviewSave').onclick=()=>host.save?.();$('workspaceLayoutReset').onclick=reset;$('workspaceUseDefault').onclick=()=>fill(schema.workspaceDefaults);
   $('workspacePreset').onchange=()=>{const mode=$('workspacePreset').value;if(mode==='focus')fill({...schema.workspaceDefaults,contentWidth:760,showPulse:false,showQuickCards:false,density:'spacious',hiddenSections:['browser','creative','code','paid','providers','log']});else if(mode==='studio')fill({...schema.workspaceDefaults,contentWidth:1120,leftWidth:280,rightWidth:340,showPulse:true,density:'compact'});else fill(schema.workspaceDefaults);};
   doc.addEventListener('keydown',event=>{if(event.ctrlKey&&event.shiftKey&&event.code==='Digit0'){event.preventDefault();reset();}});
   new MutationObserver(records=>{if(!restoring&&records.some(r=>r.attributeName==='data-theme')){const value=temporary||committed;if(value&&!safeMode){palette(value);if(value.homeTitle)$('welcomePeriod').textContent=value.homeTitle;}}}).observe(doc.documentElement,{attributes:true,attributeFilter:['data-theme']});
   fill();if(committed)apply(committed);
 }
 root.SeneschalWorkspace={configure(value){host=value;},profile,preview,undo,reset,fill,read,current:()=>temporary||committed||schema.workspaceDefaults,usingDefault:()=>safeMode};
 if(doc.readyState==='loading')doc.addEventListener('DOMContentLoaded',init,{once:true});else init();
})(window);
