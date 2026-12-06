(() => {
  'use strict';
  // A non-modal drawer: hidden controls are inert; Escape/outside selection closes it.
  function setupMobileNavigation(doc, view) {
    const sidebar = doc.querySelector('.sidebar'), home = doc.getElementById('homeButton');
    const head = sidebar?.querySelector('.sidebar-head-controls');
    if (!sidebar || !home || !head) return () => {};
    const toolsButton = doc.getElementById('workspaceToolsButton'), toolsPanel = doc.getElementById('workspaceToolsPanel');
    const originalPopover = toolsPanel?.getAttribute('popover') || 'auto';
    const toolsClose = toolsPanel ? doc.createElement('button') : null;
    if (toolsClose) {
      toolsClose.type = 'button'; toolsClose.className = 'remote-workspace-tools-close';
      toolsClose.textContent = 'Close Workspace tools'; toolsClose.setAttribute('aria-label', 'Close Workspace tools');
      toolsPanel.append(toolsClose);
    }
    const media = view.matchMedia('(max-width: 680px)');
    const toggle = doc.createElement('button');
    toggle.type = 'button'; toggle.className = 'remote-navigation-toggle';
    toggle.textContent = '☰'; toggle.title = 'Projects and sessions';
    home.before(toggle);
    home.setAttribute('aria-label', 'Open workspace home');
    const close = doc.createElement('button');
    close.type = 'button'; close.className = 'remote-sidebar-close';
    close.setAttribute('aria-label', 'Close projects and sessions'); close.textContent = '×';
    head.append(close);
    sidebar.id ||= 'remoteSidebar'; sidebar.setAttribute('aria-label', 'Projects and sessions');
    let isOpen = false;
    function sync() {
      const active = media.matches;
      const open = active && sidebar.classList.contains('open');
      const hadFocus = sidebar.contains(doc.activeElement);
      if (active && !open && toolsPanel?.matches(':popover-open')) toolsPanel.hidePopover();
      if (toolsPanel) {
        const popover = active ? 'manual' : originalPopover;
        if (toolsPanel.getAttribute('popover') !== popover) toolsPanel.setAttribute('popover', popover);
        if (active) toolsPanel.setAttribute('data-remote-persistent', '');
        else toolsPanel.removeAttribute('data-remote-persistent');
      }
      sidebar.inert = active && !open;
      toggle.setAttribute('aria-controls', sidebar.id);
      toggle.setAttribute('aria-expanded', String(open));
      toggle.setAttribute('aria-label', open ? 'Close projects and sessions' : 'Open projects and sessions');
      if (open && !isOpen) close.focus();
      if (!open && isOpen && hadFocus) (active ? toggle : home).focus();
      isOpen = open;
    }
    function setOpen(value) { sidebar.classList.toggle('open', value); sync(); }
    const onToggle = event => {
      if (!media.matches) return;
      event.preventDefault(); event.stopImmediatePropagation();
      doc.getElementById('inspector')?.classList.remove('open');
      setOpen(!sidebar.classList.contains('open'));
    };
    // Allow the app's home handler to clear its selected session and render the dashboard.
    const onHome = () => { if (media.matches) { setOpen(false); doc.getElementById('inspector')?.classList.remove('open'); } };
    const onClose = () => setOpen(false);
    const onToolsClose = () => { toolsPanel.hidePopover(); toolsButton?.focus(); };
    const onClick = event => {
      if (!media.matches || !sidebar.classList.contains('open')) return;
      // Tool dialogs may cover the menu; interacting with them must not dismiss it.
      if (toolsPanel?.contains(event.target) || event.target.closest('dialog')) return;
      if (!sidebar.contains(event.target) && !toggle.contains(event.target)) setOpen(false);
      else {
        const selected = event.target.closest('.session-open-button, .project-item, .rail-link, #newSessionButton, #addProjectButton');
        // Opening the nested popover is not navigation. Keep its ancestor interactive.
        if (selected && selected !== toolsButton) setOpen(false);
      }
    };
    const onKey = event => {
      if (event.key === 'Escape' && media.matches && sidebar.classList.contains('open') && !doc.querySelector('dialog[open]')) {
        event.preventDefault();
        if (toolsPanel?.matches(':popover-open')) onToolsClose();
        else setOpen(false);
      }
    };
    const onMedia = () => { if (!media.matches) sidebar.classList.remove('open'); sync(); };
    home.addEventListener('click', onHome, true); toggle.addEventListener('click', onToggle); close.addEventListener('click', onClose);
    toolsClose?.addEventListener('click', onToolsClose);
    // Tool handlers must run before their ancestor becomes inert.
    doc.addEventListener('click', onClick); doc.addEventListener('keydown', onKey);
    media.addEventListener('change', onMedia);
    const observer = new view.MutationObserver(sync);
    observer.observe(sidebar, { attributes: true, attributeFilter: ['class'] });
    sync();
    return () => {
      observer.disconnect(); media.removeEventListener('change', onMedia);
      toolsClose?.removeEventListener('click', onToolsClose); toolsClose?.remove();
      if (toolsPanel) { toolsPanel.removeAttribute('data-remote-persistent'); toolsPanel.setAttribute('popover', originalPopover); }
      home.removeEventListener('click', onHome, true); toggle.removeEventListener('click', onToggle); close.removeEventListener('click', onClose);
      doc.removeEventListener('click', onClick); doc.removeEventListener('keydown', onKey);
    };
  }
  function setupInspectorNavigation(doc, view) {
    const panel = doc.getElementById('inspector'), trigger = doc.getElementById('openInspectorButton'), close = doc.getElementById('closeInspectorButton');
    if (!panel || !trigger || !close) return () => {};
    const media = view.matchMedia('(max-width: 1120px)');
    let wasOpen = false;
    function sync() {
      const open = media.matches && panel.classList.contains('open');
      const hadFocus = panel.contains(doc.activeElement);
      panel.inert = media.matches && !open;
      trigger.hidden = open;
      trigger.setAttribute('aria-controls', panel.id);
      trigger.setAttribute('aria-expanded', String(open));
      close.setAttribute('aria-label', 'Close agent context');
      if (open && !wasOpen) close.focus({ preventScroll: true });
      if (!open && wasOpen && hadFocus && media.matches) {
        const destination = trigger.getClientRects?.().length === 0 ? doc.getElementById('phoneConversationMore') || trigger : trigger;
        destination.focus({ preventScroll: true });
      }
      wasOpen = open;
    }
    function setOpen(value) { panel.classList.toggle('open', value); sync(); }
    const onOpen = event => {
      if (!media.matches) return;
      event.preventDefault(); event.stopImmediatePropagation();
      doc.querySelector('.sidebar')?.classList.remove('open');
      setOpen(true);
    };
    const onClose = event => {
      if (!media.matches) return;
      event.preventDefault(); event.stopImmediatePropagation(); setOpen(false);
    };
    const onClick = event => {
      if (media.matches && panel.classList.contains('open') && !panel.contains(event.target) && !trigger.contains(event.target)) setOpen(false);
    };
    const onKey = event => {
      if (event.key === 'Escape' && media.matches && panel.classList.contains('open') && !doc.querySelector('dialog[open]')) { event.preventDefault(); setOpen(false); }
    };
    const onMedia = () => { if (!media.matches) panel.classList.remove('open'); sync(); };
    trigger.addEventListener('click', onOpen, true); close.addEventListener('click', onClose, true);
    doc.addEventListener('click', onClick, true); doc.addEventListener('keydown', onKey);
    media.addEventListener('change', onMedia);
    const observer = new view.MutationObserver(sync);
    observer.observe(panel, { attributes: true, attributeFilter: ['class'] }); sync();
    return () => {
      observer.disconnect(); media.removeEventListener('change', onMedia);
      trigger.removeEventListener('click', onOpen, true); close.removeEventListener('click', onClose, true);
      doc.removeEventListener('click', onClick, true); doc.removeEventListener('keydown', onKey);
    };
  }
  function setupPhoneChat(doc, view) {
    const by = id => doc.getElementById(id);
    const workspace = by('workspaceQuickButton'), quick = by('workspaceQuickPanel');
    const more = by('phoneConversationMore'), menu = by('phoneConversationPanel'), actions = by('phoneConversationActions');
    const top = doc.querySelector('.topbar'), chatActions = by('sessionHeaderDetails');
    const hostBar = doc.querySelector('.remote-host-bar'), theme = by('themeSwitch');
    const composerActions = doc.querySelector('.composer-top-actions'), voicePanel = by('voiceOptionsPanel');
    if (!workspace || !quick || !more || !menu || !actions || !top || !chatActions) return () => {};
    const media = view.matchMedia('(max-width: 680px)');
    const utilities = doc.createElement('div');
    utilities.className = 'phone-workspace-utilities';
    quick.append(utilities);
    const move = (node, parent, before = null) => {
      if (!node || !parent) return () => {};
      const marker = doc.createComment('desktop placement');
      node.before(marker);
      parent.insertBefore(node, before);
      return () => { marker.replaceWith(node); };
    };
    function setupLinks(container, entries, popover) {
      for (const [label, targetID, open] of entries) {
        const target = by(targetID);
        if (!target) continue;
        const button = doc.createElement('button');
        button.type = 'button'; button.textContent = label;
        button.addEventListener('click', () => {
          if (popover.matches(':popover-open')) popover.hidePopover();
          workspace.focus({ preventScroll: true });
          if (!open?.()) target.click();
        });
        container.append(button);
      }
    }
    const openFromWorkspace = name => () => {
      const feature = view[name];
      if (!feature?.open) return false;
      feature.open(workspace);
      return true;
    };
    setupLinks(utilities, [['Search workspace', 'commandButton'], ['Settings', 'settingsRailButton'],
      ['Activity', 'activityRailButton', openFromWorkspace('SeneschalActivity')],
      ['Wallpapers', 'motionSwitch', openFromWorkspace('SeneschalAtmosphere')], ['Refresh workspace', 'refreshButton']], quick);
    const fast = by('fastModeButton');
    if (fast) {
      const fastShortcut = doc.createElement('button'); fastShortcut.type = 'button'; fastShortcut.textContent = 'Fast processing';
      fastShortcut.addEventListener('click', () => fast.click());
      utilities.append(fastShortcut);
      const fastState = () => { fastShortcut.hidden = fast.hidden; fastShortcut.setAttribute('aria-pressed', fast.getAttribute('aria-pressed') || 'false'); };
      const observer = new view.MutationObserver(fastState);
      observer.observe(fast, { attributes: true, attributeFilter: ['hidden', 'aria-pressed'] });
      fastState();
      view.addEventListener('pagehide', event => { if (!event.persisted) observer.disconnect(); });
    }
    const onMoreToggle = () => {
      const open = menu.matches(':popover-open');
      more.setAttribute('aria-expanded', String(open));
      if (open) { view.SeneschalFeatureHelp?.hide?.(); menu.querySelector('header button')?.focus({ preventScroll: true }); }
    };
    const onAction = event => {
      if (event.target.closest('#sessionHeaderDetails button') && menu.matches(':popover-open')) { menu.hidePopover(); more.focus({ preventScroll: true }); }
    };
    menu.addEventListener('toggle', onMoreToggle);
    menu.addEventListener('click', onAction, true);
    let restore = [];
    function sync() {
      const phone = media.matches;
      if (phone === doc.body.classList.contains('phone-chat')) return;
      for (const panel of [menu, quick]) if (panel.matches(':popover-open')) panel.hidePopover();
      doc.body.classList.toggle('phone-chat', phone);
      more.hidden = !phone;
      by('phoneLatestSlot').hidden = !phone;
      for (const selector of ['.phone-home-icon', '.phone-context-icon', '.phone-latest-icon', '.phone-voice-icon']) {
        doc.querySelector(selector)?.toggleAttribute('hidden', !phone);
      }
      by('promptInput')?.setAttribute('placeholder', phone ? 'Message Seneschal…' : 'Describe the desired state, ask a question, or use / for commands…');
      if (phone) {
        restore = [move(by('openInspectorButton'), top), move(workspace, top), move(chatActions, actions),
          move(theme, hostBar, hostBar?.querySelector('form') || null),
          move(by('abortButton'), composerActions),
          move(by('sessionStatus'), doc.querySelector('#sessionHeader > div:first-child')),
          move(by('composerSizeButton'), by('composerOptionsPanel')),
          move(doc.querySelector('.chat-agent-activity'), quick),
          move(by('micButton'), voicePanel, voicePanel?.firstElementChild), move(by('talkButton'), voicePanel, voicePanel?.firstElementChild)];
        const promptOptions = by('composerOptionsPanel');
        if (promptOptions && by('composerMinimizeButton')) {
          const minimize = doc.createElement('button');
          minimize.type = 'button'; minimize.textContent = 'Collapse message input';
          minimize.addEventListener('click', () => {
            by('composerOptions').open = false;
            by('composerMinimizeButton').click();
            by('composerMinimizeButton').focus({ preventScroll: true });
          });
          promptOptions.append(minimize);
          restore.push(() => minimize.remove());
        }
        for (const [id, label] of [['renameSessionButton', 'Rename session'], ['moveSessionButton', 'Move to another project'],
          ['exportSessionButton', 'Export conversation'], ['sendSessionToBoardButton', 'Send to Agent Board'],
          ['openSessionVsCodeButton', 'Open in VS Code'], ['archivedMessagesButton', 'Archived messages'], ['deleteSessionButton', 'Delete conversation']]) {
          const button = by(id);
          if (!button) continue;
          const text = doc.createElement('span'); text.className = 'phone-action-label'; text.textContent = label;
          button.append(text);
          restore.push(() => text.remove());
        }
      } else {
        restore.forEach(undo => undo()); restore = [];
      }
      view.dispatchEvent(new view.Event('seneschal:phone-layout'));
    }
    media.addEventListener('change', sync); sync();
    return () => { media.removeEventListener('change', sync); menu.removeEventListener('toggle', onMoreToggle); menu.removeEventListener('click', onAction, true); };
  }
  // Export only pure UI setup for the isolated synthetic DOM regression fixture.
  if (typeof module !== 'undefined' && module.exports) { module.exports = { setupMobileNavigation, setupInspectorNavigation }; return; }
  document.body.classList.add('remote-client');
  const cleanupNavigation = setupMobileNavigation(document, window);
  const cleanupInspector = setupInspectorNavigation(document, window);
  const cleanupPhoneChat = setupPhoneChat(document, window);
  const hostOnly = ['classicButton', 'settingsClassicButton', 'settingsEngineButton', 'settingsProvidersButton', 'settingsBudgetButton', 'settingsUpdatesButton', 'settingsBackupsButton', 'backupNowButton', 'settingsDeepSeekButton', 'settingsBonsaiButton', 'settingsLocalModelButton', 'browserWindowButton', 'browserWindowCardButton', 'settingsVsCodeButton', 'settingsBlenderButton', 'approvalSaveButton'];
  function constrain() {
    for (const id of hostOnly) {
      const control = document.getElementById(id);
      if (control) {
        if (!control.disabled) control.disabled = true;
        if (!control.hasAttribute('data-remote-host-only')) { control.setAttribute('data-remote-host-only', ''); control.title = 'Use this control on the host PC.'; }
      }
    }
    for (const link of document.querySelectorAll('a[href]')) {
      let url; try { url = new URL(link.href); } catch { continue; }
      if (['localhost', '127.0.0.1', '[::1]'].includes(url.hostname) && !link.hasAttribute('data-remote-host-only')) {
        link.setAttribute('data-remote-host-only', ''); link.removeAttribute('href'); link.setAttribute('aria-disabled', 'true'); link.title = 'This dashboard is available on the host PC only.';
      }
    }
    for (const control of document.querySelectorAll('.activity-service-actions button, [data-save-instruction], [data-undo-instruction], [data-default-instruction]')) {
      if (!control.disabled) control.disabled = true;
      if (!control.hasAttribute('data-remote-host-only')) { control.setAttribute('data-remote-host-only', ''); control.title = 'Manage this setting on the host PC.'; }
    }
  }
  constrain();
  const logout = document.querySelector('form[action="/remote/logout"]');
  logout?.addEventListener('submit', event => {
    if (!confirm('Sign out and forget this browser? You will need a new pairing code. To stay paired, close the tab instead.')) event.preventDefault();
  });
  // UI hints only. The gateway independently denies PC-only requests.
  const observer = new MutationObserver(constrain); observer.observe(document.body, { childList: true, subtree: true, attributes: true, attributeFilter: ['disabled', 'href'] });
  let timer;
  const diagnosticsController = new AbortController();
  async function diagnoseLoading() {
    const routes = [['Engine', '/api/global/health'], ['Models', '/api/provider'], ['Sessions', '/api/session'], ['Project mapping', '/workspace/session-projects']];
    const timeout = setTimeout(() => diagnosticsController.abort(), 10000);
    try {
      const results = await Promise.all(routes.map(async ([label, route]) => {
        try {
          const response = await fetch(route, { credentials: 'same-origin', cache: 'no-store', signal: diagnosticsController.signal });
          const status = response.status;
          // Do not read conversation bodies or display account names, titles or credentials.
          if (response.body) await response.body.cancel();
          return response.ok ? '' : `${label} HTTP ${status}`;
        } catch { return `${label} unreachable`; }
      }));
      const failed = results.filter(Boolean);
      if (!failed.length) return;
      const notice = document.createElement('p');
      notice.className = 'remote-load-status'; notice.setAttribute('role', 'status');
      notice.textContent = `PC data could not load: ${failed.join('; ')}. Keep Seneschal open on the PC, then refresh. These are connection errors, not empty history.`;
      document.querySelector('.remote-host-bar')?.after(notice);
      const measure = () => document.documentElement.style.setProperty('--remote-status-height', `${notice.getBoundingClientRect().height}px`);
      measure();
      if (typeof ResizeObserver === 'function') { const sizes = new ResizeObserver(measure); sizes.observe(notice); addEventListener('pagehide', event => { if (!event.persisted) sizes.disconnect(); }); }
    } finally { clearTimeout(timeout); }
  }
  // The server decides expiry. A phone clock skew, sleep or temporary 502 must
  // never discard a draft or be mistaken for a revoked pairing.
  let checking = false, initialDiagnosis = false;
  async function checkPairing() {
    if (checking || document.hidden || navigator.onLine === false) return;
    checking = true;
    const controller = new AbortController(), timeout = setTimeout(() => controller.abort(), 10000);
    try {
      const response = await fetch('/remote/status', { credentials: 'same-origin', cache: 'no-store', signal: controller.signal });
      if (response.status === 401) {
        if (!document.getElementById('remotePairingNotice')) {
          const notice = document.createElement('p'); notice.id = 'remotePairingNotice'; notice.className = 'remote-load-status'; notice.setAttribute('role', 'alert');
          notice.append('This browser’s pairing could not be verified. Copy any unsent draft before reconnecting. ');
          const link = document.createElement('a'); link.href = '/remote/pair'; link.textContent = 'Reconnect this browser'; notice.append(link);
          document.querySelector('.remote-host-bar')?.after(notice);
          const measure = () => document.documentElement.style.setProperty('--remote-status-height', `${notice.getBoundingClientRect().height}px`);
          measure();
          if (typeof ResizeObserver === 'function') { const sizes = new ResizeObserver(measure); sizes.observe(notice); addEventListener('pagehide', event => { if (!event.persisted) sizes.disconnect(); }); }
        }
        return;
      }
      if (!response.ok) return;
      const status = await response.json();
      const bar = document.querySelector('.remote-host-bar');
      if (bar) bar.title = `This browser expires at ${new Date(status.expiresAt).toLocaleString()}. Files and tools belong to the PC, not this phone.`;
      if (!initialDiagnosis) { initialDiagnosis = true; diagnoseLoading().catch(() => {}); }
    } catch { /* Connection recovery is read-only; never resubmit a task. */ }
    finally { clearTimeout(timeout); checking = false; }
  }
  void checkPairing();
  const heartbeat = setInterval(checkPairing, 30000);
  addEventListener('online', checkPairing);
  addEventListener('pageshow', checkPairing);
  document.addEventListener('visibilitychange', checkPairing);
  // A cached Back/Forward return keeps the same controls; only a final exit tears them down.
  addEventListener('pagehide', event => { if (event.persisted) return; clearInterval(heartbeat); clearTimeout(timer); removeEventListener('online', checkPairing); removeEventListener('pageshow', checkPairing); document.removeEventListener('visibilitychange', checkPairing); observer.disconnect(); cleanupNavigation(); cleanupInspector(); cleanupPhoneChat(); diagnosticsController.abort(); });
})();
