'use strict';
// Optional read-only browser fixture. No app host, engine, API or approval
// endpoint is contacted. Only the actual UI functions and markup are loaded.
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const {chromium}=require(process.argv[2]);
const root=path.join(__dirname,'..'),read=file=>fs.readFileSync(path.join(root,file),'utf8');
const app=read('app/app.js'),html=read('app/index.html'),css=read('app/styles.css');
const dialog=html.match(/<dialog class="modal approval-modal" id="approvalDialog"[\s\S]*?<\/dialog>/)[0];
const owner=app.slice(app.indexOf('  function configuredApprovalEntry('),app.indexOf('  function renderInspector()'))+
  app.slice(app.indexOf('  async function openApprovalSettings()'),app.indexOf('  function commandCatalog()'));
assert.match(app,/\$\("#approvalRecheckButton"\)\.addEventListener\("click",\s*recheckApprovalEngine\)/);
const output=path.join(root,'.test-temp','approval-readiness');
fs.mkdirSync(output,{recursive:true});
(async()=>{
 const browser=await chromium.launch({executablePath:'C:\\Program Files\\BraveSoftware\\Brave-Browser\\Application\\brave.exe',headless:true});
 try {
  for(const [label,width,height,remote] of [['desktop',1919,1000,false],['narrow',390,844,false],['small-remote',320,640,true]]){
   const page=await browser.newPage({viewport:{width,height},reducedMotion:'reduce'}),network=[],errors=[];
   page.on('pageerror',error=>errors.push(error.message));
   await page.route('**/*',route=>{network.push(route.request().url());return route.abort();});
   await page.setContent('<!doctype html><html data-theme="night"><body'+(remote?' class="remote-client"':'')+'><dialog id="settingsDialog"></dialog>'+dialog+'</body></html>');
   await page.addStyleTag({content:css});
   await page.evaluate(()=>{
    window.$=s=>document.querySelector(s);
    window.els={approvalDialog:$('#approvalDialog'),settingsDialog:$('#settingsDialog')};
    window.state={selectedAgent:'build',currentDirectory:'/not-the-selected-folder'};
    window.selectedSession=()=>({directory:'/synthetic-selected-project/working-folder'});
    window.calls=[];window.toast=()=>{};
    window.workspace=async(route,options={})=>{calls.push({type:'workspace',route,method:options.method||'GET'});if(route!=='/workspace/approval-policy'||options.method)throw Error('unexpected write/request');return {profile:'trusted'};};
    window.api=async(route,options={})=>{calls.push({type:'engine',route,method:options.method||'GET',directory:options.directory,body:options.body});if(route!=='/config'||options.method||options.body)throw Error('unexpected write/request');return {permission:{skill:'ask',external_directory:{'/synthetic-selected-project/*':'ask'},task:'ask',webfetch:'ask',websearch:'deny'},agent:{build:{permission:{edit:'ask',bash:'ask'}}}};};
   });
   await page.addScriptTag({content:owner+'\n$("#approvalRecheckButton").addEventListener("click",recheckApprovalEngine);'});
   await page.evaluate(()=>openApprovalSettings());
   assert.equal(await page.locator('#approvalDialog').isVisible(),true);
   assert.equal(await page.locator('input[name=approvalProfile][value=trusted]').isChecked(),true);
   assert.equal(await page.locator('#approvalReadiness').getAttribute('data-level'),'warning');
   assert.match(await page.locator('#approvalReadinessStatus').textContent(),/Saved Trusted Build differs.*engine/);
   assert.equal(await page.locator('#approvalSelectedRole').textContent(),'Build');
   assert.equal(await page.locator('#approvalWorkingFolder').textContent(),'/synthetic-selected-project/working-folder');
   for(const [key,value] of [['Edit','ask'],['Bash','ask'],['Skill','ask'],['External','Pattern rules'],['Task','ask'],['Web','ask'],['Search','deny']])assert.equal(await page.locator('#approvalEngine'+key).textContent(),value);
   if(remote) assert.equal(await page.locator('#approvalSaveButton').isVisible(),false);
   else await page.locator('input[name=approvalProfile][value=recommended]').check();
   await page.locator('#approvalRecheckButton').click();
   await page.waitForFunction(()=>!$('#approvalEngineRules').hidden&&!$('#approvalRecheckButton').disabled);
   assert.equal(await page.locator('input[name=approvalProfile][value='+(remote?'trusted':'recommended')+']').isChecked(),true,'read-only recheck preserves unsaved choice');
   assert.match(await page.locator('#approvalReadinessStatus').textContent(),/Saved Trusted Build differs/,'report compares saved not unsaved choice');
   const calls=await page.evaluate(()=>window.calls);
   assert.equal(calls.length,3);assert.deepEqual(calls.map(call=>[call.type,call.route,call.method]),[['workspace','/workspace/approval-policy','GET'],['engine','/config','GET'],['engine','/config','GET']]);
   assert.ok(calls.filter(call=>call.type==='engine').every(call=>call.directory==='/synthetic-selected-project/working-folder'&&!call.body));
   const overflow=await page.evaluate(()=>{
    const dialog=$('#approvalDialog'),panel=$('#approvalReadiness'),rect=dialog.getBoundingClientRect(),r=panel.getBoundingClientRect();
    return {dialogLeft:rect.left,dialogRight:rect.right,dialogWidth:dialog.clientWidth,dialogScroll:dialog.scrollWidth,panelLeft:r.left,panelRight:r.right,panelWidth:panel.clientWidth,panelScroll:panel.scrollWidth,controls:[...panel.querySelectorAll('button,dt,dd')].map(e=>{const b=e.getBoundingClientRect();return [e.textContent,b.left,b.right];})};
   });
   assert.ok(overflow.dialogLeft>=0&&overflow.dialogRight<=width+1,label+' dialog viewport bounds');
   assert.ok(overflow.dialogScroll<=overflow.dialogWidth+1&&overflow.panelScroll<=overflow.panelWidth+1,label+' no horizontal overflow '+JSON.stringify(overflow));
   for(const [name,left,right] of overflow.controls)assert.ok(left>=overflow.panelLeft-1&&right<=overflow.panelRight+1,label+' panel control '+name+' remains within border');
   await page.locator('#approvalReadiness').evaluate(node=>node.scrollIntoView({block:'center'}));
   await page.screenshot({path:path.join(output,label+'.png')});
   if(!remote){await page.evaluate(()=>window.state.selectedAgent='plan');await page.locator('#approvalRecheckButton').click();await page.waitForFunction(()=>$('#approvalSelectedRole').textContent==='Plan'&&!$('#approvalEngineRules').hidden);assert.equal(await page.locator('input[name=approvalProfile][value=recommended]').isChecked(),true);}
   assert.deepEqual(network,[]);assert.deepEqual(errors,[]);
   console.log('PASS '+label+' saved/active warning, exact folder and role, entries, unsaved choice, readonly recheck, and no overflow');
   await page.close();
  }
 }finally{await browser.close();}
})().catch(error=>{console.error(error.stack);process.exitCode=1;});
