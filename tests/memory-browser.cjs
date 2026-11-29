'use strict';
// Synthetic local fixture only: no live Seneschal, browser profile, engine or provider.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');
const { createMemoryStore } = require('../scripts/memory-store.cjs');
const pkg = process.argv[2];
if (!pkg) throw Error('Supply an existing Playwright package path.');
const { chromium } = require(pkg);
const repo = path.resolve(__dirname, '..');
const screenshots = path.join(repo,'.test-temp','memory-browser'); fs.mkdirSync(screenshots,{recursive:true});
const fixture = '<!doctype html><html lang="en" data-theme="night"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"></head><body><main><button id="initial">Session</button><div class="composer-top-actions"></div></main><dialog id="settingsDialog"><div class="settings-grid"><button id="openInstructionsButton">Instructions</button></div></dialog><section id="workspaceQuickPanel"></section></body></html>';
const sid='ses_memory_fixture', directory='/fixture/project', projectKey='wsl:fixture:/fixture/project';
const project={ sessionId:sid, project:directory, projectLabel:'Fixture', providerID:'fixture', providers:[{id:'fixture',label:'Fixture provider'}], connected:true };
async function run() {
  let browser;
  const watchdog=setTimeout(()=>{console.error('Memory browser fixture timed out.');process.exit(1);},65000);
  try {
    browser=await chromium.launch({executablePath:'C:\\Program Files\\BraveSoftware\\Brave-Browser\\Application\\brave.exe',headless:true});
    for(const [name,width,height,theme,lang,phone] of [['desktop',1365,900,'night','en',false],['small',390,720,'day','en',false],['rtl',390,520,'night','fa',false],['remote',390,720,'night','en',true]]){
      const tmp=fs.mkdtempSync(path.join(os.tmpdir(),'seneschal-ui-memory-fixture-'));
      const store=createMemoryStore({directory:tmp}), calls=[];
      if(phone)store.mutate({action:'settings',settings:{mode:'manual',allowPhone:true}});
      const page=await browser.newPage({viewport:{width,height},acceptDownloads:true});
      await page.route('**/*',route=>route.abort());
      await page.setContent(fixture);
      await page.evaluate(({theme,lang,phone})=>{document.documentElement.dataset.theme=theme;document.documentElement.lang=lang;document.documentElement.dir=lang==='fa'?'rtl':'ltr';if(phone){const bar=document.createElement('div');bar.className='remote-host-bar';document.body.prepend(bar);}}, {theme,lang,phone});
      await page.addStyleTag({content:fs.readFileSync(path.join(repo,'app','styles.css'),'utf8')});
      await page.addStyleTag({content:fs.readFileSync(path.join(repo,'app','memory.css'),'utf8')});
      await page.exposeFunction('fixtureMemoryRequest',async(url,body)=>{
        calls.push({url,body});
        try {
          if(url==='/workspace/memory/state'){if(phone)throw Error('Privacy violation');return {ok:true,data:store.state()};}
          if(url==='/workspace/memory/mutate'){if(phone)throw Error('Privacy violation');return {ok:true,data:store.mutate(body)};}
          if(url.startsWith('/workspace/memory/session')) {
            if(body)store.mutate({action:'session',sessionId:body.sessionId,noMemory:body.noMemory});
            const data=store.state();return {ok:true,data:{available:true,settings:data.settings,noMemory:data.noMemorySessions.includes(sid),projectKey:phone?null:projectKey,lastUsed:null}};
          }
          if(url==='/workspace/memory/history')return {ok:true,data:{reviewed:1,created:0}};
          return {ok:false,data:{error:'Unsupported synthetic request'}};
        }catch(error){return {ok:false,data:{error:error.message}};}
      });
      await page.evaluate(()=>{window.fetch=async(url,opt)=>{const reply=await window.fixtureMemoryRequest(String(url),opt?.body?JSON.parse(opt.body):null);return {ok:reply.ok,json:async()=>reply.data};};window.confirm=()=>true;});
      await page.addScriptTag({content:fs.readFileSync(path.join(repo,'app','memory.js'),'utf8')});
      await page.evaluate(ctx=>window.SeneschalMemory.updateContext(ctx),project);
      await page.locator('#memoryIndicator').click();
      await page.locator('dialog.memory-dialog[open]').waitFor();
      await page.waitForFunction(()=>document.querySelector('#memoryIndicator').getAttribute('aria-label').includes('Unavailable')===false);
      await page.screenshot({path:path.join(screenshots,name+'-overview.png')});
      if(!phone&&lang==='en'){
        await page.getByRole('button',{name:'Start with assisted memory'}).click();
        await page.waitForFunction(()=>document.querySelector('#memoryStatus').textContent==='Saved settings.');
        assert.equal(store.state().settings.mode,'assisted');
        await page.getByRole('button',{name:'Privacy & sharing',exact:true}).click();
        await page.getByLabel('Fixture provider',{exact:true}).check();
        await page.getByRole('button',{name:'Save changes',exact:true}).click();
        await page.waitForFunction(()=>document.querySelector('#memoryStatus').textContent==='Saved settings.');
        assert.deepEqual(store.state().settings.allowedProviders,['fixture']);
        await page.getByRole('button',{name:'Memories',exact:true}).click();
        await page.getByRole('button',{name:'Add memory',exact:true}).click();
        await page.getByLabel('Memory text',{exact:true}).fill('I prefer concise answers.');
        await page.locator('#memoryEditor').getByLabel('Category',{exact:true}).selectOption('communication');
        await page.locator('#memoryEditor').getByLabel('Scope',{exact:true}).selectOption('current');
        await page.getByRole('button',{name:'Save memory',exact:true}).click();
        await page.getByText('I prefer concise answers.',{exact:true}).waitFor();
        assert.equal(store.state().records[0].project,projectKey);
        assert.equal(store.state().records[0].sharing,'local');
        await page.screenshot({path:path.join(screenshots,name+'-records.png')});
        if(name==='desktop'){
          const observed=store.observe({sessionId:'ses_other_fixture',project:projectKey,authoredText:'I prefer detailed answers.',messageId:'msg_other_fixture'});
          assert.equal(observed.created,1);
          await page.evaluate(()=>window.SeneschalMemory.refresh());
          await page.getByRole('button',{name:/^Suggestions/}).click();
          await page.getByText('I prefer detailed answers.',{exact:true}).waitFor();
          await page.getByRole('button',{name:'Review & edit',exact:true}).click();
          await page.getByRole('radio',{name:/Replace existing memory/}).check();
          await page.locator('#memoryEditor').getByRole('button',{name:'Approve',exact:true}).click();
          await page.waitForFunction(()=>document.querySelector('#memoryStatus').textContent==='Suggestion approved.');
          assert.equal(store.state().records.length,1);
          assert.equal(store.state().records[0].text,'I prefer detailed answers.');
          await page.getByRole('button',{name:'Privacy & sharing',exact:true}).click();
          const exported=page.waitForEvent('download');await page.getByRole('button',{name:'Export memories',exact:true}).click();
          const download=await exported;assert.equal(download.suggestedFilename(),'seneschal-memory.json');
          const payload={version:1,records:[{text:'I prefer muted colors.',category:'preferences',project:null,sharing:'selected'},{text:'I prefer a separate project layout.',category:'project',project:'wsl:fixture:/other',sharing:'selected'}]};
          await page.locator('dialog.memory-dialog input[type=file]').setInputFiles({name:'synthetic.json',mimeType:'application/json',buffer:Buffer.from(JSON.stringify(payload))});
          await page.getByText('Import preview',{exact:true}).waitFor();
          assert.equal(store.state().records.length,1);
          await page.getByLabel('Import global records only',{exact:false}).check();
          await page.getByRole('button',{name:'Confirm import',exact:true}).click();
          await page.waitForFunction(()=>document.querySelector('#memoryStatus').textContent==='Import complete.');
          assert.equal(store.state().records.length,2);
          const imported=store.state().records.find(r=>r.text==='I prefer muted colors.');assert.equal(imported.sharing,'local');
          await page.getByRole('button',{name:'Memories',exact:true}).click();
          await page.locator('article.memory-record').filter({hasText:'I prefer muted colors.'}).getByRole('button',{name:'Delete',exact:true}).click();
          await page.waitForFunction(()=>document.querySelector('#memoryStatus').textContent==='Memory deleted.');
          assert.equal(store.state().records.length,1);
        }
        await page.getByRole('button',{name:'Overview',exact:true}).click();
        await page.getByLabel('Use no memory for this conversation',{exact:false}).check();
        await page.waitForFunction(()=>document.querySelector('#memoryStatus').textContent==='No memory will be used here.');
        assert.ok(store.state().noMemorySessions.includes(sid));
        await page.getByLabel('Use no memory for this conversation',{exact:false}).uncheck();
        await page.waitForFunction(()=>document.querySelector('#memoryStatus').textContent.includes('remains excluded'));
        assert.ok(store.state().learningExcludedSessions.includes(sid));
        const disclosureText=store.state().records[0].text;
        await page.evaluate(text=>window.SeneschalMemory.setUsed({sessionId:'ses_memory_fixture',providerID:'fixture',usedCount:1,records:[{text,scope:'project',category:'communication'}]}),disclosureText);
        await page.getByText(disclosureText,{exact:true}).waitFor();
        await page.evaluate(()=>window.SeneschalMemory.handleCommand('/remember I like simple layouts.'));
        await page.locator('#memoryEditorText').waitFor();
        assert.equal(await page.locator('#memoryEditorText').inputValue(),'I like simple layouts.');
      }else if(phone){
        await page.getByLabel('Use no memory for this conversation',{exact:false}).check();
        await page.waitForFunction(()=>document.querySelector('#memoryStatus').textContent==='No memory will be used here.');
        assert.ok(!calls.some(call=>call.url==='/workspace/memory/state'||call.url==='/workspace/memory/mutate'));
        assert.equal(await page.getByRole('button',{name:'Memories',exact:true}).count(),0);
      }else{
        await page.getByRole('button',{name:'شروع با حافظهٔ تأییدی'}).waitFor();
      }
      const bounds=await page.locator('dialog.memory-dialog').boundingBox();assert.ok(bounds.x>=-1&&bounds.x+bounds.width<=width+1);assert.ok(bounds.y>=-1&&bounds.y+bounds.height<=height+1);
      const overflow=await page.locator('.memory-main').evaluate(n=>n.scrollWidth>n.clientWidth+2);assert.equal(overflow,false);
      assert.equal(await page.locator('.memory-nav').evaluate(n=>n.scrollWidth>n.clientWidth+2),false);
      await page.keyboard.press('Escape');assert.equal(await page.locator('dialog.memory-dialog[open]').count(),0);
      await page.close();console.log('Memory browser fixture:',name,'PASS');
    }
  }finally{clearTimeout(watchdog);await browser?.close();}
}
run().catch(error=>{console.error(error);process.exitCode=1;});
