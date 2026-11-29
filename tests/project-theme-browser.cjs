'use strict';
// Synthetic projects and real browser transitions; never connect to the engine.
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const {chromium}=require(process.argv[2]),root=path.join(__dirname,'..'),read=f=>fs.readFileSync(path.join(root,f),'utf8'),app=read('app/app.js');
function fn(name){const m=new RegExp('^  (?:async )?function '+name+'\\(','m').exec(app);assert.ok(m,name);const rest=app.slice(m.index+m[0].length),end=/\n  (?:async )?function |\n  const [a-zA-Z]/.exec(rest);assert.ok(end,name);return app.slice(m.index,m.index+m[0].length+end.index);}
const html=read('app/index.html').replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi,'').replace(/<link\b[^>]*>/gi,'');
(async()=>{const browser=await chromium.launch({executablePath:'C:\\Program Files\\BraveSoftware\\Brave-Browser\\Application\\brave.exe',headless:true});
try{for(const [label,width,height,reduced] of [['desktop',1600,1000,false],['phone',390,844,false],['small-phone',320,640,false],['reduced',1365,900,true]]){
 const context=await browser.newContext({viewport:{width,height},reducedMotion:reduced?'reduce':'no-preference'}),page=await context.newPage(),errors=[];page.on('pageerror',e=>errors.push(e.message));
 await page.route('**/*',r=>r.request().url()==='https://theme.invalid/'?r.fulfill({contentType:'text/html',body:html}):r.abort());await page.goto('https://theme.invalid/');
 for(const file of ['styles.css','ares.css','questions.css'])await page.addStyleTag({content:read('app/'+file)});
 await page.evaluate(()=>{
  window.$=s=>document.querySelector(s);window.basename=p=>p.split('/').filter(Boolean).at(-1)||p;
  window.state={sessions:[{id:'ses_mapped',directory:'/tools/projects',projectDirectory:'/projects/mie-twee'}],currentSessionID:'ses_mapped',currentDirectory:'/projects/mie-twee',projectAliases:{'/projects/mie-twee':'Mie Twee'},models:[{}],statuses:{},permissions:[]};
  window.els={composerProject:$('#composerProject'),send:$('#sendButton')};window.storage={set:(key,value)=>localStorage.setItem(key,JSON.stringify(value))};
  localStorage.setItem('unrelated-setting','keep');$('#welcomeView').hidden=true;$('#sessionHeader').hidden=false;$('#messageScroll').hidden=false;$('#promptInput').value='Keep this unsent draft';
  $('#messageList').innerHTML='<article class="message"><div class="message-body">Synthetic reply remains readable during theme changes.</div></article>';
  window.nativeTransitions=0;window.stopClicks=0;$('#composerStopButton').hidden=false;$('#composerStopButton').onclick=()=>stopClicks++;
  window.nativeStart=document.startViewTransition?.bind(document);if(nativeStart)document.startViewTransition=cb=>{nativeTransitions++;return nativeStart(cb)};
 });
 await page.addScriptTag({content:read('app/appearance.js')});
 await page.addScriptTag({content:['selectedSession','sessionProject','workingDirectory','projectLabel','renderComposer','setTheme','toggleTheme'].map(fn).join('\n')+'\nsetTheme("night"); renderComposer(); $("#themeSwitch").onclick=toggleTheme; $("#settingsThemeButton").onclick=toggleTheme;'});
 assert.equal(await page.locator('#composerProject bdi').textContent(),'Mie Twee',label+': mapped project label matches sidebar');
 assert.equal(await page.locator('#composerProject bdi').getAttribute('data-no-i18n'),'');
 assert.equal(await page.evaluate(()=>state.sessions[0].directory),'/tools/projects','display change never moves tool execution');
 await page.evaluate(()=>{state.projectAliases['/projects/mie-twee']='Renamed project';renderComposer()});assert.equal(await page.locator('#composerProject bdi').textContent(),'Renamed project');
 await page.evaluate(()=>{state.currentSessionID='';renderComposer()});assert.equal(await page.locator('#composerProject bdi').textContent(),'Renamed project','draft uses selected project alias');
 await page.evaluate(()=>{state.currentSessionID='ses_mapped';renderComposer()});
 const before=await page.locator('#composerForm').boundingBox();await page.locator('#themeSwitch').click();
 await page.waitForFunction(()=>document.documentElement.dataset.theme==='day');
 if(!reduced){
  assert.ok(await page.evaluate(()=>nativeTransitions>0),'native one-shot transition starts');
  assert.ok(await page.evaluate(()=>getComputedStyle(document.documentElement).viewTransitionName==='none'),'live wallpaper stays outside surface snapshots');
  assert.equal(await page.evaluate(()=>getComputedStyle(document.documentElement,'::view-transition').pointerEvents),'none');
  await page.locator('#composerStopButton').click();assert.equal(await page.evaluate(()=>stopClicks),1,'Stop remains clickable during transition');
 }else assert.equal(await page.evaluate(()=>nativeTransitions),0,'reduced motion skips snapshots');
 await page.waitForFunction(()=>!document.documentElement.classList.contains('theme-changing'));
 assert.equal(await page.locator('#themeSwitch').getAttribute('aria-pressed'),'false');
 const after=await page.locator('#composerForm').boundingBox();assert.ok(Math.abs(after.y-before.y)<1&&Math.abs(after.height-before.height)<1,'palette animation never moves input');
 await page.evaluate(()=>{toggleTheme();toggleTheme();toggleTheme()});await page.waitForFunction(()=>!document.documentElement.classList.contains('theme-changing'));
 assert.equal(await page.locator('html').getAttribute('data-theme'),'night','rapid toggles honour the latest intent');
 assert.equal(await page.evaluate(()=>JSON.parse(localStorage.getItem('atelier-theme'))),'night');
 const count=await page.evaluate(()=>nativeTransitions);
 await page.evaluate(()=>{state.conversationMode=true;toggleTheme()});await page.waitForFunction(()=>!document.documentElement.classList.contains('theme-changing'));
 assert.equal(await page.evaluate(()=>state.conversationMode),true,'animation does not interrupt Talk');
 await page.evaluate(()=>{state.conversationMode=false;$('#permissionDock').hidden=false;toggleTheme()});await page.waitForFunction(()=>!document.documentElement.classList.contains('theme-changing'));
 assert.equal(await page.locator('#permissionDock').isVisible(),true,'pending approval remains visible and undecided');
 await page.evaluate(()=>{$('#permissionDock').hidden=true;state.statuses.ses_mapped={type:'busy'};toggleTheme()});await page.waitForFunction(()=>!document.documentElement.classList.contains('theme-changing'));
 assert.equal(await page.evaluate(()=>state.statuses.ses_mapped.type),'busy','animation does not change task state');
 await page.evaluate(()=>{state.statuses={};toggleTheme()});await page.waitForFunction(()=>!document.documentElement.classList.contains('theme-changing'));
 assert.equal(await page.evaluate(()=>nativeTransitions),count+(reduced?0:4),'voice, approvals and active tasks can still use the slower theme effect');
 await page.evaluate(()=>{document.startViewTransition=undefined;toggleTheme()});assert.equal(await page.locator('html').getAttribute('data-theme'),'day','unsupported browser still switches immediately');
 await page.evaluate(()=>{document.startViewTransition=()=>{throw Error('Synthetic capture failure')};toggleTheme()});assert.equal(await page.locator('html').getAttribute('data-theme'),'night','capture failure preserves functionality');
 assert.equal(await page.locator('#promptInput').inputValue(),'Keep this unsent draft');assert.equal(await page.evaluate(()=>localStorage.getItem('unrelated-setting')),'keep');assert.deepEqual(errors,[]);
 console.log('PASS: '+label+' correct project aliases, unchanged tool folder, coordinated appearance timeline, rapid toggles, reduced-motion/fallback safety and unchanged draft/layout');await context.close();
}}finally{await browser.close()}})().catch(e=>{console.error(e.stack);process.exitCode=1});
