'use strict';
// Real workspace and modal handlers; synthetic settings, question request and memory state only.
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const pkg=process.argv[2];if(!pkg)throw Error('Supply an existing Playwright package path.');
const {chromium}=require(pkg),root=path.resolve(__dirname,'..'),read=file=>fs.readFileSync(path.join(root,'app',file),'utf8');
const html=read('index.html').replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi,'').replace(/<link\b[^>]*>/gi,'');
async function run(){
 const browser=await chromium.launch({executablePath:'C:\\Program Files\\BraveSoftware\\Brave-Browser\\Application\\brave.exe',headless:true});
 try{
  for(const [name,width,height,rtl,touch] of [['desktop',1365,900,false,false],['phone',390,844,false,true],['rtl',390,720,true,true]]){
   const context=await browser.newContext({viewport:{width,height},hasTouch:touch,reducedMotion:'reduce'}),page=await context.newPage(),errors=[];
   page.on('pageerror',error=>errors.push(error.message));await page.route('**/*',route=>route.abort());await page.setContent(html);
   for(const file of ['styles.css','creator.css','workspace-layout.css','workspace-controls.css','memory.css','questions.css'])await page.addStyleTag({content:read(file)});
   await page.evaluate(rtl=>{
    if(rtl){document.documentElement.dir='rtl';document.documentElement.lang='fa';}
    window.dismissConfirms=0;window.preserveDraft=true;window.confirm=()=>{dismissConfirms++;return !preserveDraft;};window.syntheticPosts=[];
    window.fetch=async(url,opt={})=>{
     if(opt.method==='POST')syntheticPosts.push({url:String(url),body:opt.body});
     if(String(url).startsWith('/workspace/memory/'))return {ok:true,status:200,json:async()=>({version:1,revision:0,settings:{mode:'assisted',use:true,learn:true,allowedProviders:[]},records:[],suggestions:[],noMemorySessions:[]})};
     if(String(url).endsWith('/updates/check')||String(url).endsWith('/engine-updates/check'))return {ok:true,status:200,json:async()=>({current:'0.0.0-beta.1',version:'0.0.0-beta.1',latest:'0.0.0-beta.1',available:false,installable:false,notes:'Synthetic release notes; nothing to install.'})};
     return {ok:true,status:200,json:async()=>[{id:'que_fixture',sessionID:'ses_fixture',questions:[{header:'Choice',question:'Choose an option',options:[{label:'First option',description:'A normal test choice'}]}]}]};
    };
   },rtl);
   await page.addScriptTag({content:read('workspace-controls.js')});await page.addScriptTag({content:read('memory.js')});
   async function open(id){await page.locator(id).evaluate(n=>n.showModal());await page.locator(id).waitFor({state:'visible'});}
   async function outsidePoint(id){const b=await page.locator(id).boundingBox();assert.ok(b,'dialog is visible '+id);for(const p of [[2,2],[width-3,2],[2,height-3],[width-3,height-3],[2,height/2],[width-3,height/2]])if(p[0]<b.x||p[0]>b.x+b.width||p[1]<b.y||p[1]>b.y+b.height)return {x:p[0],y:p[1]};throw Error('No exposed backdrop in '+name+': '+id);}
   async function backdrop(id){const p=await outsidePoint(id);if(touch)await page.touchscreen.tap(p.x,p.y);else await page.mouse.click(p.x,p.y);}
   async function stays(id){await page.waitForTimeout(60);assert.equal(await page.locator(id).evaluate(n=>n.open),true,id+' remains open');}
   async function closed(id){await page.locator(id).waitFor({state:'hidden'});assert.equal(await page.locator(id).evaluate(n=>n.open),false,id+' dismissed');}

   // Ordinary modal: a click within the panel never dismisses; a click on the backdrop does.
   await page.locator('#homeMemory').click();await page.locator('#memoryOverviewMode').waitFor();
   await page.locator('#memoryTitle').click();await stays('#seneschalMemoryDialog');
   if(!touch){const b=await page.locator('#memoryTitle').boundingBox(),end=await outsidePoint('#seneschalMemoryDialog');await page.mouse.move(b.x+b.width/2,b.y+b.height/2);await page.mouse.down();await page.mouse.move(end.x,end.y,{steps:4});await page.mouse.up();await stays('#seneschalMemoryDialog');await page.mouse.move(end.x,end.y);await page.mouse.down();await page.mouse.move(b.x+b.width/2,b.y+b.height/2,{steps:4});await page.mouse.up();await stays('#seneschalMemoryDialog');}
   await page.locator('#seneschalMemoryDialog').evaluate(n=>n.setAttribute('aria-busy','true'));await backdrop('#seneschalMemoryDialog');await stays('#seneschalMemoryDialog');await page.locator('#seneschalMemoryDialog').evaluate(n=>n.setAttribute('aria-busy','false'));
   await backdrop('#seneschalMemoryDialog');await closed('#seneschalMemoryDialog');await page.waitForFunction(()=>document.activeElement.id==='homeMemory');
   await page.locator('#homeMemory').click();await page.locator('#memoryOverviewMode').selectOption('automatic');
   await backdrop('#seneschalMemoryDialog');await stays('#seneschalMemoryDialog');assert.equal(await page.evaluate(()=>dismissConfirms),1);assert.equal(await page.locator('#memoryOverviewMode').inputValue(),'automatic');
   await page.evaluate(()=>preserveDraft=false);await backdrop('#seneschalMemoryDialog');await closed('#seneschalMemoryDialog');assert.equal(await page.evaluate(()=>dismissConfirms),2);assert.equal(await page.evaluate(()=>syntheticPosts.length),0,'discard is not a save');

   await open('#settingsDialog');await page.locator('#settingsDialog h2').click();await stays('#settingsDialog');
   // A nested utility settings dialog must close only the foremost panel.
   await open('#panelSizesDialog');await backdrop('#panelSizesDialog');await closed('#panelSizesDialog');await stays('#settingsDialog');
   // Use the real settings update subwindow: its close callback reopens Settings and restores focus.
   await page.addScriptTag({content:read('maintenance.js')});await page.locator('#settingsUpdatesButton').click();
   const maintenance=page.locator('.maintenance-modal');await maintenance.waitFor({state:'visible'});await page.waitForFunction(()=>document.querySelector('#appUpdateResult').getAttribute('aria-busy')==='false'&&document.querySelector('#engineUpdateResult').getAttribute('aria-busy')==='false');
   await backdrop('.maintenance-modal');await closed('.maintenance-modal');await stays('#settingsDialog');await page.waitForFunction(()=>document.activeElement.id==='settingsUpdatesButton');
   await backdrop('#settingsDialog');await closed('#settingsDialog');

   // Explicit confirmations and live question requests never dismiss/fire their action from a backdrop click.
   for(const id of ['#deleteSessionDialog','#creatorDeleteDialog','#approvalDialog']){await open(id);await backdrop(id);await stays(id);await page.locator(id).evaluate(n=>n.close());}
   await page.addScriptTag({content:read('questions.js')});await page.evaluate(()=>dispatchEvent(new CustomEvent('seneschal-question-context',{detail:{sessionID:'ses_fixture',directory:'/fixture/project'}})));
   const question=page.locator('dialog.question-dialog');await question.waitFor({state:'visible'});await question.getByLabel('First option',{exact:false}).check();await backdrop('dialog.question-dialog');await stays('dialog.question-dialog');assert.equal(await question.locator('input:checked').count(),1);
   assert.equal(await page.evaluate(()=>syntheticPosts.length),0,'outside clicks never invoke approval, deletion, question or memory mutations');
   assert.deepEqual(errors,[]);await context.close();console.log('PASS '+name+': normal/dirty/nested backdrop dismissal, drag safety, critical dialog exclusion and focus');
  }
 }finally{await browser.close();}
}
run().catch(error=>{console.error(error.stack);process.exitCode=1;});
