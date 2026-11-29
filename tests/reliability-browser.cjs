'use strict';
// Synthetic DOM and mocked requests only; no engine, personal history or audio.
const fs = require('node:fs'), path = require('node:path'), assert = require('node:assert/strict');
const { chromium } = require(process.argv[2]);
const root = path.join(__dirname, '..'), read = file => fs.readFileSync(path.join(root, file), 'utf8');
const source = read('app/app.js');
function fn(name) {
  const pattern = new RegExp('^  (?:async )?function ' + name + '\\(', 'm'), match = pattern.exec(source);
  assert.ok(match, name);
  const rest = source.slice(match.index + match[0].length), end = /\n  (?:async )?function |\n  const [a-zA-Z]/.exec(rest);
  assert.ok(end, name + ' end');
  return source.slice(match.index, match.index + match[0].length + end.index);
}
const html = read('app/index.html').replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi, '').replace(/<link\b[^>]*>/gi, '');
const out = path.join(root, '.test-temp/reliability'); fs.mkdirSync(out, { recursive: true });
(async () => {
  const browser = await chromium.launch({ executablePath: 'C:\\Program Files\\BraveSoftware\\Brave-Browser\\Application\\brave.exe', headless: true });
  try {
    for (const [label, width, height] of [['desktop', 1920, 1080], ['phone', 390, 844]]) {
      const context = await browser.newContext({ viewport: { width, height } });
      const page = await context.newPage(), errors = [];
      page.on('pageerror', e => errors.push(e.message));
      await page.route('**/*', r => r.request().url() === 'https://fixture.invalid/' ? r.fulfill({ contentType: 'text/html', body: html }) : r.abort()); await page.goto('https://fixture.invalid/');
      for (const file of ['styles.css', 'ares.css', 'questions.css']) await page.addStyleTag({ content: read('app/' + file) });
      await page.evaluate(() => {
        window.$ = (s, node = document) => node.querySelector(s); window.$$ = (s, node = document) => [...node.querySelectorAll(s)];
        window.state = { currentSessionID: 'ses_fixture', currentDirectory: '/projects/A', railSections: { pins: true }, pinnedMessages: {}, archivedMessages: {}, deletedMessages: {}, messages: [{ info: { id: 'msg_1', role: 'assistant' }, parts: [{ type: 'text', text: 'Pinned synthetic answer' }] }], instructionsDirty: false, instructionData: { project: { available: true, content: 'Rules A', path: '/projects/A/AGENTS.md' } } };
        window.els = { pinnedShelf: $('#pinnedMessageShelf'), pinnedList: $('#pinnedMessageList'), pinnedCount: $('#pinnedMessageCount'), messageList: $('#messageList'), instructionDialog: $('#instructionDialog'), projectEditor: $('#projectEditor') };
        window.storage = { set(key, value) { localStorage.setItem(key, JSON.stringify(value)); } };
        // about:blank has no storage origin; a serializable store represents reload.
        window.saved = {}; storage.set = (key, value) => { saved[key] = JSON.parse(JSON.stringify(value)); };
        window.escapeHTML = value => String(value ?? '').replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('"', '&quot;');
        window.toast = () => {}; window.messagePreview = m => m.parts[0].text;
        window.workingDirectory = () => state.currentDirectory; window.directories = () => ['/projects/A', '/projects/B']; window.projectLabel = d => d.split('/').at(-1);
        window.instructionFailure = text => { $('#instructionError').textContent = text || ''; $('#instructionError').hidden = !text; };
        window.setInstructionState = () => {}; window.renderInstructionCounts = () => {};
        window.instructionKindEditor = kind => kind === 'project' ? els.projectEditor : null;
        window.populateInstructionEditors = () => { populateProjectInstructions(state.instructionProjectData || state.instructionData.project); state.instructionsDirty = false; };
        window.requests = []; window.confirm = () => false;
        window.workspace = async (url, options) => {
          requests.push({ url, options });
          const directory = options?.body.directory || new URL(url, 'https://fixture.invalid').searchParams.get('directory');
          if (window.failLoad) throw Error('Synthetic load error');
          return options ? { snapshot: { project: { available: true, content: options.body.content || 'Restored B', path: directory + '/AGENTS.md' } } } : { project: { available: true, content: 'Rules B', path: directory + '/AGENTS.md' } };
        };
        $('#welcomeView').hidden = true; $('#sessionHeader').hidden = false; $('#messageScroll').hidden = false;
        $('#messageList').innerHTML = '<article data-message="msg_1" class="message"><div class="message-body">Pinned synthetic answer</div></article>' + '<div style="height:2500px">Long synthetic history</div>';
      });
      await page.addScriptTag({ content: ['storedMessageIDs', 'saveMessageIDs', 'toggleMessagePin', 'renderPinnedMessages', 'locateMessage', 'syncRailSections', 'populateProjectInstructions', 'selectInstructionProject', 'saveInstruction', 'undoInstruction'].map(fn).join('\n') + `
        window.renderMessages = () => renderPinnedMessages(storedMessageIDs(state.pinnedMessages), storedMessageIDs(state.archivedMessages), storedMessageIDs(state.deletedMessages));
        const pin = document.createElement('button'); pin.id = 'fixturePin'; pin.textContent = 'Pin synthetic message'; pin.onclick = () => toggleMessagePin('msg_1'); $('#messageList').prepend(pin);
        $('#instructionProjectSelect').onchange = event => { window.selectionDone = selectInstructionProject(event.target.value); };
      ` });
      await page.locator('#fixturePin').click();
      assert.equal(await page.locator('#pinnedMessageShelf').isVisible(), true);
      assert.equal(await page.locator('#pinnedMessageList').isVisible(), true);
      assert.equal(await page.locator('[data-pinned-message="msg_1"]').textContent(), 'SeneschalPinned synthetic answer');
      await page.evaluate(() => { state.pinnedMessages = JSON.parse(JSON.stringify(saved['seneschal-pinned-messages'])); renderMessages(); $('#messageScroll').scrollTop = 1800; });
      assert.equal(await page.locator('[data-pinned-message="msg_1"]').isVisible(), true, 'pin is accessible after history scroll and serialized reload');
      await page.locator('[data-pinned-message="msg_1"]').click();
      await page.waitForFunction(() => document.querySelector('[data-message="msg_1"]').classList.contains('message-located'));
      await page.evaluate(() => { els.instructionDialog.showModal(); populateProjectInstructions(state.instructionData.project); });
      await page.locator('[data-instruction-tab="project"]').evaluate(e => { document.querySelectorAll('[data-instruction-panel]').forEach(p => p.classList.toggle('active', p.dataset.instructionPanel === 'project')); });
      await page.selectOption('#instructionProjectSelect', '/projects/B'); await page.evaluate(() => selectionDone);
      assert.equal(await page.locator('#projectEditor').inputValue(), 'Rules B');
      assert.equal(await page.evaluate(() => state.currentDirectory), '/projects/A');
      await page.locator('#projectEditor').fill('Edited rules B');
      await page.evaluate(() => saveInstruction('project'));
      const last = await page.evaluate(() => requests.at(-1));
      assert.equal(last.options.body.directory, '/projects/B'); assert.equal(last.options.body.content, 'Edited rules B');
      assert.equal(await page.evaluate(() => state.instructionData.project.content), 'Rules A', 'current project snapshot remains untouched');
      await page.evaluate(() => undoInstruction('project'));
      assert.equal(await page.evaluate(() => requests.at(-1).options.body.directory), '/projects/B');
      await page.evaluate(() => { state.instructionsDirty = true; });
      await page.selectOption('#instructionProjectSelect', '/projects/A'); await page.evaluate(() => selectionDone);
      assert.equal(await page.locator('#instructionProjectSelect').inputValue(), '/projects/B', 'cancel preserves selected project and draft');
      await page.evaluate(() => { state.instructionsDirty = false; window.failLoad = true; });
      await page.selectOption('#instructionProjectSelect', '/projects/A'); await page.evaluate(() => selectionDone);
      assert.equal(await page.locator('#instructionProjectSelect').inputValue(), '/projects/B', 'failed request restores picker');
      assert.equal(await page.locator('#projectEditor').isEnabled(), true);
      await page.screenshot({ path: path.join(out, label + '-instructions.png') });
      assert.deepEqual(errors, []); console.log('PASS: ' + label + ' visible persistent pins, jump to message, independent project choice/save/undo, unsaved cancellation and failed loads');
      await context.close();
    }
    const context = await browser.newContext({ viewport: { width: 390, height: 844 } }), page = await context.newPage();
    let status = 502, calls = 0; const methods = [], errors = [];
    page.on('pageerror', error => errors.push(error.message));
    await page.route('**/*', route => {
      const request = route.request(); methods.push(request.method());
      if (request.url() === 'https://fixture.invalid/') return route.fulfill({ contentType: 'text/html', body: html });
      if (request.url().endsWith('/remote/status')) { calls++; return route.fulfill({ status, contentType: 'application/json', body: JSON.stringify({ host: 'fixture', expiresAt: 1 }) }); }
      return route.fulfill({ contentType: 'application/json', body: '{}' });
    });
    await page.goto('https://fixture.invalid/');
    await page.addStyleTag({ content: read('app/styles.css') + read('app/private-access.css') });
    await page.evaluate(() => { document.body.insertAdjacentHTML('afterbegin', '<header class="remote-host-bar"><span>Private connection · Fixture</span><form method="post" action="/remote/logout"><button type="submit">Sign out</button></form></header>'); document.querySelector('#promptInput').value = 'Preserve this draft'; });
    await page.addScriptTag({ content: read('app/private-access.js') });
    await page.waitForFunction(() => document.querySelector('.remote-navigation-toggle'));
    await page.waitForTimeout(50);
    assert.equal(page.url(), 'https://fixture.invalid/', 'temporary 502 does not open pairing');
    status = 200;
    await page.evaluate(() => dispatchEvent(new Event('online')));
    await page.waitForFunction(() => document.querySelector('.remote-host-bar').title.includes('expires'));
    assert.equal(page.url(), 'https://fixture.invalid/', 'client clock never determines expiry');
    assert.equal(await page.locator('#promptInput').inputValue(), 'Preserve this draft');
    status = 403; const previous = calls;
    await page.evaluate(() => dispatchEvent(new Event('online')));
    while (calls <= previous) await page.waitForTimeout(10);
    assert.equal(page.url(), 'https://fixture.invalid/');
    status = 401;
    await page.waitForTimeout(30); await page.evaluate(() => dispatchEvent(new Event('online')));
    await page.locator('#remotePairingNotice').waitFor();
    assert.equal(await page.locator('#promptInput').inputValue(), 'Preserve this draft', 'expired pairing keeps the unsent draft');
    assert.equal(await page.locator('#remotePairingNotice a').getAttribute('href'), '/remote/pair');
    page.on('dialog', dialog => dialog.dismiss());
    await page.locator('form[action="/remote/logout"] button').click();
    assert.equal(page.url(), 'https://fixture.invalid/', 'cancelled sign-out keeps pairing');
    assert.ok(methods.every(method => method === 'GET'), 'wake checks never resend a task or sign out');
    assert.deepEqual(errors, []);
    console.log('PASS: phone transient errors, clock skew, reconnect reads, explicit expired-pairing notice, preserved draft and cancelled sign-out');
    await context.close();
  } finally { await browser.close(); }
})().catch(error => { console.error(error.stack); process.exitCode = 1; });
