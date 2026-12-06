"use strict";

// Test the compact Phone Access UI with real markup and local presentation
// handlers only. All network requests are blocked, and no host data is used.
const fs = require('node:fs');
const path = require('node:path');
const assert = require('node:assert/strict');
const { chromium } = require(process.argv[2]);
const read = file => fs.readFileSync(path.join(__dirname, '..', file), 'utf8');
const html = read('app/index.html').replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi, '').replace(/<link\b[^>]*>/gi, '');
const remote = read('app/private-access.js');
const setup = remote.slice(remote.indexOf('  function setupMobileNavigation('), remote.indexOf('  // Export only pure UI setup'));

(async () => {
  const browser = await chromium.launch({ executablePath: 'C:\\Program Files\\BraveSoftware\\Brave-Browser\\Application\\brave.exe', headless: true,
    args: ['--disable-background-networking', '--disable-sync', '--disable-component-update', '--no-first-run'] });
  try {
    for (const [width, height, rtl] of [[320, 640, false], [390, 844, false], [390, 844, true]]) {
      const context = await browser.newContext({ viewport: { width, height }, hasTouch: true, reducedMotion: 'reduce' });
      try {
        const page = await context.newPage(), errors = [];
        page.setDefaultTimeout(5000);
        page.on('pageerror', error => errors.push(error.message));
        await page.route('**/*', route => route.abort());
        await page.setContent(html);
        for (const name of ['styles.css', 'ares.css', 'workspace-layout.css', 'workspace-controls.css', 'private-access.css']) await page.addStyleTag({ content: read('app/' + name) });
        await page.evaluate(rtl => {
          const store = new Map();
          Object.defineProperty(window, 'localStorage', { configurable: true, value: { getItem: key => store.get(key) ?? null, setItem: (key, value) => store.set(key, value), removeItem: key => store.delete(key) } });
          document.documentElement.lang = rtl ? 'fa' : 'en'; document.documentElement.dir = rtl ? 'rtl' : 'ltr';
          document.documentElement.dataset.theme = 'night';
          document.body.classList.add('remote-client');
          document.body.insertAdjacentHTML('afterbegin', '<header class="remote-host-bar"><span>Private connection · Fixture PC</span><form><button type="button">Disconnect</button></form></header>');
          document.querySelector('#welcomeView').hidden = true;
          document.querySelector('#sessionHeader').hidden = false;
          document.querySelector('#messageScroll').hidden = false;
          document.querySelector('#sessionTitle').textContent = 'A synthetic conversation title';
          document.querySelector('#promptInput').value = 'Fixture draft';
          window.fixtureActions = [];
          document.querySelector('#renameSessionButton').addEventListener('click', () => fixtureActions.push('rename'));
          document.querySelector('#refreshButton').addEventListener('click', () => fixtureActions.push('refresh'));
          document.querySelector('#sessionAccessButton').addEventListener('click', () => fixtureActions.push('access'));
        }, rtl);
        await page.addScriptTag({ content: read('app/workspace-controls.js') });
        await page.addScriptTag({ content: `${setup}\nsetupMobileNavigation(document,window); setupInspectorNavigation(document,window); setupPhoneChat(document,window);` });
        const check = () => page.evaluate(() => {
          const box = id => { const r = document.getElementById(id).getBoundingClientRect(); return { left:r.left, right:r.right, top:r.top, bottom:r.bottom, width:r.width, height:r.height }; };
          return { viewport:innerWidth, pageWidth:document.documentElement.scrollWidth, access:box('sessionAccessButton'), more:box('phoneConversationMore'), composer:box('composerForm'), title:box('sessionTitle'), workspace:box('workspaceQuickButton'), mascot:box('phoneMascotButton'), model:box('modelPickerButton') };
        });
        assert.equal(await page.locator('body').evaluate(el => el.classList.contains('phone-chat')), true);
        const geometry = await check();
        assert.ok(geometry.pageWidth <= geometry.viewport + 1, JSON.stringify(geometry));
        for (const control of [geometry.access, geometry.more, geometry.workspace, geometry.mascot, geometry.model]) {
          assert.ok(control.height >= 44 && control.width > 0 && control.left >= 0 && control.right <= width + 1, JSON.stringify(geometry));
        }
        assert.equal(await page.locator('#phoneConversationMore').getAttribute('aria-expanded'), 'false');
        await page.locator('#phoneConversationMore').click();
        await page.locator('#phoneConversationPanel').waitFor({ state:'visible' });
        await page.locator('#renameSessionButton').click();
        assert.equal(await page.locator('#phoneConversationPanel').isVisible(), false);
        await page.locator('#sessionAccessButton').click();
        await page.locator('#workspaceQuickButton').click();
        assert.equal(await page.locator('#workspaceQuickPanel').isVisible(), true);
        await page.locator('.phone-workspace-utilities').getByRole('button', { name:'Refresh workspace' }).click();
        assert.deepEqual(await page.evaluate(() => fixtureActions), ['rename','access','refresh']);
        assert.equal(await page.locator('#promptInput').inputValue(), 'Fixture draft');
        await page.setViewportSize({ width: 1200, height: 900 });
        await page.waitForFunction(() => !document.body.classList.contains('phone-chat'));
        assert.equal(await page.locator('#phoneConversationMore').isVisible(), false);
        assert.equal(await page.locator('#sessionHeaderDetails').isVisible(), true);
        assert.equal(await page.locator('#workspaceQuickButton').evaluate(el => !!el.closest('.composer-top-actions')), true);
        assert.deepEqual(errors, []);
        console.log(`PASS ${width}×${height} ${rtl ? 'RTL' : 'LTR'} compact phone navigation, access and desktop restoration`);
      } finally { await context.close(); }
    }
  } finally { await browser.close(); }
})().catch(error => { console.error(error); process.exitCode = 1; });
