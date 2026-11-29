'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { chromium } = require(process.argv[2] || '../browser-runtime/node_modules/playwright');
const root = path.join(__dirname, '..');
const read = name => fs.readFileSync(path.join(root,name),'utf8');
(async () => {
  const browser = await chromium.launch({ executablePath:'C:\\Program Files\\BraveSoftware\\Brave-Browser\\Application\\brave.exe', headless:true });
  try {
    for (const [name, width, height, theme] of [['desktop',1280,800,'night'],['small phone',320,640,'day']]) {
      const page = await browser.newPage({ viewport:{width,height} });
      await page.setContent('<main style="max-width:100%;padding:8px"><div id="attachmentStrip"></div><button id="activityRailButton">Activity</button></main>');
      await page.addStyleTag({content:read('app/styles.css')+'\n'+read('app/activity.css')});
      await page.evaluate(theme => { document.documentElement.dataset.theme=theme; window.fetch = async () => ({ok:true,json:async()=>[]}); },theme);
      await page.addScriptTag({content:read('app/activity.js')});
      await page.evaluate(() => {
        window.send = (type,properties) => window.dispatchEvent(new CustomEvent('seneschal-activity',{detail:{type,properties}}));
        window.select = id => window.dispatchEvent(new CustomEvent('seneschal-session-selected',{detail:id}));
        select('a');
        send('session.status',{sessionID:'a',status:{type:'busy'}});
        send('todo.updated',{sessionID:'a',todos:[{content:'Inspect the evidence',status:'completed'},{content:'Verify the result',status:'in_progress'}]});
        send('todo.updated',{sessionID:'b',todos:[{content:'Other session only',status:'pending'}]});
        send('message.part.updated',{part:{sessionID:'a',id:'step',type:'tool',tool:'sequential_thinking_sequential_thinking',state:{status:'running',input:{thought:'DO NOT DISPLAY',thoughtNumber:2,totalThoughts:4}}}});
        send('message.part.updated',{part:{sessionID:'a',id:'r',type:'reasoning',text:'Checking the evidence.'}});
        send('message.part.delta',{sessionID:'a',partID:'r',delta:' Verifying the result.'});
      });
      const activity = page.locator('.chat-agent-activity');
      await activity.locator(':scope > summary').click();
      await activity.getByText('1 / 2 complete', {exact:true}).waitFor();
      assert.equal(await activity.locator('[data-status="completed"]').count(),1);
      assert.equal(await activity.getByText('Sequential Thinking · Step 2 · running',{exact:true}).count(),1);
      assert.ok(!(await activity.textContent()).includes('DO NOT DISPLAY'));
      assert.ok(!(await activity.textContent()).includes('Other session only'));
      assert.ok((await activity.textContent()).includes('Checking the evidence. Verifying the result.'));
      await page.evaluate(() => select('b'));
      await activity.getByText('Other session only',{exact:true}).waitFor();
      assert.ok(!(await activity.textContent()).includes('Inspect the evidence'));
      await page.evaluate(() => select(''));
      await activity.getByText('Select a chat',{exact:true}).waitFor();
      assert.ok(!(await activity.textContent()).includes('Other session only'));
      assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth),true);
      console.log(`PASS ${name}: plan counts, session isolation, live updates, no raw sequential arguments, viewport fit`);
      await page.close();
    }
  } finally { await browser.close(); }
})().catch(error => { console.error(error); process.exitCode = 1; });
