'use strict';
// Browser UI verification with synthetic release metadata; no actual update.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { chromium } = require(process.argv[2]);
const root = path.resolve(__dirname, '..');
async function run() {
  const browser = await chromium.launch({ executablePath: process.env.BROWSER_EXE || 'C:\\Program Files\\BraveSoftware\\Brave-Browser\\Application\\brave.exe', headless: true });
  try {
    for (const [width,height,theme,dir] of [[1440,900,'night','ltr'],[390,844,'day','ltr'],[320,640,'night','rtl']]) {
      const page = await browser.newPage({ viewport:{ width,height } });
      const errors = []; page.on('pageerror', e => errors.push(e.message));
      await page.setContent('<dialog id="settingsDialog"><button id="settingsUpdatesButton">Updates</button></dialog><div class="browser-compose-group"></div><div id="modelCapability"></div><button id="composerMinimizeButton"></button><textarea id="promptInput"></textarea>');
      await page.addStyleTag({path:path.join(root,'app/styles.css')});
      await page.evaluate(({theme,dir}) => {
        document.documentElement.dataset.theme = theme;
        document.documentElement.dir = dir;
        document.documentElement.lang = dir === 'rtl' ? 'fa' : 'en';
        window.fetch = async url => ({ok:true, json:async () => url.includes('engine-updates') ? {current:'1.0.0', version:'v1.0.1',latest:'v1.0.1',available:true,notes:'- Engine improvement'} : {current:'0.2.1-beta.23',version:'v0.2.1-beta.25',available:true,installable:true,publishedAt:'2026-11-29T08:00:00Z',downloadBytes:7548365,prerelease:true,notes:'## Features\n- **Review changes**\n- Better workflow\n\nA compatibility reminder.',previousReleases:[{version:'v0.2.1-beta.24',notes:'- Creator mode'}]}});
      }, {theme,dir});
      await page.addScriptTag({path:path.join(root,'app/markdown.js')});
      await page.addScriptTag({path:path.join(root,'app/maintenance.js')});
      await page.evaluate(() => document.querySelector('#settingsDialog').showModal());
      await page.locator('#settingsUpdatesButton').click();
      const app = page.locator('#appUpdateResult');
      await app.getByRole('heading', {name:'What’s new'}).waitFor();
      assert.equal(await app.locator('.update-release-copy li').first().innerText(), 'Review changes');
      assert.match(await app.locator('.update-release-meta').innerText(), /7\.2 MB/);
      assert.equal(await app.getByRole('link',{name:'Official release ↗'}).getAttribute('href'), 'https://github.com/Rammeshgar/seneschal/releases/tag/v0.2.1-beta.25');
      await app.locator('.update-previous summary').click();
      await app.getByText('Creator mode').waitFor({state:'visible'});
      assert.equal(await app.getByRole('button',{name:'Update Seneschal'}).isEnabled(),true);
      const geometry = await page.locator('.maintenance-modal').evaluate(dialog => ({dialog:dialog.getBoundingClientRect().width, client:dialog.querySelector('#maintenanceBody').clientWidth, scroll:dialog.querySelector('#maintenanceBody').scrollWidth}));
      assert.ok(geometry.dialog <= width && geometry.scroll <= geometry.client + 1, JSON.stringify(geometry));
      if (width === 1440) {
        await page.evaluate(() => {
          const original = window.fetch;
          let attempts = 0;
          window.confirm = () => true;
          window.fetch = async (url, options) => {
            if (url === '/workspace/updates/install') return {ok:true,json:async()=>({target:'v0.2.1-beta.25',message:'Download verified.'})};
            if (url === '/workspace/updates/status') {
              if (++attempts === 1) throw Error('fixture host restarting');
              return {ok:true,json:async()=>({current:'0.2.1-beta.23',installing:false,lastUpdate:{target:'v0.2.1-beta.25',state:'failed',message:'Previous version restarted; fixture update failed.'}})};
            }
            return original(url, options);
          };
        });
        await app.getByRole('button',{name:'Update Seneschal'}).click();
        await app.getByText('Previous version restarted; fixture update failed.').waitFor();
        assert.equal(await app.getByRole('button',{name:'Update Seneschal'}).isEnabled(), true);
      }
      await page.keyboard.press('Escape');
      await page.locator('#settingsDialog').waitFor({state:'visible'});
      assert.equal(await page.evaluate(()=>document.activeElement.id),'settingsUpdatesButton');
      assert.deepEqual(errors, []);
      await page.close();
      console.log('PASS update review', width, theme, dir);
    }
  } finally { await browser.close(); }
}
run().catch(error => { console.error(error); process.exitCode=1; });
