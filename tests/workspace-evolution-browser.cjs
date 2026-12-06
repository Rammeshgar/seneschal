'use strict';
// Real local art and controls; synthetic engine, extensions and conversations.
const fs = require('node:fs'), path = require('node:path'), os = require('node:os'), assert = require('node:assert/strict');
const { chromium } = require(process.argv[2]);
const root = path.join(__dirname, '..'), read = file => fs.readFileSync(path.join(root, file), 'utf8');
const { createExtensions } = require('../scripts/extensions-manager.cjs'), schema = require('../app/extensions-schema.js');
const output = path.join(root, '.test-temp/workspace-evolution'); fs.mkdirSync(output, { recursive: true });
const app = read('app/app.js');
const themeOwner = app.slice(app.indexOf('  function setTheme('), app.indexOf('  function syncPanelState()'));
const preflightOwner = app.slice(app.indexOf('  async function submitSessionInput('), app.indexOf('  async function generateExtension('));
const generatorOwner = app.slice(app.indexOf('  async function generateExtension('), app.indexOf('  async function sendPrompt('));
const html = read('app/index.html').replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi, '').replace(/<link\b[^>]*>/gi, '');
const scriptFiles = ['appearance.js', 'extensions-schema.js', 'workspace-layout.js', 'workspace-controls.js', 'creator.js', 'guide.js', 'memory.js', 'wallpapers/legacy-worlds.js', 'wallpapers/citylight-world.js', 'wallpapers/afterlight-worlds.js', 'wallpapers/afterlight-engine.js', 'wallpapers.js', 'ares.js'];
const overlap = (a, b) => a && b && a.x < b.x + b.width - 1 && a.x + a.width > b.x + 1 && a.y < b.y + b.height - 1 && a.y + a.height > b.y + 1;
const desktopPresenceOnly = process.env.EVOLUTION_DESKTOP_COMPANION==='1';
const mascotRestoreOnly = process.env.EVOLUTION_MASCOT_RESTORE==='1';
(async () => {
 const browser = await chromium.launch({ executablePath: 'C:\\Program Files\\BraveSoftware\\Brave-Browser\\Application\\brave.exe', headless: true, args: ['--enable-unsafe-swiftshader'] });
 try {
  for (const [label, width, height, reduced] of [...(process.env.EVOLUTION_CASE==='user-desktop'?[['user-desktop',1919,mascotRestoreOnly?977:1000,false]]:[]),...(process.env.EVOLUTION_CASE==='user-scaled'?[['user-scaled',1535,782,false]]:[]),['desktop',1600,1000,false],['laptop',1365,900,false],['phone',390,844,false],['small-phone',320,640,false],['keyboard',390,400,false],['reduced',1365,900,true]]) {
   if(process.env.EVOLUTION_CASE && process.env.EVOLUTION_CASE!==label)continue;
   const temp = fs.mkdtempSync(path.join(os.tmpdir(), 'seneschal-browser-panels-')), manager = createExtensions({ directory: temp });
   const context = await browser.newContext({ ...(label==='desktop'&&!desktopPresenceOnly&&!mascotRestoreOnly?{recordVideo:{dir:output,size:{width:1280,height:800}}}:{}), viewport: { width, height }, hasTouch: width <= 680, reducedMotion: reduced || desktopPresenceOnly || mascotRestoreOnly ? 'reduce' : 'no-preference' });
   // The entire local origin is intercepted below: the companion endpoint
   // never launches a real Windows window or contacts the installed host.
   const fixtureOrigin=desktopPresenceOnly&&width>680?'http://127.0.0.1:49157':'https://evolution.invalid';
   const page = await context.newPage(), errors = [], prompts = [], external = [], nativeCalls=[];
   let nativeActive=false,nativeFocused=false;
   const video=page.video();let generatedWorkspace=false;
   page.setDefaultTimeout(12000); page.on('pageerror', e => errors.push(e.message));
   await page.route('**/*', route => {
    const url = new URL(route.request().url());
    if (url.origin !== fixtureOrigin) { external.push(url.href); return route.abort(); }
    if (url.pathname === '/') return route.fulfill({ contentType: 'text/html', body: width<=680?html.replace('<body>','<body><div class="remote-host-bar"><span>Private connection · test PC</span><span>Connected</span></div>'):html });
    if(url.pathname==='/workspace/extensions/revision')return route.fulfill({contentType:'application/json',body:JSON.stringify({revision:manager.snapshot().revision})});
    if(url.pathname==='/workspace/desktop-companion'){
     const body=route.request().postDataJSON();nativeCalls.push(body);
     if(body.action==='start'||body.action==='resume')nativeActive=true;if(body.action==='stop')nativeActive=false;
     if(typeof body.workspaceFocused==='boolean')nativeFocused=body.workspaceFocused;
     return route.fulfill({contentType:'application/json',body:JSON.stringify({supported:true,active:nativeActive,enabled:nativeActive,restorePending:false,visible:nativeActive?!nativeFocused:null})});
    }
    if (url.pathname === '/workspace/extensions' || url.pathname === '/workspace/extensions/data') {
     try { const body = route.request().postDataJSON(); const value = body ? manager.change(body) : manager.snapshot(); return route.fulfill({ contentType:'application/json', body:JSON.stringify(value) }); }
     catch(e) { return route.fulfill({ status:e.statusCode || 400, contentType:'application/json', body:JSON.stringify({error:e.message}) }); }
    }
    if(url.pathname==='/remote/status')return route.fulfill({contentType:'application/json',body:JSON.stringify({host:'test-pc',expiresAt:Date.now()+86400000,label:'Test phone'})});
    if(url.pathname==='/workspace/memory/state')return route.fulfill({contentType:'application/json',body:JSON.stringify({version:1,settings:{mode:'assisted',use:true,learn:true,allowedProviders:[]},records:[],suggestions:[],noMemorySessions:[]})});
    if(['/api/global/health','/api/provider','/workspace/session-projects'].includes(url.pathname))return route.fulfill({contentType:'application/json',body:JSON.stringify({healthy:true})});
    if (url.pathname === '/api/session') return route.fulfill({contentType:'application/json',body:JSON.stringify({id:'ses_creator_fixture'})});
    if (url.pathname.endsWith('/prompt_async')) { prompts.push(route.request().postDataJSON());generatedWorkspace=prompts.at(-1).parts[0].text.startsWith('Design the whole'); return route.fulfill({status:204}); }
    if (url.pathname === '/api/session/ses_creator_fixture') return route.fulfill({contentType:'application/json',body:JSON.stringify({id:'ses_creator_fixture',permission:[]})});
    if (url.pathname.endsWith('/message')) return route.fulfill({contentType:'application/json',body:JSON.stringify([{info:{role:'assistant',time:{completed:Date.now()}},parts:[{type:'text',text:JSON.stringify(generatedWorkspace?{schemaVersion:1,id:'ai-workspace',name:'AI-designed studio',blocks:[],workspace:{...schema.workspaceDefaults,homeTitle:'AI-designed studio'}}:{...schema.sample,name:'My generated panel'})}]}])});
    if (url.pathname.endsWith('/abort')) return route.fulfill({contentType:'application/json',body:'true'});
    if (url.pathname.startsWith('/workspace/')) {
     const relative = url.pathname.slice('/workspace/'.length), file = path.join(root, 'app', relative);
     if (!file.startsWith(path.join(root,'app')+path.sep) || !fs.existsSync(file)) return route.abort();
     return route.fulfill({body:fs.readFileSync(file),contentType:relative.endsWith('.glb')?'model/gltf-binary':relative.endsWith('.css')?'text/css':'application/javascript'});
    }
    return route.abort();
   });
   await page.goto(fixtureOrigin+'/');assert.equal(await page.locator('#creatorOpen').count(),1);assert.equal(await page.locator('#workspaceDesignerOpen').count(),0);assert.equal(await page.locator('#creatorTargetWorkspace').textContent(),'Design workspace');
   for (const name of ['styles.css','ares.css','questions.css','wallpapers.css','creator.css','workspace-layout.css','workspace-controls.css','memory.css',...(width<=680?['private-access.css']:[])]) await page.addStyleTag({content:read('app/'+name)});
   await page.evaluate((fixtureLabel) => {
    localStorage.setItem('seneschal-ares-dock-layout','top-v1'); localStorage.setItem('seneschal-ares-visible','true');
    localStorage.setItem('seneschal-ares-layout',JSON.stringify({floating:true,width:fixtureLabel.startsWith('user-')?420:260,height:300,x:fixtureLabel.startsWith('user-')?1:0,y:.6}));
    document.querySelector('#appShell').classList.add('left-panel-collapsed','right-panel-collapsed');
    document.querySelector('#welcomeView').hidden=true; document.querySelector('#sessionHeader').hidden=false; document.querySelector('#messageScroll').hidden=false;
    document.querySelector('#messageList').innerHTML=Array.from({length:32},(_,i)=>`<article class="message"><div class="message-avatar">S</div><div class="message-body"><p>Response ${i+1}. A complete readable paragraph with room for the companion. Keep the latest response above the input.</p><pre>test_${i} = true</pre></div></article>`).join('');
    document.querySelector('#promptInput').value='Keep this main draft';
    window.$=s=>document.querySelector(s);window.storage={set:(k,v)=>localStorage.setItem(k,JSON.stringify(v))};window.state={currentDirectory:'/synthetic-project',promptSubmissions:new Set(),tools:[]};
    window.selectedModel=()=>({providerID:'fixture',id:'model',value:'fixture/model',name:'Chat model'});window.state.models=[selectedModel(),{providerID:'fixture',id:'creator-special',value:'fixture/creator-special',name:'Creator specialist'}];
    window.api=async(route,options={})=>{const response=await fetch('/api'+route,options.body?{method:options.method||'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(options.body),signal:options.signal}:{signal:options.signal});return response.status===204?null:response.json()};
    $('#leftPanelToggle').onclick=()=>$('#appShell').classList.toggle('left-panel-collapsed');$('#openInspectorButton').onclick=()=>$('#inspector').classList.add('open');
    $('#rightPanelToggle').onclick=()=>$('#appShell').classList.toggle('right-panel-collapsed');
   },label);
   for (const file of scriptFiles) {
    let code=read('app/'+file);
    if(file==='ares.js' && process.env.ARES_TRACE) {
     await page.evaluate(()=>window.aresTrace=[]);
     code=code.replace('geometryKey = nextGeometry;', "geometryKey = nextGeometry; window.aresTrace.push({phase:'layout',following,keepLatest,min:settings.minimized,gap:readingScroll.scrollHeight-readingScroll.clientHeight-readingScroll.scrollTop,height:readingScroll.clientHeight});");
     code=code.replace("if (readingScroll.scrollTo) readingScroll.scrollTo({ top, behavior: 'instant' }); else readingScroll.scrollTop = top;", "if (readingScroll.scrollTo) readingScroll.scrollTo({ top, behavior: 'instant' }); else readingScroll.scrollTop = top; window.aresTrace.push({phase:'restore',following,top,actual:readingScroll.scrollTop,gap:readingScroll.scrollHeight-readingScroll.clientHeight-readingScroll.scrollTop,revision,readingRevision});");
    }
    await page.addScriptTag({content:code});
   }
   await page.addScriptTag({content:themeOwner+preflightOwner+generatorOwner+'\nsetTheme("night");$("#themeSwitch").onclick=toggleTheme;SeneschalCreator.configure({generate:generateExtension,models:()=>state.models,currentModel:selectedModel});SeneschalAtmosphere.init();SeneschalAtmosphere.select("pixel-city");'});
   if(width<=680)await page.addScriptTag({content:read('app/private-access.js')});
   await page.waitForFunction(()=>$('#aresStatus').textContent==='Idle');
   assert.equal(await page.locator('#aresCanvas canvas').count(),1,label+': real GLB loaded');
   for(const stage of ['Listening','Thinking','Speaking','Idle']) { await page.evaluate(s=>SeneschalAres.setState(s),stage);assert.equal(await page.locator('#aresCanvas').getAttribute('data-animation-clip'),'Seneschal_'+(stage==='Thinking'?'Planning':stage)); }
   await page.evaluate(()=>{const scroll=$('#messageScroll');scroll.scrollTo({top:scroll.scrollHeight,behavior:'instant'})});
   async function geometry() {
    await page.evaluate(()=>new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r))));
    const card=await page.locator('#aresCompanion').boundingBox(), input=await page.locator('#composerForm').boundingBox();
    assert.ok(!overlap(card,input),label+': companion never covers input');
    const result=await page.evaluate(()=>{const scroll=$('#messageScroll').getBoundingClientRect();return {scroll:scroll.toJSON(),messages:[...$('#messageList').children].map(n=>n.querySelector('.message-body').getBoundingClientRect().toJSON()).filter(r=>r.bottom>scroll.top&&r.top<scroll.bottom)}});
    for (const rect of result.messages) { const clipped={x:Math.max(rect.x,result.scroll.x),y:Math.max(rect.y,result.scroll.y),width:Math.min(rect.right,result.scroll.right)-Math.max(rect.x,result.scroll.x),height:Math.min(rect.bottom,result.scroll.bottom)-Math.max(rect.y,result.scroll.y)}; assert.ok(!overlap(card,clipped),label+': companion never covers visible response '+JSON.stringify({card,rect,details:await page.locator('#messageScroll').evaluate(n=>({cls:n.className,style:n.getAttribute('style'),list:document.querySelector('#messageList').getBoundingClientRect().toJSON()}))})); }
   }
   if(mascotRestoreOnly){
    const frames=()=>page.evaluate(()=>new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r))));
    const minimize=page.locator('#aresMinimize'),maximize=page.locator('#aresMaximize'),approval=page.locator('#permissionDock'),card=page.locator('#aresCompanion');
    await page.addStyleTag({content:read('app/approval-review.css')});await page.addScriptTag({content:read('app/approval-review.js')});
    if(width>680)await page.locator('#sessionHeaderToggle').click();
    await page.evaluate(()=>{
     $('#connectionPill').classList.add('online');$('#connectionPill span').textContent='Live';window.dispatchEvent(new CustomEvent('seneschal-progress-context',{detail:{sessionId:'fixture',status:'busy'}}));
     const dock=$('#permissionDock'),permission={id:'fixture-permission',sessionID:'fixture',permission:'skill',patterns:['diagram-design'],always:['diagram-design']};
     SeneschalApprovalReview.mount(dock,permission,{session:{id:'fixture',title:'New Seneschal session',directory:'/synthetic-project'},project:'synthetic',count:3,action:{},currentSessionID:'fixture',engineHealth:{healthy:true,version:'1.2.0'},reply:()=>{},check:()=>{},redraw:()=>{},verifyRememberedScope:()=>false});dock.hidden=false;
     const badge=$('#compactPermissionBadge');badge.hidden=false;badge.textContent='3';
     const activity=document.createElement('details');activity.className='chat-agent-activity';activity.open=true;activity.innerHTML='<summary>Live agent activity</summary><p>Using read · waiting on a user decision.</p><p>Three requests waiting.</p>';$('#composerBody').append(activity);
    });
    await frames();await page.waitForFunction(()=>$('#aresCompanion').dataset.agentState==='awaiting-approval');
    assert.equal(await card.isVisible(),true);await geometry();
    await page.evaluate(()=>{const scroll=$('#messageScroll');scroll.scrollTo({top:scroll.scrollHeight,behavior:'instant'});});await frames();
    const gap=()=>page.locator('#messageScroll').evaluate(n=>n.scrollHeight-n.clientHeight-n.scrollTop);
    assert.ok(await gap()<2,'fixture starts by following the latest response');
    if(await minimize.getAttribute('aria-expanded')==='true')await minimize.click();
    await frames();assert.equal(await minimize.getAttribute('aria-expanded'),'false');assert.equal(await card.isVisible(),true);
    assert.equal(await page.locator('#aresCanvas').isVisible(),false);await page.screenshot({path:path.join(output,label+'-restore-folded.png')});
    const stageCheck=async()=>{
     await page.waitForFunction(()=>$('#aresStage').open && !$('#aresCompanion').hidden && $('#aresCanvas canvas').clientHeight>80);
     assert.equal(await maximize.textContent(),'Return to chat');assert.equal(await maximize.getAttribute('aria-pressed'),'true');
     assert.equal(await page.locator('#aresStatus').textContent(),'Approval needed');
     const c=await page.locator('#aresCanvas canvas').boundingBox();assert.ok(c&&c.height>80&&c.width>160,'real loaded 3D view is visibly sized');
     const b=await maximize.boundingBox();assert.ok(b&&b.x>=0&&b.x+b.width<=page.viewportSize().width,'return control is reachable');
    };
    await maximize.click();await stageCheck();await page.screenshot({path:path.join(output,label+'-restore-stage.png')});
    await page.keyboard.press('Escape');await frames();assert.equal(await page.locator('#aresStage').evaluate(n=>n.open),false);assert.equal(await card.isVisible(),true);assert.equal(await maximize.getAttribute('aria-pressed'),'false');await geometry();assert.equal(await approval.locator('.allow').isVisible(),true);
    assert.ok(await gap()<2,'restoring after full screen retains latest-message following');
    if(await minimize.getAttribute('aria-expanded')==='true')await minimize.click();
    await minimize.click();await frames();
    if(await page.locator('#aresStage').evaluate(n=>n.open)){await stageCheck();await maximize.click();await frames();}
    else {assert.equal(await minimize.getAttribute('aria-expanded'),'true');assert.ok((await page.locator('#aresCanvas canvas').boundingBox()).height>40,'expanded side lane has a real character');await geometry();}
    assert.ok(await gap()<2,'companion Restore retains latest-message following');
    await page.screenshot({path:path.join(output,label+'-restore-chat.png')});
    await maximize.click();await stageCheck();await page.evaluate(()=>{$('#compactPermissionBadge').textContent='4';});await page.waitForFunction(()=>!$('#aresStage').open&&!$('#aresCompanion').hidden);await geometry();
    await maximize.click();await stageCheck();await page.evaluate(()=>window.dispatchEvent(new CustomEvent('seneschal-activity',{detail:{type:'permission.asked',properties:{sessionID:'fixture'}}})));await page.waitForFunction(()=>!$('#aresStage').open&&!$('#aresCompanion').hidden);await geometry();
    await maximize.click();await stageCheck();await page.evaluate(()=>$('#settingsDialog').showModal());await page.waitForFunction(()=>!$('#aresStage').open);await page.evaluate(()=>$('#settingsDialog').close());await page.waitForFunction(()=>!$('#aresCompanion').hidden);await geometry();
    await page.setViewportSize({width,height:Math.max(400,height-180)});await frames();assert.equal(await card.isVisible(),true);await geometry();
    await maximize.click();await stageCheck();await maximize.click();await frames();assert.equal(await card.isVisible(),true);await geometry();
    assert.deepEqual(errors,[]);assert.deepEqual(external,[]); await context.close();
    const resolved=path.resolve(temp);assert.equal(path.dirname(resolved),path.resolve(os.tmpdir()));assert.ok(path.basename(resolved).startsWith('seneschal-browser-panels-'));fs.rmSync(resolved,{recursive:true,force:true});
    console.log('PASS '+label+': three pending approvals, manual and automatic compact restoration, real full-screen canvas, Return and Escape, new decisions, modal obstruction, resize');
    continue;
   }
   if(desktopPresenceOnly){
    const local=width>680,button=page.locator('#aresDesktopPresence'),menu=page.locator('#aresDesktopPresenceMenu');
    const frames=()=>page.evaluate(()=>new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r))));
    async function verifyHeader(name){
     await frames();
     const geometry=await page.evaluate(()=>{
      const card=$('#aresCompanion'),header=card.querySelector('header'),canvas=$('#aresCanvas');
      return {card:card.getBoundingClientRect().toJSON(),header:header.getBoundingClientRect().toJSON(),canvas:canvas.getBoundingClientRect().toJSON(),
       children:[...header.children].filter(node=>getComputedStyle(node).display!=='none'&&!node.hidden).map(node=>({id:node.id,...node.getBoundingClientRect().toJSON()}))};
     });
     assert.ok(geometry.card.width>0 && geometry.header.height>=44,label+' '+name+': header is visible');
     for(const control of geometry.children){
      assert.ok(control.x>=geometry.card.left-1&&control.right<=geometry.card.right+1&&control.y>=geometry.header.top-1&&control.bottom<=geometry.header.bottom+1,
       label+' '+name+': '+control.id+' stays inside header '+JSON.stringify(geometry));
      assert.ok(control.width>=8,label+' '+name+': '+control.id+' retains usable width');
     }
     for(let i=0;i<geometry.children.length;i++)for(let j=i+1;j<geometry.children.length;j++)assert.ok(!overlap(geometry.children[i],geometry.children[j]),label+' '+name+': header controls do not overlap');
     if(local){
      assert.equal(await button.isVisible(),true,label+' '+name+': desktop control visible');
      assert.ok(geometry.children.find(n=>n.id==='aresDesktopPresence').width>=32,label+' '+name+': desktop target does not collapse');
      const before=geometry.canvas;
      await button.evaluate(n=>n.hidden=true);await frames();
      const baseline=await page.locator('#aresCanvas').boundingBox();
      await button.evaluate(n=>n.hidden=false);await frames();
      if(before.height>0){
       assert.ok(baseline&&before.height>=baseline.height-1,label+' '+name+': desktop button must not reduce the 3D view height');
       assert.ok(before.width>=baseline.width-1,label+' '+name+': desktop button must not reduce the 3D view width');
      }
     }else{
      assert.equal(await button.isVisible(),false,label+' '+name+': remote mobile must not show a PC desktop controller');
      assert.equal(await menu.evaluate(n=>n.hidden),true,label+': remote mobile Layout should not offer desktop controller');
     }
     await page.screenshot({path:path.join(output,`${label}-desktop-companion-${name}.png`)});
     console.log('HEADER '+label+' '+name+' '+JSON.stringify({width:geometry.card.width,canvasHeight:geometry.canvas.height,controls:geometry.children.map(({id,width})=>({id,width}))}));
    }
    if(local){
     await page.waitForFunction(()=>!$('#aresDesktopPresence').disabled&&!$('#aresDesktopPresence').hidden);
     assert.equal(nativeCalls[0].action,'status');
     await page.evaluate(()=>{window.fixtureFocus=true;Object.defineProperty(document,'hasFocus',{configurable:true,value:()=>window.fixtureFocus});});
     await button.click();await page.waitForFunction(()=>$('#aresDesktopPresence').getAttribute('aria-pressed')==='true');
     assert.ok(nativeCalls.some(call=>call.action==='start'&&call.workspaceFocused===true));
     assert.equal(nativeFocused,true,label+': native companion is suppressed while workspace is focused');
     const lastStart=nativeCalls.find(call=>call.action==='start');assert.match(lastStart.clientId,/^[A-Za-z0-9]{16,64}$/);
     await page.evaluate(()=>{window.fixtureFocus=false;window.dispatchEvent(new Event('blur'));});
     await page.waitForFunction(()=>!$('#aresDesktopPresence').disabled);assert.ok(nativeCalls.some(call=>call.action==='update'&&call.workspaceFocused===false));
     assert.equal(nativeFocused,false,label+': native companion returns when the user switches away');
     await page.evaluate(()=>{window.fixtureFocus=true;window.dispatchEvent(new Event('focus'));});
     await page.waitForFunction(()=>!$('#aresDesktopPresence').disabled);assert.equal(nativeFocused,true,label+': native companion hides when the user returns');
     assert.equal(await button.getAttribute('aria-pressed'),'true',label+': auto-hide retains explicit desktop preference');
     assert.equal(nativeCalls.filter(call=>call.action==='start').length,1,label+': focus changes do not start a second helper');
    }
    if(label==='user-desktop'){await page.locator('#aresDrag').focus();await page.keyboard.press('ArrowRight');await frames();}
    await verifyHeader('normal');
    const reading=()=>page.evaluate(()=>{
     const scroll=$('#messageScroll'),history= $('.conversation-history').getBoundingClientRect(),card=$('#aresCompanion').getBoundingClientRect();
     return {top:history.top,bottom:history.bottom,height:history.height,scrollHeight:scroll.scrollHeight,scrollTop:scroll.scrollTop,clientHeight:scroll.clientHeight,gap:scroll.scrollHeight-scroll.scrollTop-scroll.clientHeight,card:card.toJSON(),compact:$('#aresCompanion').classList.contains('ares-compact'),preview:$('#aresCompanion').classList.contains('ares-compact-preview'),messages:$('#messageList').children.length};
    });
    const beforeApproval=await reading();
    // A lengthy, synthetic approval occupies its own scrollable lane. The
    // mascot must keep a side lane when possible, and a short header only
    // where horizontal/vertical space is genuinely constrained.
    await page.evaluate(()=>{$('#connectionPill').classList.add('online');$('#connectionPill span').textContent='Live';window.dispatchEvent(new CustomEvent('seneschal-progress-context',{detail:{sessionId:'fixture',status:'busy'}}));const dock=$('#permissionDock');dock.innerHTML='<div class="permission-content"><div class="permission-copy"><span class="permission-kicker">Permission required · one waiting</span><h3>Review a simulated file action</h3><p>Conversation: fixture &nbsp; Project: synthetic</p><p>What allowing may do: a bounded mock action for this layout fixture.</p><pre class="permission-pattern">/synthetic-project/example.txt</pre><p>Review the simulated action. No approval action is sent by this fixture.</p></div><div class="permission-actions"><button type="button" class="allow">Allow once</button><button type="button">Reject</button></div></div>';dock.hidden=false;});
    await page.waitForFunction(()=>$('#aresCompanion').dataset.agentState==='awaiting-approval');await frames();
    await verifyHeader('approval');
    const companionBox=await page.locator('#aresCompanion').boundingBox(),approvalBox=await page.locator('#permissionDock').boundingBox(),inputBox=await page.locator('#composerForm').boundingBox();
    assert.ok(!overlap(companionBox,approvalBox)&&!overlap(companionBox,inputBox),label+': companion must not cover an approval or prompt');
    if(height>=640)await page.waitForFunction(()=>{const s=$('#messageScroll');return s.scrollHeight-s.scrollTop-s.clientHeight<=2;},{},{timeout:3000});
    const duringApproval=await reading();await geometry();
    assert.equal(duringApproval.messages,beforeApproval.messages,label+': approval must not remove transcript messages');
    assert.equal(duringApproval.preview,false,label+': approval must not consume a full preview row');
    assert.ok(duringApproval.top-beforeApproval.top<72,label+': approval must not introduce a large empty top band '+JSON.stringify({beforeApproval,duringApproval}));
    if(height>=640)assert.ok(duringApproval.gap<=2,label+': latest message remains followed with approval '+JSON.stringify({beforeApproval,duringApproval}));
    if(label==='user-desktop'){
     assert.equal(duringApproval.compact,false,'wide screen uses original floating card');assert.ok(duringApproval.height>200,'wide screen preserves useful history height');
     await page.screenshot({path:path.join(output,label+'-approval-no-blank-band.png')});
     // Open both sidebars without changing the saved floating placement.
     await page.evaluate(()=>$('#appShell').classList.remove('left-panel-collapsed','right-panel-collapsed'));await frames();
     const opened=await reading();await geometry();
     assert.equal(opened.compact,false,'wide screen with both sidebars open retains a side lane');
     assert.ok(opened.height>200&&opened.gap<=2,'wide open panels retain usable latest history');
     await page.screenshot({path:path.join(output,label+'-approval-both-panels.png')});
     await page.evaluate(()=>$('#appShell').classList.add('left-panel-collapsed','right-panel-collapsed'));await frames();
     // Intentional older-message reading must survive notice changes.
     await page.evaluate(()=>{$('#messageScroll').dispatchEvent(new WheelEvent('wheel'));$('#messageScroll').scrollTop=320;});await frames();
     const older=await reading();await page.evaluate(()=>{$('#permissionDock').hidden=true;});await frames();
     const olderAfter=await reading();assert.equal(olderAfter.scrollTop,older.scrollTop,'clearing approval never jumps an older-message reader to newest');
     await page.evaluate(()=>{$('#permissionDock').hidden=false;});await frames();
    }
    if(local){
     await page.waitForFunction(()=>$('#aresCompanion').dataset.agentState==='awaiting-approval');
     await page.waitForFunction(()=>$('#aresDesktopPresence').getAttribute('aria-pressed')==='true');
     assert.ok(nativeCalls.some(call=>call.action==='update'&&call.state==='awaiting-approval'));
    }
    await page.evaluate(()=>$('#permissionDock').hidden=true);await frames();
    await page.locator((await page.locator('#aresCompactLayout').isVisible())?'#aresCompactLayout':'#aresLayoutButton').click();
    await page.locator('#aresDockLeft').click();await page.waitForFunction(()=>$('#aresCompanion').parentNode.id==='aresLeftSidebarSlot');
    await verifyHeader('left');
    await page.locator('#leftPanelWidth').evaluate(node=>{node.value=node.min;node.dispatchEvent(new Event('input',{bubbles:true}));});
    await verifyHeader('left-minimum');
    if(local){
     await button.click();await page.waitForFunction(()=>$('#aresDesktopPresence').getAttribute('aria-pressed')==='false');
     assert.ok(nativeCalls.some(call=>call.action==='stop'));
    }else assert.equal(nativeCalls.length,0,label+': remote accesses no desktop native endpoint');
    assert.deepEqual(errors,[]);assert.deepEqual(external,[]);
    await context.close();
    const resolved=path.resolve(temp);assert.equal(path.dirname(resolved),path.resolve(os.tmpdir()));assert.ok(path.basename(resolved).startsWith('seneschal-browser-panels-'));fs.rmSync(resolved,{recursive:true,force:true});
    continue;
   }
   await geometry();if(width>1120){const search=await page.locator('#commandButton').boundingBox(),actions=await page.locator('.top-actions').boundingBox();assert.ok(!overlap(search,actions),'header search never covers toolbar controls');}
   const narrow=width<=680;
   assert.equal(await page.locator('#welcomeView .quick-card').count(),0);await page.locator('#workspaceQuickButton').click();assert.equal(await page.locator('#workspaceQuickPanel').isVisible(),true);await page.waitForTimeout(280);await page.screenshot({path:path.join(output,label+'-workspace-menu.png')});await page.locator('#workspaceCreator').click();await page.waitForFunction(()=>document.activeElement===$('#creatorFeatureSearch'));assert.equal(await page.locator('#messageScroll').isVisible(),true);await page.locator('#creatorClose').click();assert.equal(await page.locator('#promptInput').inputValue(),'Keep this main draft');await page.locator('#workspaceQuickButton').click();await page.keyboard.press('Escape');assert.equal(await page.locator('#workspaceQuickPanel').isVisible(),false);await page.evaluate(()=>$('#composerForm').classList.add('minimized'));await page.locator('#workspaceQuickButton').click();assert.equal(await page.locator('#workspaceQuickPanel').isVisible(),true,'workspace actions remain available with minimized input');await page.locator('#workspaceCreator').click();await page.waitForFunction(()=>$('#creatorDialog').open);await page.locator('#creatorClose').click();await page.evaluate(()=>{$('#composerForm').classList.remove('minimized');const scroll=$('#messageScroll');scroll.scrollTo({top:scroll.scrollHeight,behavior:'instant'});});
   if (narrow) {
    assert.equal(await page.locator('#aresCompanion').evaluate(n=>n.classList.contains('ares-compact')),true);
    assert.equal(await page.locator('#aresDrag').isDisabled(),false);await page.locator('#aresToggle').click();await page.locator('#aresToggle').click();await page.waitForFunction(()=>$('#aresStage').open);assert.ok((await page.locator('#aresCanvas').boundingBox()).height>90,'explicit phone activation shows the character');await page.locator('#aresMaximize').click();
   } else {
    assert.equal(await page.locator('#messageScroll').evaluate(n=>n.classList.contains('companion-reserved')),true);
    await page.locator('#aresDrag').focus(); await page.keyboard.press('ArrowRight'); await geometry(); assert.equal(await page.evaluate(()=>JSON.parse(localStorage.getItem('seneschal-ares-layout')).x),1);
    const drag=await page.locator('#aresDrag').boundingBox(), before=await page.locator('#aresCompanion').boundingBox();
    await page.mouse.move(drag.x+20,drag.y+20);await page.mouse.down();await page.mouse.move(110,drag.y+30,{steps:5});
    const during=await page.locator('#aresCompanion').boundingBox();assert.ok(Math.abs(during.x-before.x)<1,'real card remains in its lane while dragging');
    assert.equal(await page.locator('.ares-drag-preview').count(),1);await page.mouse.up();await geometry();
    const grip=page.locator('#aresResize'), g=await grip.boundingBox();await page.mouse.move(g.x+20,g.y+20);await page.mouse.down();await page.mouse.move(g.x+50,g.y+40,{steps:4});await page.mouse.up();await geometry();
    await grip.click();await page.waitForFunction(()=>$('#aresLayoutPanel').matches(':popover-open'));await page.keyboard.press('Escape');await page.waitForFunction(()=>document.activeElement===$('#aresResize'));
    await page.locator('#messageScroll').evaluate(n=>n.scrollTo({top:n.scrollHeight,behavior:'instant'}));const followBefore=await page.locator('#messageScroll').evaluate(n=>({gap:n.scrollHeight-n.clientHeight-n.scrollTop,top:n.scrollTop,height:n.clientHeight}));await page.locator('#aresMinimize').click();assert.equal(await page.locator('#messageScroll').evaluate(n=>n.classList.contains('companion-reserved')),false);await geometry();const minimizedReading=await page.locator('#messageScroll').evaluate(n=>({gap:n.scrollHeight-n.clientHeight-n.scrollTop,top:n.scrollTop,height:n.clientHeight}));await page.locator('#aresMinimize').click();await geometry();const restoredReading=await page.locator('#messageScroll').evaluate(n=>({gap:n.scrollHeight-n.clientHeight-n.scrollTop,top:n.scrollTop,height:n.clientHeight}));if(process.env.ARES_TRACE)console.log(JSON.stringify(await page.evaluate(()=>aresTrace)));assert.ok(followBefore.gap<2 && restoredReading.gap<2,'minimize/restore retains latest-message following '+JSON.stringify({label,followBefore,minimizedReading,restoredReading}));
   }
   await page.locator('#aresMaximize').click();assert.equal(await page.locator('#aresStage').evaluate(n=>n.open),true);
   assert.equal(await page.locator('#aresTalk').isVisible(),true);assert.equal(await page.locator('#aresControls [data-voice-mute="mic"]').isVisible(),true);
   await page.keyboard.press('Escape');await geometry();
   await page.evaluate(()=>SeneschalAtmosphere.instance.change('palette','sakura',true));
   const inputBefore=await page.locator('#composerForm').boundingBox(), oldArt=await page.locator('#pixelCity').evaluate(c=>c.toDataURL());
   await page.locator('#themeSwitch').click();
   if(!reduced) {await page.waitForTimeout(600);assert.equal(await page.locator('html').evaluate(n=>n.classList.contains('theme-changing')),true);await page.screenshot({path:path.join(output,label+'-transition.png')});}
   await page.waitForFunction(()=>!document.documentElement.classList.contains('theme-changing'));
   assert.equal(await page.locator('html').getAttribute('data-theme'),'day');assert.equal(await page.evaluate(()=>SeneschalAtmosphere.instance.preferences().scenes['pixel-city'].palette),'auto');assert.notEqual(await page.locator('#pixelCity').evaluate(c=>c.toDataURL()),oldArt);
   const inputAfter=await page.locator('#composerForm').boundingBox();assert.ok(Math.abs(inputBefore.y-inputAfter.y)<1);
   await page.evaluate(()=>{toggleTheme();toggleTheme();toggleTheme()});await page.waitForFunction(()=>!document.documentElement.classList.contains('theme-changing'));assert.equal(await page.locator('html').getAttribute('data-theme'),'night');
   await page.evaluate(()=>{document.documentElement.dataset.sessionActive='true';toggleTheme()});await page.waitForFunction(()=>!document.documentElement.classList.contains('theme-changing'));assert.equal(await page.evaluate(()=>SeneschalAtmosphere.instance.diagnostics().canAnimate),false,'quiet conversation does not resume ambient activity');
   await page.evaluate(()=>{SeneschalAtmosphere.instance.change('paused',true);toggleTheme()});await page.waitForFunction(()=>!document.documentElement.classList.contains('theme-changing'));assert.equal(await page.evaluate(()=>SeneschalAtmosphere.instance.preferences().paused),true);
   await page.screenshot({path:path.join(output,label+'-layout.png')});
   if(narrow)await page.locator('.remote-navigation-toggle').click();
   await page.locator('#workspaceToolsButton').click();await page.locator('#creatorOpen').click();assert.equal(await page.locator('#creatorDialog').isVisible(),true);assert.equal(await page.locator('#workspaceToolsPanel').evaluate(node=>node.matches(':popover-open')),false);assert.equal(await page.locator('#creatorTargetManage').getAttribute('aria-pressed'),'true');assert.equal(await page.locator('#creatorAuthor').isVisible(),false);await page.waitForTimeout(reduced?30:420);await page.screenshot({path:path.join(output,label+'-creator-landing.png')});await page.locator('#creatorTargetPanel').click();assert.equal(await page.locator('#creatorAuthor').isVisible(),true);
   await page.locator('#creatorModelSearch').fill('specialist');assert.equal(await page.locator('#creatorModel optgroup option').count(),1);await page.locator('#creatorModel').selectOption('fixture/creator-special');await page.locator('#creatorModelSearch').fill('not-a-model');assert.equal(await page.locator('#creatorModel').inputValue(),'fixture/creator-special');assert.match(await page.locator('#creatorModelResults').textContent(),/No matching/);await page.locator('#creatorModelSearchClear').click();assert.equal(await page.locator('#creatorModel optgroup option').count(),2);
   await page.locator('#creatorRequest').fill('Keep my feature draft');await page.locator('#creatorTargetManage').click();assert.equal(await page.locator('#creatorAuthor').isVisible(),false);await page.locator('#creatorTargetPanel').click();assert.equal(await page.locator('#creatorRequest').inputValue(),'Keep my feature draft','management is non-destructive to creator drafts');await page.locator('#creatorTargetWorkspace').click();await page.locator('#creatorRequest').fill('Keep my workspace draft');await page.locator('#creatorTargetPanel').click();assert.equal(await page.locator('#creatorRequest').inputValue(),'Keep my feature draft');await page.locator('#creatorTargetWorkspace').click();assert.equal(await page.locator('#creatorRequest').inputValue(),'Keep my workspace draft');await page.locator('#creatorTargetPanel').click();
   await page.locator('#creatorSample').click();await page.waitForFunction(()=>!$('#creatorInstall').disabled);
   assert.equal(manager.snapshot().extensions.length,0,'preview does not install');
   await page.locator('#creatorPreview textarea').fill('Preview-only note');await page.locator('#creatorInstall').click();await page.waitForFunction(()=>document.querySelector('#creatorInstalled article'));
   assert.equal(manager.snapshot().extensions[0].data.notes,undefined,'preview edits do not leak into installed data');
   await page.locator('#creatorInstalled').getByRole('button',{name:'Open',exact:true}).click();
   await page.locator('#creatorViewer textarea').fill('Saved across restart');await page.locator('#creatorViewer').getByRole('button',{name:'Save',exact:true}).click();
   await page.waitForFunction(()=>$('#creatorViewer textarea').value==='Saved across restart');assert.equal(manager.snapshot().extensions[0].data.notes,'Saved across restart');
   await page.locator('#creatorViewerClose').click();
   await page.locator('#creatorModel').selectOption('fixture/creator-special');await page.locator('#creatorRequest').fill('Build my notes and focus panel');await page.locator('#creatorGenerate').click();assert.equal(await page.locator('#creatorRequest').isDisabled(),true,'in-flight generation cannot overwrite simultaneous author edits');await page.waitForFunction(()=>!$('#creatorInstall').disabled);
   assert.equal(prompts.length,1);assert.deepEqual(prompts[0].model,{providerID:'fixture',modelID:'creator-special'});assert.equal(await page.evaluate(()=>selectedModel().id),'model','Creator selection preserves chat model');assert.deepEqual(prompts[0].tools,{'*':false});assert.equal(prompts[0].agent,'plan');
   assert.equal(await page.locator('#creatorPreview h3').textContent(),'My generated panel');await page.locator('#creatorInstall').click();
   await page.waitForFunction(()=>document.querySelector('#creatorInstalled strong')?.textContent==='My generated panel');assert.equal(manager.snapshot().extensions[0].versions.length,2);assert.equal(manager.snapshot().extensions[0].data.notes,'Saved across restart');
   await page.screenshot({path:path.join(output,label+'-creator.png')});await page.locator('#creatorClose').click();

   // Expanded panels are real controls, not screenshots or model-produced code.
   await page.evaluate(()=>SeneschalCreator.open($('#promptInput')));
   await page.locator('#creatorTemplate').selectOption('calculator');await page.locator('#creatorSample').click();await page.waitForFunction(()=>!$('#creatorInstall').disabled);
   await page.locator('#creatorPreview input[type=text]').fill('(24 + 6) × 1.2');await page.locator('#creatorPreview input[type=text]').press('Enter');assert.equal(await page.locator('#creatorPreview .creator-calculator-result').first().textContent(),'36');
   await page.locator('#creatorPreview input[type=number]').fill('2');await page.locator('#creatorPreview input[type=number]').dispatchEvent('input');assert.equal(await page.locator('#creatorPreview .creator-calculator-result').nth(1).textContent(),'200 cm');
   assert.equal(await page.locator('#creatorPlacement').inputValue(),'left');await page.locator('#creatorInstall').click();await page.waitForFunction(()=>$('#creatorLeftPanelSlot .creator-keypad'));
   assert.equal(manager.snapshot().extensions.find(e=>e.id==='studio-calculator').versions[0].manifest.placement,'left');

   await page.locator('#creatorTemplate').selectOption('tracker');await page.locator('#creatorSample').click();await page.waitForFunction(()=>!$('#creatorInstall').disabled);await page.locator('#creatorInstall').click();
   await page.locator('#creatorInstalled article').filter({hasText:'Daily Tracker'}).getByRole('button',{name:'Open',exact:true}).click();
   await page.locator('#creatorViewer input[type=text]').fill('Studio work');await page.locator('#creatorViewer select').selectOption('High');await page.locator('#creatorViewer input[type=checkbox]').check();await page.locator('#creatorViewer').getByRole('button',{name:'Save',exact:true}).click();
   await page.waitForFunction(()=>!$('#creatorDialog').matches('[aria-busy=true]'));assert.deepEqual(manager.snapshot().extensions.find(e=>e.id==='daily-tracker').data.entry,{topic:'Studio work',energy:'High',reviewed:true});
   await page.locator('#creatorViewer').getByRole('button',{name:'Increase Completed today',exact:true}).click();await page.waitForFunction(()=>!$('#creatorDialog').matches('[aria-busy=true]'));assert.equal(manager.snapshot().extensions.find(e=>e.id==='daily-tracker').data.goal,1);
   await page.locator('#creatorViewer input[type=text]').fill('Unsaved field that will be removed');await page.locator('#creatorViewerClose').click();
   await page.locator('#creatorInstalled article').filter({hasText:'Daily Tracker'}).getByRole('button',{name:'Edit',exact:true}).click();
   const revised=JSON.parse(await page.locator('#creatorSource').inputValue());revised.blocks.find(b=>b.id==='entry').fields=revised.blocks.find(b=>b.id==='entry').fields.filter(f=>f.id!=='topic');
   await page.locator('#creatorSource').evaluate((node,value)=>{node.value=JSON.stringify(value);node.dispatchEvent(new Event('input',{bubbles:true}));},revised);
   await page.locator('#creatorValidate').click();await page.waitForFunction(()=>!$('#creatorInstall').disabled);assert.match(await page.locator('#creatorStatus').textContent(),/What did you work on/);await page.locator('#creatorInstall').click();
   await page.locator('#creatorInstalled article').filter({hasText:'Daily Tracker'}).getByRole('button',{name:'Open',exact:true}).click();await page.locator('#creatorViewer').getByRole('button',{name:'Save',exact:true}).click();await page.waitForFunction(()=>!$('#creatorDialog').matches('[aria-busy=true]'));assert.deepEqual(manager.snapshot().extensions.find(e=>e.id==='daily-tracker').data.entry,{energy:'High',reviewed:true});await page.locator('#creatorViewerClose').click();
   await page.locator('#creatorNew').click();assert.equal(await page.locator('#creatorSource').inputValue(),'');assert.equal(await page.locator('#creatorInstall').isDisabled(),true);assert.equal(await page.locator('#creatorDraftMode').textContent(),'New panel');
   await page.locator('#creatorRequest').fill('A different request');assert.equal(await page.locator('#creatorInstall').isDisabled(),true,'editing request invalidates old preview');
   await page.locator('#creatorTemplate').selectOption('focus');await page.locator('#creatorSample').click();await page.waitForFunction(()=>!$('#creatorInstall').disabled);
   await page.locator('#creatorPreview input[type=number]').fill('3');await page.locator('#creatorPreview input[type=number]').dispatchEvent('change');assert.equal(await page.locator('#creatorPreview .creator-timer').textContent(),'3:00');
   await page.locator('#creatorPreview').getByRole('button',{name:'Start',exact:true}).click();await page.waitForTimeout(1100);await page.locator('#creatorPreview').getByRole('button',{name:'Pause',exact:true}).click();assert.match(await page.locator('#creatorPreview .creator-timer').textContent(),/^2:5[89]$/);assert.equal(await page.locator('#creatorPreview input[type=number]').isDisabled(),false);
   await page.locator('#creatorGuide').click();assert.equal(await page.locator('#guideDialog').evaluate(n=>n.open),true);assert.match(await page.locator('#guideArticle').textContent(),/calculator/);await page.locator('#guideSearch').fill('25:00');assert.equal(await page.locator('#guideTopics button').count(),1);assert.match(await page.locator('#guideArticle').textContent(),/not the time the AI/);await page.keyboard.press('Escape');await page.waitForFunction(()=>!$('#guideDialog').open);assert.equal(await page.locator('#creatorDialog').evaluate(n=>n.open),true);await page.locator('#creatorClose').click();
   // Home content uses the same companion reservation, and both docks are usable.
   await page.evaluate(()=>{$('#welcomeView').hidden=false;$('#sessionHeader').hidden=true;$('#messageScroll').hidden=true;document.documentElement.dataset.sessionActive='false';});await page.waitForTimeout(80);await page.screenshot({path:path.join(output,label+'-home-three-cards.png')});
   if(!narrow) {
    const card=await page.locator('#aresCompanion').boundingBox();for(const selector of ['#welcomeView h1','#welcomeView .welcome-copy','#welcomeView .home-workbench'])assert.ok(!overlap(card,await page.locator(selector).boundingBox()),label+': home '+selector+' clears companion');
   }
   await page.locator(narrow?'#aresCompactLayout':'#aresLayoutButton').click();await page.locator('#aresDockLeft').click();await page.waitForTimeout(260);assert.equal(await page.locator('#aresCompanion').evaluate(n=>n.parentNode.id),'aresLeftSidebarSlot');assert.equal(await page.locator('#aresCompanion').isVisible(),true);
   await page.screenshot({path:path.join(output,label+'-home-left.png')});
   await page.locator('#aresLayoutButton').click();await page.locator('#aresDock').click();await page.waitForTimeout(260);assert.equal(await page.locator('#aresCompanion').evaluate(n=>n.parentNode.id),'aresSidebarSlot');assert.equal(await page.locator('#aresCompanion').isVisible(),true);
   await page.evaluate(()=>{$('.sidebar').classList.remove('open');$('#inspector').classList.remove('open');setTheme('day');});await page.waitForTimeout(260);await page.screenshot({path:path.join(output,label+'-day-studio.png')});
   assert.equal(prompts.length,1,'templates, timers, guides and calculator do not call a provider');

   // Feature destinations span the main application, not just the rails.
   for(const placement of ['home','chat','composer','page','toolbar']) {
    await page.evaluate(()=>SeneschalCreator.open($('#promptInput')));await page.locator('#creatorTargetPanel').click();
    const manifest={...schema.templates.reference,id:'surface-reference',placement};
    await page.locator('#creatorSource').evaluate((node,value)=>{node.value=JSON.stringify(value);node.dispatchEvent(new Event('input',{bubbles:true}));},manifest);await page.locator('#creatorPlacement').selectOption(placement);await page.locator('#creatorValidate').click();await page.waitForFunction(()=>!$('#creatorInstall').disabled);await page.locator('#creatorInstall').click();await page.waitForFunction(()=>!$('#creatorDialog').matches('[aria-busy=true]'));await page.locator('#creatorClose').click();
    if(placement==='page'||placement==='toolbar'){assert.equal(await page.locator('#creatorWorkspacePage').isVisible(),true);assert.equal(await page.locator('#creatorWorkspacePage table').count(),1);await page.locator('#creatorWorkspaceBack').click();}
    else {const target={home:'#creatorHomeSlot',chat:'#creatorChatSlot',composer:'#creatorComposerSlot'}[placement];assert.equal(await page.locator(target+' table').count(),1);}
   }
   await page.evaluate(()=>SeneschalCreator.open($('#promptInput')));await page.locator('#creatorTargetWorkspace').click();
   await page.locator('[data-workspace-field=leftWidth]').fill('280');await page.locator('[data-workspace-field=rightWidth]').fill('320');await page.locator('[data-workspace-field=contentWidth]').fill('1040');
   await page.locator('#workspaceDesignFields details').filter({has:page.locator('[data-workspace-field=homeTitle]')}).locator('summary').click();await page.locator('[data-workspace-field=homeTitle]').fill('My calm studio');
   await page.locator('#workspaceReview').click();await page.waitForFunction(()=>!$('#creatorInstall').disabled);await page.locator('#creatorPreview').getByRole('button',{name:'Try design on screen'}).click();
   assert.equal(await page.locator('#workspacePreviewNotice').isVisible(),true);assert.equal(await page.locator('#welcomePeriod').textContent(),'My calm studio');assert.equal(await page.locator('html').evaluate(n=>n.classList.contains('workspace-customized')),true);
   await page.locator('#workspacePreviewUndo').click();assert.equal(await page.locator('html').evaluate(n=>n.classList.contains('workspace-customized')),false);
   await page.evaluate(()=>SeneschalCreator.open($('#promptInput')));await page.locator('#creatorInstall').click();await page.waitForFunction(()=>!$('#creatorDialog').matches('[aria-busy=true]'));assert.equal(manager.snapshot().extensions.find(e=>e.id==='my-workspace').enabled,true);await page.locator('#creatorTargetPanel').click();await page.locator('#creatorTargetWorkspace').click();assert.equal(await page.locator('[data-workspace-field=homeTitle]').inputValue(),'My calm studio','Design workspace opens the active saved design');await page.locator('#creatorClose').click();
   assert.equal(await page.locator('#welcomePeriod').textContent(),'My calm studio');await page.screenshot({path:path.join(output,label+'-custom-workspace.png')});
   await page.keyboard.press('Control+Shift+0');await page.waitForFunction(()=>!document.documentElement.classList.contains('workspace-customized'));await page.waitForFunction(()=>!$('#creatorDialog').matches('[aria-busy=true]'));assert.equal(manager.snapshot().extensions.find(e=>e.id==='my-workspace').enabled,false);
   if(narrow){assert.equal(await page.evaluate(()=>document.body.classList.contains('remote-client')),true);assert.equal(await page.locator('#creatorAuthor').getAttribute('hidden'),null,'paired phone authoring is enabled');}

   await page.evaluate(()=>SeneschalCreator.open($('#promptInput')));await page.locator('#creatorNew').click();await page.locator('#creatorTargetWorkspace').click();await page.locator('#creatorRequest').fill('Design a calm workspace with a personal home title');await page.locator('#creatorGenerate').click();await page.waitForFunction(()=>!$('#creatorInstall').disabled);assert.equal(JSON.parse(await page.locator('#creatorSource').inputValue()).workspace.homeTitle,'AI-designed studio');assert.equal(prompts.length,2);await page.locator('#creatorClose').click();
   // Discoverable management, named deletion with cancellation, and per-device sizing.
   await page.evaluate(()=>{$('#welcomeView').hidden=false;$('#messageScroll').hidden=true;});
   await page.locator('#homeCreator').click();await page.locator('#creatorTargetPanel').click();
   const disposable={...schema.sample,id:'temporary-feature',name:'Temporary feature',placement:'home'};
   await page.locator('details').filter({has:page.locator('#creatorSource')}).locator('summary').click();await page.locator('#creatorSource').fill(JSON.stringify(disposable));await page.locator('#creatorPlacement').selectOption('home');await page.locator('#creatorValidate').click();await page.waitForFunction(()=>!$('#creatorInstall').disabled);await page.locator('#creatorInstall').click();await page.waitForFunction(()=>!$('#creatorDialog').matches('[aria-busy=true]'));await page.locator('#creatorClose').click();
   const tile=page.locator('#creatorHomeSlot [data-feature-id="temporary-feature"]');await tile.getByRole('button',{name:'Delete Temporary feature',exact:true}).click();assert.equal(await page.locator('#creatorDeleteName').textContent(),'Temporary feature');await page.locator('#creatorDeleteCancel').click();assert.ok(manager.snapshot().extensions.some(item=>item.id==='temporary-feature'));
   await tile.locator('summary').click();await page.evaluate(()=>SeneschalCreator.refresh());assert.equal(await page.locator('#creatorHomeSlot details[data-feature-id="temporary-feature"]').evaluate(n=>n.open),false,'collapsed feature survives refresh');
   await page.locator('#homeCreator').click();await page.locator('#creatorFeatureSearch').fill('Temporary feature');assert.equal(await page.locator('#creatorInstalled article').count(),1);const beforeDelete=manager.snapshot().extensions.length;await page.locator('#creatorInstalled article').getByRole('button',{name:'Delete',exact:true}).click();await page.locator('#creatorDeleteConfirm').click();await page.waitForFunction(()=>!$('#creatorDeleteDialog').open);assert.equal(manager.snapshot().extensions.length,beforeDelete-1);assert.ok(!manager.snapshot().extensions.some(item=>item.id==='temporary-feature'));await page.locator('#creatorClose').click();
   await page.evaluate(()=>{$('#appShell').classList.remove('left-panel-collapsed');$('.sidebar').classList.add('open');});
   const widthBefore=await page.evaluate(()=>SeneschalWorkspaceControls.sizes().left);await page.locator('#leftPanelResize').focus();await page.keyboard.press('ArrowRight');const newWidth=await page.evaluate(()=>SeneschalWorkspaceControls.sizes().left);assert.ok(newWidth>widthBefore);assert.equal(await page.evaluate(()=>JSON.parse(localStorage.getItem('seneschal-panel-widths.v1')).left),newWidth);
   if(!narrow){const edge=await page.locator('#leftPanelResize').boundingBox();await page.mouse.move(edge.x+7,edge.y+40);await page.mouse.down();await page.mouse.move(edge.x+52,edge.y+40,{steps:4});await page.keyboard.press('Escape');await page.mouse.up();assert.equal(await page.evaluate(()=>SeneschalWorkspaceControls.sizes().left),newWidth,'Escape cancels resizing');const edge2=await page.locator('#leftPanelResize').boundingBox();await page.mouse.move(edge2.x+7,edge2.y+40);await page.mouse.down();await page.mouse.move(edge2.x+27,edge2.y+40,{steps:4});await page.mouse.up();assert.ok((await page.evaluate(()=>SeneschalWorkspaceControls.sizes().left))>newWidth,'drag commits a larger panel');}
   await page.locator('#leftPanelResize').focus();await page.keyboard.press('Home');assert.equal(await page.evaluate(()=>JSON.parse(localStorage.getItem('seneschal-panel-widths.v1')).left),undefined);await page.evaluate(()=>{$('.sidebar').classList.remove('open');SeneschalWorkspaceControls.resetSizes();});
   await page.evaluate(()=>{$('#appShell').classList.remove('right-panel-collapsed');$('#inspector').classList.add('open');});const rightBefore=await page.evaluate(()=>SeneschalWorkspaceControls.sizes().right);await page.locator('#rightPanelResize').focus();await page.keyboard.press('ArrowLeft');assert.ok((await page.evaluate(()=>SeneschalWorkspaceControls.sizes().right))>rightBefore,'right panel resizes');await page.evaluate(()=>{$('#inspector').classList.remove('open');SeneschalWorkspaceControls.resetSizes();});
   const approvalOwner=app.slice(app.indexOf('  function configuredApprovalEntry('),app.indexOf('  function renderInspector()'))+app.slice(app.indexOf('  async function openApprovalSettings()'),app.indexOf('  function commandCatalog()'));
   await page.addScriptTag({content:'window.els={settingsDialog:$("#settingsDialog"),approvalDialog:$("#approvalDialog")};window.selectedSession=()=>({directory:"/actual-working-folder"});window.calls=[];window.toast=()=>{};window.workspace=async(route,options={})=>{if(window.accessOffline)throw Error("offline");calls.push({route,options});return options.method==="POST"?{saved:true,profile:options.body.profile,restartRequired:true}:{profile:"strict"}};window.originalApprovalApi=window.api;window.api=async(route,opt)=>{if(route!=="/config")return originalApprovalApi(route,opt);window.approvalDirectory=opt.directory;return {agent:{build:{permission:{edit:{"*":"ask"},bash:"allow"}}}}};'+approvalOwner+'$("#openApprovalButton").onclick=openApprovalSettings;$("#approvalRetryButton").onclick=openApprovalSettings;$("#approvalPolicyForm").onsubmit=saveApprovalSettings;'});
   await page.evaluate(()=>{$('#welcomeView').hidden=true;$('#messageScroll').hidden=false;});await page.locator('#workspaceQuickButton').click();await page.locator('#workspaceManageAccess').click();await page.waitForFunction(()=>$('#approvalDialog').open);assert.equal(await page.locator('input[name=approvalProfile][value=strict]').isChecked(),true);await page.waitForFunction(()=>!$('#approvalEngineRules').hidden);assert.equal(await page.evaluate(()=>window.approvalDirectory),'/actual-working-folder','engine preview uses actual session folder');assert.equal(await page.locator('#approvalEngineEdit').textContent(),'Pattern rules');assert.equal(await page.locator('#approvalEngineBash').textContent(),'allow');assert.match(await page.locator('#approvalSavedStatus').textContent(),/not a verified active policy/);if(!narrow){await page.locator('input[name=approvalProfile][value=trusted]').check();await page.locator('#approvalSaveButton').click();await page.waitForFunction(()=>$('#approvalSavedStatus').textContent.includes('Activation has not been verified'));assert.equal(await page.evaluate(()=>calls.filter(x=>x.options.method==='POST').length),1);assert.equal(await page.evaluate(()=>calls.find(x=>x.options.method==='POST').route),'/workspace/approval-policy');assert.equal(await page.locator('#approvalEngineRules').isVisible(),false);}await page.evaluate(()=>$('#approvalDialog').close());
   await page.evaluate(()=>{window.accessOffline=true;$('#welcomeView').hidden=false;$('#messageScroll').hidden=true;});await page.locator('#homeManageAccess').click();await page.waitForFunction(()=>$('#approvalDialog').open);assert.equal(await page.locator('#approvalSaveButton').isDisabled(),true);assert.equal(await page.locator('#approvalPolicyError').isVisible(),true);await page.evaluate(()=>window.accessOffline=false);await page.locator('#approvalRetryButton').click();await page.waitForFunction(()=>$('#approvalPolicyError').hidden);if(narrow){assert.equal(await page.locator('#approvalSaveButton').isVisible(),false);assert.equal(await page.locator('#approvalRemoteNote').isVisible(),true);}else await page.waitForFunction(()=>!$('#approvalSaveButton').disabled);await page.evaluate(()=>$('#approvalDialog').close());
   await page.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(()=>requestAnimationFrame(resolve)))));await page.screenshot({path:path.join(output,label+'-usability.png')});
   if(!narrow){await page.evaluate(()=>SeneschalGuide.open());const topic=page.locator('#guideTopics button').first();await topic.hover();const bounds=await topic.boundingBox(),nav=await page.locator('#guideTopics').boundingBox();assert.ok(bounds.x>=nav.x&&bounds.x+bounds.width<=nav.x+nav.width+1,'guide hover stays inside its scrollport');assert.equal(await topic.evaluate(n=>getComputedStyle(n).scale),reduced?'none':'1');await page.screenshot({path:path.join(output,label+'-guide-hover.png')});await page.locator('#guideClose').click();}
   await page.evaluate(()=>{const panel=document.querySelector('[data-instruction-panel=general]');panel.closest('dialog').showModal();panel.classList.add('active');});if(!reduced){await page.waitForFunction(()=>document.querySelector('[data-instruction-panel=general]').hasAttribute('data-ui-revealing'));await page.waitForTimeout(420);}else assert.equal(await page.locator('[data-instruction-panel=general]').getAttribute('data-ui-revealing'),null);await page.evaluate(()=>document.querySelector('[data-instruction-panel=general]').closest('dialog').close());
   await page.evaluate(()=>SeneschalWorkspaceControls.reveal(document.querySelector('#welcomeView'),'page'));if(reduced)assert.equal(await page.locator('[data-ui-revealing]').count(),0);else {await page.waitForTimeout(460);assert.equal(await page.locator('[data-ui-revealing]').count(),0,'surface motion ends and cleans up');}
   assert.equal(await page.locator('#promptInput').inputValue(),'Keep this main draft');assert.deepEqual(errors,[]);assert.deepEqual(external,[]);
   console.log('PASS '+label+': real mascot, non-overlap, compact/full-screen controls, scene transition, draft preservation, preview/install/generation/persistence');
   await context.close();if(video)fs.renameSync(await video.path(),path.join(output,'desktop-demo.webm'));
   const resolved=path.resolve(temp);assert.equal(path.dirname(resolved),path.resolve(os.tmpdir()));assert.ok(path.basename(resolved).startsWith('seneschal-browser-panels-'));fs.rmSync(resolved,{recursive:true,force:true});
  }
 } finally { await browser.close(); }
})().catch(error=>{console.error(error.stack);process.exitCode=1});
