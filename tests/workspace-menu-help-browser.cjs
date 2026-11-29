'use strict';
// Actual menu and hover-help code, synthetic actions, all requests blocked.
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict'),{chromium}=require(process.argv[2]);
const root=path.join(__dirname,'..'),read=file=>fs.readFileSync(path.join(root,file),'utf8'),app=read('app/app.js');
const help=app.slice(app.indexOf('/* SENESCHAL FEATURE HELP'),app.indexOf('/* SENESCHAL LOCAL LANGUAGES'));
const html=read('app/index.html').replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi,'').replace(/<link\b[^>]*>/gi,'');
(async()=>{const browser=await chromium.launch({executablePath:'C:\\Program Files\\BraveSoftware\\Brave-Browser\\Application\\brave.exe',headless:true});try{
for(const [name,width,height,touch]of [['desktop',1365,900,false],['phone',390,844,true],['keyboard',390,400,true]]){
 const context=await browser.newContext({viewport:{width,height},hasTouch:touch}),page=await context.newPage(),errors=[];page.on('pageerror',error=>errors.push(error.message));await page.route('**/*',route=>route.abort());await page.setContent(html);
 for(const file of ['styles.css','creator.css','workspace-layout.css','workspace-controls.css'])await page.addStyleTag({content:read('app/'+file)});
 await page.evaluate(()=>{window.actions={create:0,manage:0,access:0};window.SeneschalCreator={create(){actions.create++;},manage(){actions.manage++;}};document.querySelector('#openApprovalButton').onclick=()=>actions.access++;document.querySelector('#promptInput').value='Keep this draft';});
 await page.addScriptTag({content:help});await page.addScriptTag({content:read('app/workspace-controls.js')});
 for(const [id,kind]of [['workspaceCreateFeature','create'],['workspaceManageFeatures','manage'],['workspaceManageAccess','access']]){
  await page.locator('#workspaceQuickButton').click();await page.locator('#'+id).hover();await page.waitForTimeout(650);
  assert.equal(await page.locator('#seneschalFeatureHelp').isVisible(),false,name+': inline menu text never floats over another action');
  await page.locator('#'+id).click();assert.equal(await page.evaluate(key=>actions[key],kind),1);assert.equal(await page.locator('#workspaceQuickPanel').isVisible(),false);
 }
 assert.equal(await page.locator('#promptInput').inputValue(),'Keep this draft');assert.deepEqual(errors,[]);console.log('PASS '+name+': menu actions stay clickable with real hover help');await context.close();
}
}finally{await browser.close();}})().catch(error=>{console.error(error.stack);process.exitCode=1});
