'use strict';
// Real controls and geometry with a synthetic scene; no audio, engine or GLB download.
const fs = require('node:fs'), path = require('node:path'), assert = require('node:assert/strict');
const { chromium } = require(process.argv[2]);
const root = path.join(__dirname, '..'), read = file => fs.readFileSync(path.join(root, file), 'utf8');
const html = read('app/index.html').replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi, '').replace(/<link\b[^>]*>/gi, '');
const code = read('app/ares.js').replace(/  if \(document.readyState === 'loading'\)[^\n]+else init\(\);/, '');
const out = path.join(root, '.test-temp/ares-resize'); fs.mkdirSync(out, { recursive: true });
(async () => {
 const browser = await chromium.launch({ executablePath: 'C:\\Program Files\\BraveSoftware\\Brave-Browser\\Application\\brave.exe', headless: true });
 try {
  for (const [name, width, height, touch, reduced] of [['desktop',1365,900,false,false],['touch-phone',390,844,true,false],['small-phone',320,640,true,false],['reduced',1365,900,false,true]]) {
   const context = await browser.newContext({ viewport: {width,height}, hasTouch: touch, reducedMotion: reduced ? 'reduce' : 'no-preference' }), page = await context.newPage(), errors=[];
   page.on('pageerror', e => errors.push(e.message));
   await page.route('**/*', route => route.request().url() === 'https://resize.invalid/' ? route.fulfill({ contentType:'text/html', body:html }) : route.abort());
   await page.goto('https://resize.invalid/');
   await page.addStyleTag({content:read('app/styles.css')+read('app/ares.css')});
   await page.evaluate(() => {
    document.querySelector('#appShell').classList.add('left-panel-collapsed','right-panel-collapsed');
    document.querySelector('#welcomeView').hidden=true; document.querySelector('#sessionHeader').hidden=false; document.querySelector('#messageScroll').hidden=false;
    document.querySelector('#promptInput').value='Unsent draft preserved';
    localStorage.setItem('seneschal-ares-visible','true'); localStorage.setItem('seneschal-ares-dock-layout','top-v1');
    localStorage.setItem('seneschal-ares-layout',JSON.stringify({floating:true,width:210,height:260,x:.5,y:.4}));
   });
   await page.addScriptTag({content:code+`\nSeneschalAres.init({loadScene:async()=>({createAresView(host,callbacks){queueMicrotask(()=>callbacks.ready());return {setState(){},setCamera(){},setPaused(){},setVisible(){},resize(){},dispose(){}};}})});`});
   await page.waitForFunction(()=>document.querySelector('#aresStatus').textContent==='Idle');
   if(width<=680) {
    assert.equal(await page.locator('#aresResize').isVisible(),false,'narrow screens use compact controls');
    assert.equal(await page.locator('#aresMaximize').isVisible(),true);
    await page.locator('#aresMaximize').click();assert.equal(await page.locator('#aresStage').evaluate(n=>n.open),true);
    await page.keyboard.press('Escape');assert.equal(await page.locator('#aresCompanion').evaluate(n=>n.classList.contains('ares-compact')),true);
    assert.equal(await page.locator('#promptInput').inputValue(),'Unsent draft preserved');
    assert.deepEqual(errors,[]);console.log('PASS: '+name+' adaptive compact bar, full-screen, Restore and preserved draft');await context.close();continue;
   }
   const grip=page.locator('#aresResize');
   assert.ok(await grip.isVisible(), name+': resize handle is available at the default small size');
   const controls=await page.locator('#aresControls').evaluate(e=>({width:e.clientWidth,scrollWidth:e.scrollWidth,rect:e.getBoundingClientRect().toJSON(),buttons:[...e.children].filter(n=>getComputedStyle(n).display!=='none').map(n=>n.getBoundingClientRect().toJSON())}));
   assert.ok(controls.scrollWidth<=controls.width+1,name+': footer never needs horizontal scrolling');
   assert.ok(controls.buttons.every(b=>Math.abs(b.y-controls.buttons[0].y)<2),name+': resize and audio stay on one row');
   const b=await grip.boundingBox(); assert.ok(b.width>=44&&b.height>=44,name+': accessible handle target');
   await grip.click(); await page.waitForFunction(()=>document.querySelector('#aresLayoutPanel').matches(':popover-open'));
   await page.waitForFunction(()=>document.querySelector('#aresResize').getAttribute('aria-expanded')==='true');
   await page.keyboard.press('Escape');
   await page.waitForFunction(()=>document.activeElement===document.querySelector('#aresResize'));
   const initial=await page.locator('#aresCompanion').boundingBox(), start=await grip.boundingBox(), x=start.x+start.width/2,y=start.y+start.height/2;
   if(touch){
    const cdp=await context.newCDPSession(page);
    await cdp.send('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[{x,y}]});
    await cdp.send('Input.dispatchTouchEvent',{type:'touchMove',touchPoints:[{x:x+18,y:y+18}]});
    await cdp.send('Input.dispatchTouchEvent',{type:'touchMove',touchPoints:[{x:x+28,y:y+28}]});
    await cdp.send('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]}); await cdp.detach();
   } else {await page.mouse.move(x,y);await page.mouse.down();await page.mouse.move(x+28,y+28,{steps:5});await page.mouse.up();}
   await page.evaluate(()=>new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r))));
   const sized=await page.locator('#aresCompanion').boundingBox();
   assert.ok(sized.width>initial.width&&sized.height>=initial.height,name+': actual grip drag resizes');
   assert.equal(await page.locator('#aresLayoutPanel').evaluate(e=>e.matches(':popover-open')),false,name+': a drag never opens the click menu');
   await grip.focus(); await page.keyboard.press('ArrowLeft');
   await page.waitForFunction(previous=>document.querySelector('#aresCompanion').getBoundingClientRect().width<previous,sized.width,{timeout:2000});
   assert.ok((await page.locator('#aresCompanion').boundingBox()).width<sized.width,name+': arrow keys resize');
   await page.keyboard.press('Enter'); await page.waitForFunction(()=>document.querySelector('#aresLayoutPanel').matches(':popover-open'));
   await page.keyboard.press('Escape');
   await page.waitForFunction(()=>document.activeElement===document.querySelector('#aresResize'));
   const persisted=await page.evaluate(()=>JSON.parse(localStorage.getItem('seneschal-ares-layout')));
   assert.ok(persisted.width>=250);
   assert.equal(await page.locator('#promptInput').inputValue(),'Unsent draft preserved');
   await page.screenshot({path:path.join(out,name+'.png')});
   assert.deepEqual(errors,[]); console.log('PASS: '+name+' visible one-row resize handle, click options, real drag, keyboard, persistence and preserved draft');
   await context.close();
  }
 } finally {await browser.close();}
})().catch(e=>{console.error(e.stack);process.exitCode=1;});
