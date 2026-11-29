(() => {
  'use strict';
  const dialog = document.createElement('dialog'); dialog.className = 'modal maintenance-modal';
  dialog.innerHTML = `<div class="modal-kicker">SENESCHAL CONTROL</div><h2 id="maintenanceTitle"></h2><div id="maintenanceBody"></div><div class="modal-actions"><button type="button" class="secondary-button" id="maintenanceClose">Close</button></div>`;
  dialog.setAttribute('aria-labelledby', 'maintenanceTitle'); document.body.append(dialog);
  const body = dialog.querySelector('#maintenanceBody');
  const escape = value => String(value).replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  const date = value => value && Number.isFinite(Date.parse(value)) ? new Date(value).toLocaleDateString(document.documentElement.lang || undefined, { year: 'numeric', month: 'short', day: 'numeric' }) : null;
  const size = bytes => Number.isFinite(bytes) && bytes > 0 ? bytes >= 1048576 ? (bytes / 1048576).toFixed(1) + ' MB' : Math.max(1, Math.round(bytes / 1024)) + ' KB' : null;
  function renderNotes(notes) {
    if (typeof notes !== 'string' || !notes.trim()) return '<p class="update-notes-empty">No release notes were provided. See the official release for more information.</p>';
    const source = notes.slice(0, 24000);
    // Reuse the workspace's escaped Markdown renderer; never insert raw release HTML.
    return window.SeneschalMarkdown ? window.SeneschalMarkdown.render(source).replace(/<(\/?)(h[1-6])>/g, '<$1h5>') : '<p class="update-plain-notes">' + escape(source) + '</p>';
  }
  function releaseContent(info, engine) {
    const version = /^v?\d+\.\d+\.\d+(?:-beta\.\d+)?$/.test(info.version || '') ? info.version : '';
    const base = engine ? 'https://github.com/anomalyco/opencode/releases' : 'https://github.com/Rammeshgar/seneschal/releases';
    const releaseLink = version ? base + '/tag/' + encodeURIComponent(version.startsWith('v') ? version : 'v' + version) : base;
    const changes = Array.isArray(info.previousReleases) ? info.previousReleases.slice(0, 8) : [];
    const published = date(info.publishedAt), download = size(info.downloadBytes);
    const previous = changes.length ? '<details class="update-previous"><summary>Also included from earlier updates <span>(' + changes.length + (info.moreReleases ? '+' : '') + ')</span></summary>' + changes.map(entry => '<article class="update-previous-entry"><h5><bdi>' + escape(entry.version) + '</bdi>' + (date(entry.publishedAt) ? ' <small>' + escape(date(entry.publishedAt)) + '</small>' : '') + '</h5><div class="update-release-copy" lang="en" dir="auto">' + renderNotes(entry.notes) + '</div></article>').join('') + '</details>' : '';
    return `<div class="update-release-meta">${published ? `<div><span>Published</span><strong>${escape(published)}</strong></div>` : ''}${download ? `<div><span>Download size</span><strong><bdi>${escape(download)}</bdi></strong></div>` : ''}${info.prerelease === true ? '<div><span>Release channel</span><strong class="update-beta">Beta</strong></div>' : ''}</div>
      <section class="update-release-notes" aria-label="Release notes"><div class="update-notes-heading"><h4>${info.available ? 'What’s new' : 'Latest release notes'}</h4><a href="${releaseLink}" target="_blank" rel="noopener noreferrer">Official release ↗</a></div><div class="update-release-copy" lang="en" dir="auto">${renderNotes(info.notes)}</div>${previous}<a class="update-changelog-link" href="${engine ? base : 'https://github.com/Rammeshgar/seneschal/blob/main/CHANGELOG.md'}" target="_blank" rel="noopener noreferrer">Full changelog ↗</a></section>`;
  }
  async function request(path, method = 'GET') { const r = await fetch(path, { method, headers: { Accept: 'application/json' } }); if (r.status === 404) throw Error('This running Seneschal service does not support this action yet. Close and reopen Seneschal only; Windows does not need restarting.'); let data; try { data = await r.json(); } catch { throw Error('The service returned an unexpected response. Close and reopen Seneschal only, then retry.'); } if (!r.ok) throw Error(data.error || 'Request failed'); return data; }
  async function waitForUpdate(target, status) {
    const expected = target.replace(/^v/, '');
    const deadline = Date.now() + 180000;
    let sawRestart = false;
    while (Date.now() < deadline) {
      await new Promise(resolve => setTimeout(resolve, 1800));
      let info;
      try {
        const response = await fetch('/workspace/updates/status', { cache: 'no-store', signal: AbortSignal.timeout(3500), headers: { Accept: 'application/json' } });
        if (!response.ok) { sawRestart = true; continue; }
        info = await response.json();
      } catch { sawRestart = true; continue; }
      const last = info.lastUpdate;
      if (info.current === expected && last?.state === 'installed' && last.target.replace(/^v/, '') === expected) {
        status.textContent = 'Update installed and the new version is running. Reloading your workspace…';
        setTimeout(() => location.reload(), 1100);
        return;
      }
      if (sawRestart && !info.installing && last?.state === 'failed' && last.target.replace(/^v/, '') === expected) throw Error(last.message || 'The update failed. The previous version has been restarted.');
      status.textContent = sawRestart ? 'Waiting for Seneschal to start again…' : 'Installing the verified update. Please keep this window open…';
    }
    throw Error('Seneschal has not confirmed a restart. Open the desktop shortcut again and check the update status. Your local data and backup are retained.');
  }
  let opener;
  function open(title, button) { opener = button; document.querySelector('#settingsDialog').close(); dialog.querySelector('h2').textContent = title; dialog.showModal(); }
  dialog.querySelector('#maintenanceClose').onclick = () => dialog.close();
  dialog.onclose = () => { if (opener) { document.querySelector('#settingsDialog').showModal(); opener.focus(); } };
  const updates = document.querySelector('#settingsUpdatesButton');
  updates.onclick = () => {
    open('Seneschal and OpenCode updates', updates);
    body.innerHTML = '<section class="update-component update-app"><div class="update-component-heading"><h3>Seneschal application</h3><button type="button" class="secondary-button" id="checkAppUpdate">Check latest Seneschal release</button></div><div id="appUpdateResult"></div></section><section class="update-component update-engine"><div class="update-component-heading"><h3>OpenCode engine</h3><button type="button" class="secondary-button" id="checkEngineUpdate">Check latest OpenCode release</button></div><p>Checked separately from Seneschal. Updates stay on the installed major version; existing sessions and configuration are preserved.</p><div id="engineUpdateResult"></div></section>';
    async function checkComponent(engine) {
      const result = body.querySelector(engine ? '#engineUpdateResult' : '#appUpdateResult');
      const checker = body.querySelector(engine ? '#checkEngineUpdate' : '#checkAppUpdate');
      checker.disabled = true; result.setAttribute('aria-busy', 'true'); result.innerHTML = '<p role="status">Checking installed version and official releases…</p>';
      try {
        const info = await request(engine ? '/workspace/engine-updates/check' : '/workspace/updates/check');
        const allowed = engine ? info.available : info.installable;
        // A disabled action must explain why it cannot run, not resemble an active update.
        result.innerHTML = `<div class="update-version-strip"><div><span>Installed version</span><strong><bdi>${escape(info.current)}</bdi></strong></div><span class="update-version-arrow" aria-hidden="true">→</span><div><span>${engine ? 'Compatible release' : 'Latest release'}</span><strong><bdi>${escape(info.version)}</bdi></strong></div><span role="status" class="update-availability ${info.available ? 'available' : ''}">${info.available ? 'Update available.' : 'No newer compatible release found.'}</span></div>${info.message ? `<p class="update-notice">${escape(info.message)}</p>` : ''}${engine && info.latest !== info.version ? '<p class="update-notice">A newer major version exists but is not selected automatically.</p>' : ''}${releaseContent(info, engine)}<div class="update-install-row"><div><p>${engine ? 'Existing sessions and configuration are preserved.' : 'Your conversations and preferences stay intact. A backup is kept before installation.'}</p><p>Finish active tasks first.</p></div><button type="button" class="primary-button" ${allowed ? '' : 'disabled'}>${engine ? 'Update OpenCode engine' : 'Update Seneschal'}</button></div><p class="component-update-status" role="status"></p>`;
        const installButton = result.querySelector('.update-install-row button');
        if (!engine && info.lastUpdate?.state === 'failed') {
          const prior = document.createElement('p'); prior.className = 'update-notice'; prior.setAttribute('role', 'status'); prior.textContent = info.lastUpdate.message;
          result.querySelector('.update-version-strip').after(prior);
        }
        if (!allowed) installButton.textContent = info.available ? 'Update unavailable' : 'No update available';
        installButton.onclick = async event => {
          if (!confirm('Stop or finish running agent tasks before updating. Proceed with this update?')) return;
          event.target.disabled = true; checker.disabled = true;
          const status = result.querySelector('.component-update-status'); status.textContent = 'Downloading and installing…';
          try {
            const updated = await request(engine ? '/workspace/engine-updates/install' : '/workspace/updates/install', 'POST'); status.textContent = updated.message;
            if (!engine && updated.target) await waitForUpdate(updated.target, status);
          }
          catch (error) { status.textContent = error.message; event.target.disabled = false; }
          finally { checker.disabled = false; }
        };
      } catch (error) { result.replaceChildren(); const notice = document.createElement('p'); notice.setAttribute('role', 'alert'); notice.textContent = 'Check failed: ' + error.message; result.append(notice); }
      finally { result.setAttribute('aria-busy', 'false'); checker.disabled = false; }
    }
    body.querySelector('#checkAppUpdate').onclick = () => checkComponent(false);
    body.querySelector('#checkEngineUpdate').onclick = () => checkComponent(true);
    checkComponent(false); checkComponent(true);
  };
  document.querySelector('.browser-compose-group').hidden = true;
  document.querySelector('#modelCapability').hidden = true;
  const collapsePrompt = document.querySelector('#composerMinimizeButton');
  collapsePrompt.hidden = false;
  collapsePrompt.textContent = '⌄';
  collapsePrompt.title = 'Collapse prompt for reading';
  collapsePrompt.setAttribute('aria-expanded', 'true');
  collapsePrompt.setAttribute('aria-controls', 'promptInput');
})();
