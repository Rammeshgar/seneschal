'use strict';
// Local synthetic fixture: real settings/Memory UI and styles, no backend or personal data.
const fs = require('node:fs'), path = require('node:path'), assert = require('node:assert/strict');
const { chromium } = require(process.argv[2]);
const root = path.resolve(__dirname, '..'), read = file => fs.readFileSync(path.join(root, 'app', file), 'utf8');
const html = read('index.html').replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi, '').replace(/<link\b[^>]*>/gi, '');
const app = read('app.js'), i18n = app.slice(app.indexOf('/* SENESCHAL FEATURE HELP'));
const output = path.join(root, '.test-temp', 'settings-polish'); fs.mkdirSync(output, { recursive: true });

(async () => {
  const browser = await chromium.launch({ executablePath: 'C:\\Program Files\\BraveSoftware\\Brave-Browser\\Application\\brave.exe', headless: true });
  try {
    for (const [name,width,height,theme,lang] of [
      ['desktop-night',1365,900,'night','en'], ['desktop-day',1365,900,'day','en'],
      ['desktop-rtl',1365,768,'night','fa'], ['phone-night',390,844,'night','en'],
      ['phone-day-rtl',390,720,'day','fa'], ['small-phone',320,640,'night','en'],
      ['short-viewport',390,400,'day','fa']
    ]) {
      if (process.env.SETTINGS_POLISH_CASE && process.env.SETTINGS_POLISH_CASE !== name) continue;
      const context = await browser.newContext({ viewport: { width,height }, hasTouch: width <= 680, reducedMotion: 'reduce' });
      const page = await context.newPage(), errors = []; page.on('pageerror', e => errors.push(e.message));
      await page.route('**/*', r => r.request().isNavigationRequest() ? r.fulfill({contentType:'text/html',body:html}) : r.abort());
      await page.goto('http://settings-fixture.invalid/');
      for (const css of ['styles.css', 'memory.css', 'workspace-controls.css', 'workspace-layout.css']) await page.addStyleTag({ content: read(css) });
      await page.evaluate(theme => {
        document.documentElement.dataset.theme = theme;
        window.fetch = async () => ({ok:true,status:200,json:async()=>({version:1,revision:0,settings:{mode:'assisted',use:true,learn:true,allowedProviders:[]},records:[],suggestions:[],noMemorySessions:[]})});
      }, theme);
      await page.addScriptTag({content:i18n}); await page.addScriptTag({content:read('memory.js')});
      await page.evaluate(lang => { SeneschalI18n.change(lang); document.querySelector('#settingsDialog').showModal(); }, lang);
      await page.locator('#settingsMemoryButton > span').waitFor({state:'visible'});
      assert.equal(await page.evaluate(()=>document.activeElement.id),'settingsHeading',name+': initial focus identifies the dialog without landing on an action');
      assert.equal(await page.locator('#seneschalFeatureHelp').isVisible(),false,'no automatic help obscures settings on open');
      const state = await page.evaluate(() => {
        const dialog = document.querySelector('#settingsDialog'), scroll = dialog.querySelector('.settings-content');
        const cards = [...dialog.querySelectorAll('.settings-grid > .setting-card')].filter(e => e.getClientRects().length);
        const canvas = document.createElement('canvas'), ctx = canvas.getContext('2d',{willReadFrequently:true}); canvas.width = canvas.height = 1;
        const rgba = color => { ctx.clearRect(0,0,1,1); ctx.fillStyle = color; ctx.fillRect(0,0,1,1); return [...ctx.getImageData(0,0,1,1).data]; };
        const blend = (over, under) => { const a = over[3]/255; return [0,1,2].map(i=>Math.round(over[i]*a+under[i]*(1-a))).concat(255); };
        const colorAt = node => { const chain=[]; for(let n=node;n;n=n.parentElement)chain.unshift(n); return chain.reduce((color,n)=>blend(rgba(getComputedStyle(n).backgroundColor),color),[255,255,255,255]); };
        const luminosity = color => [0,1,2].map(i=>{const n=color[i]/255;return n<=.04045?n/12.92:((n+.055)/1.055)**2.4;}).reduce((v,n,i)=>v+n*[.2126,.7152,.0722][i],0);
        const ratio = (foreground,background) => {const a=luminosity(foreground),b=luminosity(background);return (Math.max(a,b)+.05)/(Math.min(a,b)+.05);};
        return { dialog:dialog.getBoundingClientRect().toJSON(), close:dialog.querySelector('button[value="cancel"]').getBoundingClientRect().toJSON(), cols:getComputedStyle(dialog.querySelector('.settings-grid')).gridTemplateColumns,
          scrollWidth:scroll.scrollWidth, clientWidth:scroll.clientWidth, scrollHeight:scroll.scrollHeight, clientHeight:scroll.clientHeight,
          cards:cards.map(card=>{
            const h=card.querySelector(':scope > span'),strong=card.querySelector(':scope > strong'),small=card.querySelector(':scope > small'),rect=card.getBoundingClientRect(),css=getComputedStyle(h),cardCss=getComputedStyle(card),bg=colorAt(card),fg=blend(rgba(css.color),bg);
            const textRects = [h,strong,small].flatMap(n=>{ const range=document.createRange();range.selectNodeContents(n);return [...range.getClientRects()].map(r=>r.toJSON()); });
            const gap = Math.min(...textRects.map(r=>cardCss.direction==='rtl'?r.left-rect.left:rect.right-r.right));
            return {id:card.id,rect:rect.toJSON(),font:Number.parseFloat(css.fontSize),weight:Number(css.fontWeight),line:Number.parseFloat(css.lineHeight),transform:css.textTransform,
              strong:Number.parseFloat(getComputedStyle(strong).fontSize),small:Number.parseFloat(getComputedStyle(small).fontSize),contrast:ratio(fg,bg),gap,
              padding:Number.parseFloat(cardCss.paddingInlineEnd),fits:textRects.every(r=>r.left>=rect.left-1&&r.right<=rect.right+1&&r.top>=rect.top-1&&r.bottom<=rect.bottom+1),scrollWidth:card.scrollWidth,clientWidth:card.clientWidth};
          })
        };
      });
      assert.ok(state.cards.some(c=>c.id==='settingsMemoryButton'),name+': real dynamic Memory settings card');
      assert.ok(state.cards.some(c=>c.id==='settingsUpdatesButton'));
      assert.equal(state.cols.split(' ').length,width>680?2:1,name+': responsive settings columns');
      assert.ok(state.dialog.left>=-1&&state.dialog.right<=width+1&&state.dialog.top>=-1&&state.dialog.bottom<=height+1,name+': settings fit viewport');
      assert.ok(state.scrollWidth<=state.clientWidth+2,name+': no horizontal scrolling');
      assert.ok(state.scrollHeight>state.clientHeight,name+': long settings scroll in their own content pane');
      for (const c of state.cards) {
        assert.ok(c.font>=14&&c.weight>=600&&c.line/c.font>=1.35,name+': legible heading '+JSON.stringify(c));
        assert.equal(c.transform,'none',name+': heading uses natural text casing '+c.id);
        assert.ok(c.strong>=16&&c.small>=(lang==='fa'?10:12),name+': retains middle and supporting type sizes '+JSON.stringify(c));
        assert.ok(c.contrast>=4.5,name+': WCAG AA heading contrast '+JSON.stringify(c));
        assert.ok(c.fits&&c.scrollWidth<=c.clientWidth+2&&c.rect.height>=44,name+': wrapped card text and target fit '+JSON.stringify(c));
        assert.ok(c.gap>=26&&c.padding>=26,name+': text avoids trailing arrow in either direction '+JSON.stringify(c));
      }
      await page.screenshot({path:path.join(output,name+'-top.png')});
      await page.locator('#settingsClassicButton').scrollIntoViewIfNeeded();
      const end = await page.evaluate(() => ({top:document.querySelector('.settings-content').scrollTop,close:document.querySelector('#settingsDialog button[value="cancel"]').getBoundingClientRect().toJSON(),footer:document.querySelector('#settingsClassicButton').getBoundingClientRect().toJSON()}));
      assert.ok(end.top>0&&Math.abs(end.close.y-state.close.y)<1,name+': Close remains fixed while navigating the settings');
      assert.ok(end.close.top>=0&&end.close.bottom<=height&&end.close.height>=44,name+': close remains reachable on short and touch viewports');
      assert.ok(end.footer.left>=0&&end.footer.right<=width&&end.footer.bottom<=height+1,name+': advanced settings stays reachable');
      await page.screenshot({path:path.join(output,name+'-bottom.png')});
      if (name==='desktop-night') {
        await page.keyboard.press('Tab'); assert.equal(await page.evaluate(()=>document.activeElement.getAttribute('value')),'cancel','the next Tab reaches the fixed Close action');
      }
      await page.locator('#settingsDialog button[value="cancel"]').click(); assert.equal(await page.locator('#settingsDialog').evaluate(n=>n.open),false);
      if (name==='desktop-night') {
        await page.emulateMedia({reducedMotion:'no-preference'});
        const position=await page.evaluate(async()=>{
          document.querySelector('#welcomeView').hidden=true; document.querySelector('#sessionHeader').hidden=false;
          const scroller=document.querySelector('#messageScroll'); scroller.hidden=false;
          const fill=document.createElement('div');fill.style.height='3000px';scroller.append(fill);
          const nextFrame=()=>new Promise(r=>requestAnimationFrame(r));
          scroller.scrollTop=0; await nextFrame(); scroller.scrollTop=scroller.scrollHeight; await nextFrame();
          return {behavior:getComputedStyle(scroller).scrollBehavior,actual:scroller.scrollTop,end:scroller.scrollHeight-scroller.clientHeight};
        });
        assert.equal(position.behavior,'auto','implicit streaming scroll should not perpetually restart smooth interpolation');
        assert.ok(position.end>100&&Math.abs(position.actual-position.end)<2,'a streaming frame follows the bottom immediately '+JSON.stringify(position));
        const deliberate=await page.evaluate(()=>{const s=document.querySelector('#messageScroll');const before=s.scrollTop;s.scrollTo({top:0,behavior:'smooth'});return{before,after:s.scrollTop};});
        assert.ok(deliberate.before>100&&deliberate.after>0,'explicit navigation can still request smooth scrolling');
        await page.waitForFunction(()=>document.querySelector('#messageScroll').scrollTop<2);
      }
      assert.deepEqual(errors,[]); await context.close();
      console.log('PASS '+name+': '+state.cards.length+' readable cards, contrast, preserved text scale, chevron clearance, responsive scroll and accessible fixed Close');
    }
  } finally { await browser.close(); }
})().catch(e => {console.error(e.stack);process.exitCode=1;});
