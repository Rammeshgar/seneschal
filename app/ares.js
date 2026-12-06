(function (root) {
  'use strict';
  let view, enabled = true, paused = false, motionStyle = 'expressive', stage = 'Idle', analyser = null, generation = 0, initialized = false, nodes, sampler, loading = false, failed = false, floatingHome, loadAttempt = 0, loadDeadline;
  const performanceStyles = new Set(['expressive','professional','minimal']);
  function setMotionStyle(value) {
    motionStyle = performanceStyles.has(value) ? value : 'expressive';
    try { localStorage.setItem('seneschal-ares-motion-style.v1', motionStyle); } catch {}
    view?.setMotionStyle?.(motionStyle);
    if (root.CustomEvent && root.dispatchEvent) root.dispatchEvent(new root.CustomEvent('seneschal:companion-motion'));
  }
  // The voice state and the engine state describe different things. Never let
  // the end of playback reset the status of an active chat (or vice versa).
  const statusLabels = Object.freeze({ idle:'Idle', working:'Agent working', reading:'Reading project material', researching:'Researching information', building:'Making changes', planning:'Organizing a plan', 'using-tools':'Using tools', 'tool-finished':'Tool finished', 'awaiting-approval':'Approval needed', 'awaiting-answer':'Answer needed', 'turn-ended':'Turn ended', error:'Agent reported an error', retrying:'Retrying', reconnecting:'Connection unavailable', listening:'Listening', speaking:'Speaking', 'preparing-voice':'Preparing voice', transcribing:'Transcribing', ready:'Ready', 'mic-muted':'Mic muted', thinking:'Thinking' });
  function statusLabel(state) { const label = Object.hasOwn(statusLabels, state) ? statusLabels[state] : statusLabels.idle; return root.SeneschalI18n?.t(label) || label; }
  const voiceStatus = Object.freeze({ Idle:'idle', Listening:'listening', Thinking:'thinking', Speaking:'speaking', 'Preparing voice':'preparing-voice', Transcribing:'transcribing', Ready:'ready', 'Mic muted':'mic-muted' });
  let agentSession = '', phase = 'idle', observedWork = false, transient = '', statusTimer = 0, reportedStatus, compactStatus, lastVisualState;
  const openTools = new Map();
  // Recognize only exact known tool categories. Never retain a tool's name,
  // arguments, output, or user content in the companion or its desktop feed.
  const toolActivities = Object.freeze({read:'reading',glob:'reading',grep:'reading',list:'reading',websearch:'researching',webfetch:'researching',write:'building',edit:'building',apply_patch:'building',todowrite:'planning',todoread:'planning'});
  const toolActivity = name => typeof name === 'string' && Object.hasOwn(toolActivities, name) ? toolActivities[name] : '';
  function activeToolActivity() {
    // Concurrent unlike tool categories should not imply a specific action.
    const categories = new Set(openTools.values());
    return categories.size === 1 ? categories.values().next().value : 'using-tools';
  }
  const clearTransient = () => { root.clearTimeout?.(statusTimer); statusTimer = 0; transient = ''; };
  function setTransient(value, duration) {
    clearTransient(); transient = value;
    statusTimer = root.setTimeout?.(() => { transient = ''; statusTimer = 0; refreshStatus(); }, duration);
  }
  function selectAgentSession(id) {
    const next = typeof id === 'string' ? id : '';
    if (next === agentSession) return;
    clearTransient(); agentSession = next; phase = 'idle'; observedWork = false; openTools.clear(); refreshStatus();
  }
  function currentEngineStatus(status) {
    const value = typeof status === 'string' ? status : status?.type || status?.status;
    if (value === 'retry') return 'retrying';
    if (value === 'busy' || value === 'running') return 'working';
    if (value === 'idle') return 'idle';
    return '';
  }
  function syncPhase(value, observed = false) {
    if (!value) return;
    if (value === 'idle') {
      // Only a native observed active -> idle transition can acknowledge the
      // end of a turn. A failed delivery, snapshot, or abort is not success.
      if (observed && observedWork && phase !== 'error') setTransient('turn-ended', 5000);
      observedWork = false; openTools.clear();
      if (transient === 'tool-finished') clearTransient();
      if (phase !== 'error') phase = 'idle';
    } else {
      if (!observed && (phase === 'error' || transient === 'turn-ended')) return;
      if (observed) observedWork = true;
      if (transient === 'turn-ended') clearTransient();
      phase = value;
    }
  }
  function onAgentContext(event) {
    const detail = event.detail || {}; if (typeof detail.sessionId !== 'string' || !detail.sessionId) return;
    selectAgentSession(detail.sessionId); syncPhase(currentEngineStatus(detail.status)); refreshStatus();
  }
  function onAgentEvent(event) {
    const payload = event.detail || {}, properties = payload.properties || {}, part = properties.part || {};
    const id = part.sessionID || properties.sessionID || properties.info?.sessionID;
    // A user may deliberately inspect the mascot while a decision is already
    // waiting. A newly requested decision returns them to the conversation.
    if (maximized && (payload.type === 'permission.asked' || (payload.type === 'question.asked' && id === agentSession))) {
      leaveStage(); layout();
    }
    if (!agentSession || id !== agentSession) return;
    if (payload.type === 'session.status') syncPhase(currentEngineStatus(properties.status), true);
    else if (payload.type === 'session.idle') syncPhase('idle', true);
    else if (payload.type === 'session.error') { clearTransient(); openTools.clear(); observedWork = false; phase = 'error'; }
    else if (payload.type === 'message.part.updated' && part.type === 'tool') {
      // Keep only bounded ephemeral IDs and fixed activity categories.
      const key = typeof (part.id || part.callID) === 'string' ? (part.id || part.callID) : '';
      const status = part.state?.status;
      if (key && key.length <= 256 && (status === 'pending' || status === 'running')) {
        if (openTools.size < 64 || openTools.has(key)) openTools.set(key, toolActivity(part.tool) || openTools.get(key) || 'using-tools');
        observedWork = true; clearTransient(); phase = 'working';
      } else if (key && (status === 'completed' || status === 'error')) {
        const wasOpen = openTools.delete(key);
        if (wasOpen && !openTools.size && status === 'completed') setTransient('tool-finished', 2300);
      }
    } else if (payload.type === 'message.part.removed' && typeof properties.partID === 'string') openTools.delete(properties.partID);
    refreshStatus();
  }
  function statusSnapshot() {
    const approval = document.getElementById('permissionDock');
    const question = document.getElementById('questionDock');
    const answer = question?.querySelector?.('button[aria-haspopup="dialog"]:not([hidden])');
    const connection = document.getElementById('connectionPill');
    // A disconnected stream cannot establish that a PC task stopped. The
    // question dock may be visible on a fetch failure too; only its genuine
    // Answer button is evidence that a question is available.
    const connectionLabel = connection?.querySelector?.('span')?.textContent;
    const liveLabel = root.SeneschalI18n?.t('Live') || 'Live';
    const unavailable = (agentSession || approval && !approval.hidden) && connection && (!connection.classList?.contains('online') || (connectionLabel && connectionLabel !== 'Live' && connectionLabel !== liveLabel));
    const state = unavailable ? 'reconnecting' : approval && !approval.hidden ? 'awaiting-approval' : question && !question.hidden && answer ? 'awaiting-answer' : phase === 'error' ? 'error' : ['Speaking', 'Transcribing', 'Preparing voice'].includes(stage) ? voiceStatus[stage] : phase === 'retrying' ? 'retrying' : openTools.size ? activeToolActivity() : transient === 'tool-finished' && phase === 'working' ? transient : phase === 'working' ? 'working' : transient === 'turn-ended' ? transient : voiceStatus[stage] || 'idle';
    const label = statusLabel(state);
    return { state, label };
  }
  function refreshStatus() {
    const snapshot = statusSnapshot();
    if (!reportedStatus || reportedStatus.state !== snapshot.state || reportedStatus.label !== snapshot.label) {
      reportedStatus = snapshot;
      // This is the entire read-only export for optional secondary views.
      if (root.CustomEvent && root.dispatchEvent) root.dispatchEvent(new root.CustomEvent('seneschal:companion-status', { detail: { ...snapshot } }));
    }
    if (!nodes) return;
    // An urgent decision always owns the body performance. Speech may still
    // animate the mouth without replacing the approval gesture.
    const visualState = snapshot.state;
    view?.setSpeaking?.(stage === 'Speaking');
    if (visualState !== lastVisualState) { lastVisualState = visualState; view?.setState(visualState); }
    nodes.panel.setAttribute('data-agent-state', snapshot.state);
    nodes.toggle.setAttribute('data-agent-state', snapshot.state);
    const toggleLabel = enabled ? 'Hide Seneschal companion' : 'Show Seneschal companion';
    const accessibleToggle = `${root.SeneschalI18n?.t(toggleLabel) || toggleLabel} · ${snapshot.label}`;
    if (nodes.toggle.getAttribute?.('aria-label') !== accessibleToggle) nodes.toggle.setAttribute('aria-label', accessibleToggle);
    if (compactStatus && compactStatus.textContent !== snapshot.label) compactStatus.textContent = snapshot.label;
    const rawLabel = gesture?.kind === 'move' && gesture.moved && sidebarDrop(gesture.last) ? 'Release to dock in sidebar' : failed ? failure : loading ? 'Loading Seneschal…' : statusLabels[snapshot.state];
    const label = root.SeneschalI18n?.t(rawLabel) || rawLabel;
    if (nodes.status.textContent !== label) {
      if (root.SeneschalI18n?.setText) root.SeneschalI18n.setText(nodes.status, rawLabel);
      else nodes.status.textContent = label;
    }
  }
  const failure = 'Seneschal could not load. Voice still works. Check browser 3D support; after an update, restart Seneschal when tasks finish and reload.';
  const preference = { get() { try { return localStorage.getItem('seneschal-ares-visible') !== 'false'; } catch { return true; } }, set(value) { try { localStorage.setItem('seneschal-ares-visible', String(value)); } catch {} } };
  const reduced = root.matchMedia?.('(prefers-reduced-motion: reduce)');
  const MIN_WIDTH = 260; // Room for four controls plus the 44px resize handle.
  const defaults = () => ({ floating: false, dockSide: 'right', width: MIN_WIDTH, height: 260, x: 1, y: 1, minimized: false, yaw: 0, pitch: 0 });
  const clamp = (value, low, high) => Math.max(low, Math.min(high, value));
  let settings = defaults(), maximized = false, stageContext = null, folded = false, gesture = null, orbitGesture = null, rendered, onScreen = true, reservation = '', geometryKey = '', dragPreview;
  let readingRevision = 0, keepLatest = false, previousReading = null;
  function readingMetrics(scroll) {
    if (!scroll || !Number.isFinite(scroll.scrollHeight) || !Number.isFinite(scroll.scrollTop)) return null;
    return { top: scroll.scrollTop, height: scroll.clientHeight, gap: scroll.scrollHeight - scroll.clientHeight - scroll.scrollTop };
  }
  function rememberReading(scroll) { previousReading = readingMetrics(scroll); }
  function stopReadingRestore() { readingRevision++; keepLatest = false; const scroll = document.getElementById('messageScroll'); if (scroll) { scroll.style.overflowAnchor = ''; rememberReading(scroll); } }
  function readLayout() {
    try {
      const value = JSON.parse(localStorage.getItem('seneschal-ares-layout') || 'null');
      if (!value || typeof value !== 'object') return defaults();
      return { floating: value.floating === true, dockSide: value.dockSide === 'left' ? 'left' : 'right', minimized: value.minimized === true,
        width: Number.isFinite(value.width) ? clamp(value.width, MIN_WIDTH, 420) : MIN_WIDTH,
        height: Number.isFinite(value.height) ? clamp(value.height, 190, 500) : 260,
        x: Number.isFinite(value.x) ? clamp(value.x, 0, 1) : 1, y: Number.isFinite(value.y) ? clamp(value.y, 0, 1) : 1,
        yaw: Number.isFinite(value.yaw) ? clamp(value.yaw, -Math.PI, Math.PI) : 0, pitch: Number.isFinite(value.pitch) ? clamp(value.pitch, -1.15, 1.15) : 0 };
    } catch { return defaults(); }
  }
  function saveLayout() { try { localStorage.setItem('seneschal-ares-layout', JSON.stringify(settings)); } catch {} }
  function closeLayoutMenu() { if (nodes.layoutPanel.matches?.(':popover-open')) nodes.layoutPanel.hidePopover(); }
  function level() {
    if (!analyser) return -1;
    if (!sampler || sampler.length !== analyser.fftSize) sampler = new Float32Array(analyser.fftSize);
    try { analyser.getFloatTimeDomainData(sampler); } catch { return 0; }
    let energy = 0; for (const value of sampler) energy += value * value;
    return Math.min(1, Math.sqrt(energy / sampler.length) * 6);
  }
  function bounds() {
    const viewport = root.visualViewport, form = nodes.form.getBoundingClientRect(), header = document.getElementById('sessionHeader')?.getBoundingClientRect();
    const conversation = document.querySelector?.('.conversation-panel')?.getBoundingClientRect();
    const content = document.querySelector?.('.conversation-content')?.getBoundingClientRect();
    const history = document.querySelector?.('.conversation-history')?.getBoundingClientRect();
    const compactSlot = document.getElementById('aresCompactSlot');
    // Measure the history's unobstructed area. A previously folded inline card
    // pushes the history down; remove its own contribution when deciding whether
    // there is room to restore the side lane. This avoids layout oscillation.
    const historyTop = history?.height ? (compactSlot?.getBoundingClientRect?.().height > 0 && content ? content.top : history.top) : content?.top || conversation?.top || 0;
    const left = Math.max(viewport?.offsetLeft || 0, conversation?.left || 0) + 8, top = Math.max((viewport?.offsetTop || 0) + 8, header?.bottom || 60, historyTop) + 8;
    // Only the small drag preview crosses the boundary; the real companion
    // keeps its reservation and never jumps over the input during a gesture.
    const right = Math.min(root.innerWidth, (viewport?.offsetLeft || 0) + (viewport?.width || root.innerWidth), conversation?.right || root.innerWidth) - 8;
    // The approval/questions region is between history and composer. A
    // floating mascot belongs beside the history only, never on a decision.
    const liveDecision = document.querySelector?.('#permissionDock:not([hidden]), #questionDock:not([hidden])')?.getBoundingClientRect?.();
    const bottom = Math.min((viewport?.offsetTop || 0) + (viewport?.height || root.innerHeight) - 8, form.top - 8,
      history?.height ? history.bottom - 8 : Infinity, liveDecision?.top > top ? liveDecision.top - 8 : Infinity);
    return { left, top, width: Math.max(0, right - left), height: Math.max(0, bottom - top) };
  }
  function sidebarVisible(side) {
    const shell=document.getElementById('appShell'),element=side==='left'?document.querySelector?.('.sidebar'):document.getElementById('inspector');
    return element?.classList.contains('open') || (root.innerWidth>(side==='left'?680:1120) && !shell?.classList.contains(`${side}-panel-collapsed`) && !shell?.classList.contains('message-maximized'));
  }
  function sidebarDrop(point) {
    if(!point)return '';
    for(const side of ['left','right']) {const element=side==='left'?document.querySelector?.('.sidebar'):document.getElementById('inspector'),rect=element?.getBoundingClientRect();if(sidebarVisible(side)&&rect&&point.x>=rect.left&&point.x<=rect.right&&point.y>=rect.top&&point.y<=rect.bottom)return side;}
    return '';
  }
  function reserveMessages(side, width) {
    const scroll = document.getElementById('messageScroll'), list = document.getElementById('messageList');
    if (!scroll || !list) return;
    const welcome=document.getElementById('welcomeView'), homeVisible=(welcome && !welcome.hidden)||Boolean(document.querySelector?.('.creator-page-open'));
    const available = (homeVisible ? document.querySelector?.('.conversation-content')?.clientWidth : scroll.clientWidth) || 0, start = side === 'left' ? width + 24 : 48, end = side === 'right' ? width + 64 : 48;
    const messageLimit=Number(root.getComputedStyle?.(document.documentElement)?.getPropertyValue('--workspace-content-width')?.replace('px',''))||880;
    const messageWidth = Math.max(0, Math.min(messageLimit, available - start - end));
    const left = clamp((available - messageLimit) / 2, start, Math.max(start, available - end - messageWidth));
    const next = side ? `${left}|${messageWidth}|${homeVisible}` : '';
    for(const welcome of [document.getElementById('welcomeView'),document.getElementById('creatorWorkspacePage')].filter(Boolean)) {welcome.classList.toggle('companion-home-reserved',Boolean(side));welcome.style.setProperty('--companion-home-left',`${side==='left'?width+24:24}px`);welcome.style.setProperty('--companion-home-width',`${Math.max(0,available-(side==='left'?width+48:width+88))}px`);}
    if (reservation === next) return;
    reservation = next;
    scroll.classList.toggle('companion-reserved', Boolean(side));
    scroll.style.setProperty('--companion-message-left', `${left}px`);
    scroll.style.setProperty('--companion-message-width', `${messageWidth}px`);
  }
  function layoutContext() {
    const approval = document.getElementById('permissionDock'), question = document.getElementById('questionDock'), badge = document.getElementById('compactPermissionBadge');
    // Only the visible decision flags and the existing display counters are
    // needed. Never copy approval targets, requests, or conversation content.
    return {
      approval: Boolean(approval && !approval.hidden),
      answer: Boolean(question && !question.hidden),
      approvalCount: badge && !badge.hidden ? badge.textContent : '',
      answerStatus: question && !question.hidden ? question.querySelector?.('[role="status"]')?.textContent || '' : '',
      surface: Boolean(document.querySelector?.('dialog[open]:not(#aresStage), #modelPickerMenu:not([hidden])')),
      sidebar: Boolean(document.querySelector?.('.sidebar.open')),
      inspector: Boolean(root.innerWidth <= 1120 && document.getElementById('inspector')?.classList?.contains('open')),
      options: Boolean(root.innerWidth <= 680 && document.getElementById('composerOptions')?.open),
    };
  }
  function newDecision(context) {
    return stageContext && ((context.approval && (!stageContext.approval || context.approvalCount !== stageContext.approvalCount)) ||
      (context.answer && (!stageContext.answer || context.answerStatus !== stageContext.answerStatus)));
  }
  function enterStage() {
    if (settings.minimized) { settings.minimized = false; saveLayout(); }
    maximized = true;
    stageContext = layoutContext();
  }
  function leaveStage() { maximized = false; stageContext = null; }
  const translated = value => root.SeneschalI18n?.t(value) || value;
  function updateLayoutControls() {
    const minimizeLabel = folded ? 'Restore Seneschal' : 'Minimize Seneschal';
    nodes.minimize.setAttribute('aria-expanded', String(!folded));
    nodes.minimize.setAttribute('aria-label', translated(minimizeLabel));
    nodes.minimize.title = translated(minimizeLabel);
    const minimizeGlyph = folded ? '□' : '−';
    if (nodes.minimize.textContent !== minimizeGlyph) nodes.minimize.textContent = minimizeGlyph;
    const maximizeLabel = maximized ? 'Return to chat' : 'Maximize Seneschal';
    nodes.maximize.setAttribute('aria-pressed', String(maximized));
    nodes.maximize.setAttribute('aria-label', translated(maximizeLabel));
    nodes.maximize.title = translated(maximized ? 'Return to chat (Escape)' : 'Maximize Seneschal');
    const maximizeText = maximized ? translated('Return to chat') : '⛶';
    if (nodes.maximize.textContent !== maximizeText) nodes.maximize.textContent = maximizeText;
  }
  function layout() {
    if (!nodes) return;
    const readingScroll = document.getElementById('messageScroll'), readingList = document.getElementById('messageList');
    const currentReading = readingMetrics(readingScroll);
    // A decision may shrink the viewport before its mutation observer runs.
    // Preserve the prior follow position if the user was already at the end.
    const following = keepLatest || Boolean(currentReading && (currentReading.gap < 60 ||
      (previousReading && previousReading.gap < 60 && previousReading.height !== currentReading.height && Math.abs(previousReading.top - currentReading.top) < 3)));
    const edge = readingScroll?.getBoundingClientRect().top;
    const anchor = [...(readingList?.children || [])].find(node => node.getBoundingClientRect().bottom > edge + 1);
    const anchorTop = anchor?.getBoundingClientRect().top;
    const inspector = document.getElementById('inspector'), slot = document.getElementById(settings.dockSide==='left'?'aresLeftSidebarSlot':'aresSidebarSlot');
    const context = layoutContext();
    // Stage visibility and stage state must always settle together; moving a
    // hidden panel into a closed dialog was the previous dead-end bug.
    const forcedReturn = maximized && (!enabled || document.hidden || context.surface || newDecision(context) ||
      (context.sidebar && !stageContext?.sidebar) || (context.inspector && !stageContext?.inspector) || (context.options && !stageContext?.options));
    if (forcedReturn) leaveStage();
    else if (maximized) stageContext = context;
    const docked = !maximized && !settings.floating && Boolean(slot && sidebarVisible(settings.dockSide));
    const decisionPending = context.approval || context.answer;
    const area = bounds(), sideRoom = area.width >= MIN_WIDTH + 540 && area.height >= (decisionPending ? 174 : 210);
    const width = Math.min(clamp(settings.width, MIN_WIDTH, 420), area.width, sideRoom ? area.width - 540 : area.width);
    // Keep an actual side lane even during a pending decision when there is
    // room. On narrow/short layouts use one small header, not a full-width
    // empty band above the transcript. The saved position is unchanged.
    const compact = !maximized && !docked && (settings.minimized || !sideRoom);
    let compactSlot = document.getElementById('aresCompactSlot');
    if (!compactSlot) {
      compactSlot = document.createElement('div'); compactSlot.id = 'aresCompactSlot'; compactSlot.className = 'ares-compact-slot';
      document.querySelector?.('.conversation-content')?.prepend(compactSlot);
    }
    const compactPreview = compact && !document.body?.classList?.contains('phone-chat') && !decisionPending && !settings.minimized && area.width <= 680 &&
      (root.visualViewport?.height || root.innerHeight) >= 640 && area.height >= 360;
    folded = !maximized && (settings.minimized || (compact && !compactPreview));
    const destination = maximized ? nodes.stage : docked ? slot : compact ? compactSlot : floatingHome;
    if (destination && nodes.panel.parentNode !== destination) destination.appendChild(nodes.panel);
    nodes.panel.classList?.toggle('ares-docked', docked);
    nodes.panel.classList?.toggle('ares-minimized', settings.minimized && !maximized);
    nodes.panel.classList?.toggle('ares-maximized', maximized);
    nodes.panel.classList?.toggle('ares-compact', compact);
    nodes.panel.classList?.toggle('ares-compact-preview',compactPreview);
    nodes.panel.classList?.toggle('ares-short-lane',!failed && !maximized && !docked && !compact && area.height < 210);
    const dropReady = gesture?.kind === 'move' && gesture.moved && sidebarDrop(gesture.last);
    inspector?.classList?.toggle('ares-drop-target', dropReady==='right');
    document.querySelector?.('.sidebar')?.classList.toggle('ares-drop-target',dropReady==='left');
    refreshStatus();
    const height = settings.minimized && !maximized ? 46 : Math.min(settings.height, area.height);
    const side = settings.x < .5 ? 'left' : 'right';
    const left = side === 'left' ? area.left : area.left + Math.max(0, area.width - width - 40), top = area.top + Math.max(0, area.height - height) * settings.y;
    // A deliberate full screen remains open for decisions already visible at
    // entry. Its labelled Return button and Escape both restore the chat.
    const obstructed = context.surface || (!docked && !maximized && (context.sidebar || context.options || (context.inspector && !gesture?.moved)));
    const visible = enabled && (docked || maximized || compact || sideRoom) && !document.hidden && !obstructed;
    // Temporary occlusion leaves the lane intact; hiding/minimizing releases it.
    reserveMessages(enabled && !docked && !maximized && !compact ? side : '', width);
    nodes.panel.hidden = !visible;
    Object.assign(nodes.panel.style, { width: `${width}px`, height: `${height}px`, left: `${left}px`, top: `${top}px`, right: 'auto', bottom: 'auto' });
    if (compactPreview) nodes.panel.style.setProperty('--ares-preview-height', `${clamp(area.height - 176, 168, 200)}px`);
    const nextGeometry = `${enabled}|${visible}|${docked}|${compact}|${compactPreview}|${maximized}|${reservation}|${Math.round(area.height)}`;
    if (geometryKey !== nextGeometry && readingScroll) {
      geometryKey = nextGeometry;
      const revision = ++readingRevision; keepLatest = following;
      readingScroll.style.overflowAnchor = 'none';
      const restore = () => {
        if (revision !== readingRevision) return;
        const top = following ? readingScroll.scrollHeight : anchor ? readingScroll.scrollTop + anchor.getBoundingClientRect().top - anchorTop : readingScroll.scrollTop;
        if (readingScroll.scrollTo) readingScroll.scrollTo({ top, behavior: 'instant' }); else readingScroll.scrollTop = top;
        rememberReading(readingScroll);
      };
      restore();
      // Flex layout and the browser's native anchoring settle after reparenting.
      // One bounded follow-up keeps the same reading position; no scroll loop.
      if (root.requestAnimationFrame) root.requestAnimationFrame(() => { restore(); root.requestAnimationFrame(() => { if (revision === readingRevision) { keepLatest = false; readingScroll.style.overflowAnchor = ''; } }); });
      else { keepLatest = false; readingScroll.style.overflowAnchor = ''; }
    } else rememberReading(readingScroll);
    if (maximized && visible && !nodes.stage.open) nodes.stage.showModal?.();
    if ((!maximized || !visible) && nodes.stage.open) nodes.stage.close?.();
    updateLayoutControls();
    if (forcedReturn && visible && !context.surface) nodes.maximize.focus({ preventScroll: true });
    const rect = docked || compact ? nodes.panel.getBoundingClientRect() : { left, top, width, height };
    rendered = { left: rect.left, top: rect.top, width: rect.width, height: rect.height };
    nodes.drag.disabled = maximized;
    nodes.drag.setAttribute('aria-label',translated(folded?'Restore Seneschal':'Move Seneschal; drag or use arrow keys')); nodes.drag.title = translated(folded?'Restore Seneschal':'Drag to move; arrow keys also move'); nodes.resize.hidden = docked || maximized || compact || settings.minimized;
    nodes.layoutButton.hidden = maximized; nodes.talk.hidden = !maximized;
    nodes.cameraHome.hidden = !maximized;
    nodes.feedback.hidden = !maximized;
    view?.setVisible(visible && !folded && (maximized || onScreen));
    view?.resize();
  }
  function refresh() {
    if (!nodes) return;
    nodes.toggle.setAttribute('aria-pressed', String(enabled));
    const toggleState = document.getElementById('aresToggleState'); if (toggleState) toggleState.textContent = enabled ? 'On' : 'Off';
    nodes.enabled.checked = enabled;
    if (nodes.retry) nodes.retry.hidden = !failed;
    nodes.motion.setAttribute('aria-pressed', String(paused)); nodes.motion.textContent = paused ? '▶' : 'Ⅱ'; nodes.motion.setAttribute('aria-label', paused ? 'Resume Seneschal motion' : 'Pause Seneschal motion');
    nodes.talk.textContent = stage === 'Idle' ? 'Start Talk' : 'Stop Talk';
    nodes.feedback.textContent = document.getElementById('voiceFeedback')?.textContent || 'Uses your current conversation and voice service.';
    view?.setPaused(paused || Boolean(reduced?.matches));
    refreshStatus();
    view?.setCamera?.(settings.yaw, settings.pitch);
    layout();
  }
  async function show(value, loadScene = () => import(`/workspace/ares-scene.js?attempt=${++loadAttempt}`)) {
    enabled = Boolean(value); preference.set(enabled); generation++; const turn = generation;
    root.clearTimeout?.(loadDeadline);
    loading = enabled; failed = false;
    if (!enabled) { gesture = null; orbitGesture = null; leaveStage(); closeLayoutMenu(); view?.dispose(); view = null; nodes.host.replaceChildren(); refresh(); return; }
    refresh(); nodes.status.textContent = 'Loading Seneschal…';
    loadDeadline = root.setTimeout?.(() => {
      if (enabled && turn === generation && loading) { generation++; loading = false; failed = true; view?.dispose(); view = null; refresh(); }
    }, 35000);
    try {
      const module = await loadScene(); if (!enabled || turn !== generation) return;
      view?.dispose(); lastVisualState = undefined;
      view = module.createAresView(nodes.host, { level, ready() { if (enabled && turn === generation) { root.clearTimeout?.(loadDeadline); loading = false; refresh(); } }, error() { if (enabled && turn === generation) { root.clearTimeout?.(loadDeadline); loading = false; failed = true; refresh(); } } });
      view.setMotionStyle?.(motionStyle);
      refresh();
    } catch { if (enabled && turn === generation) { root.clearTimeout?.(loadDeadline); loading = false; failed = true; refresh(); } }
  }
  function setState(value) {
    stage = ['Listening', 'Thinking', 'Speaking', 'Preparing voice', 'Transcribing', 'Ready', 'Mic muted'].includes(value) ? value : 'Idle';
    if (nodes) nodes.talk.textContent = stage === 'Idle' ? 'Start Talk' : 'Stop Talk';
    refreshStatus();
  }
  function setAnalyser(value) { analyser = value || null; sampler = null; }
  function place(rect) {
    const area = bounds(); settings.floating = true;
    settings.width = Math.min(clamp(rect.width, MIN_WIDTH, 420), area.width);
    if (!settings.minimized) settings.height = Math.min(clamp(rect.height, 190, 500), Math.max(190, area.height));
    const height = settings.minimized ? 46 : Math.min(settings.height, area.height);
    settings.x = area.width > settings.width ? clamp((rect.left - area.left) / (area.width - settings.width), 0, 1) : 0;
    settings.y = area.height > height ? clamp((rect.top - area.top) / (area.height - height), 0, 1) : 0;
    layout();
  }
  function finishGesture(cancelled) {
    if (!gesture) return;
    const previous = gesture, finalRect = { ...rendered }; gesture = null;
    if (cancelled || !previous.moved) settings = previous.saved;
    else if (previous.kind === 'move' && sidebarDrop(previous.last)) { settings.floating = false; settings.dockSide=sidebarDrop(previous.last); }
    else if (previous.kind === 'move') {
      const area = bounds(), point = previous.last;
      place({ ...finalRect, left: point.x < area.left + area.width / 2 ? area.left : area.left + area.width - finalRect.width, top: point.y - 24 });
    } else place(finalRect);
    dragPreview?.remove(); dragPreview = null;
    try { previous.node.releasePointerCapture?.(previous.id); } catch {}
    layout(); if (!cancelled) saveLayout();
  }
  function adjust(kind, direction, step = 24) {
    if (kind === 'move' && ['left', 'right'].includes(direction)) { settings.floating = true; settings.x = direction === 'left' ? 0 : 1; layout(); saveLayout(); return; }
    const rect = { ...rendered }, x = direction === 'left' ? -step : direction === 'right' ? step : 0, y = direction === 'up' ? -step : direction === 'down' ? step : 0;
    place(kind === 'move' ? { ...rect, left: rect.left + x, top: rect.top + y } : { ...rect, width: rect.width + x, height: rect.height + y }); saveLayout();
  }
  function bindGeometry(node, kind) {
    let suppressClickUntil = 0, openedSizeMenu = false;
    node.addEventListener('pointerdown', event => {
      if (maximized || nodes.panel.classList.contains('ares-compact') || event.isPrimary === false || (event.button !== undefined && event.button !== 0)) return;
      event.preventDefault(); closeLayoutMenu();
      const rect = { ...rendered }, saved = { ...settings };
      gesture = { kind, id: event.pointerId, node, x: event.clientX, y: event.clientY, rect, saved };
      try { node.setPointerCapture?.(event.pointerId); } catch { finishGesture(true); }
    });
    node.addEventListener('pointermove', event => {
      if (!gesture || gesture.node !== node || gesture.id !== event.pointerId) return;
      const dx = event.clientX - gesture.x, dy = event.clientY - gesture.y;
      if (!gesture.moved && Math.hypot(dx, dy) < 3) return;
      if (!gesture.moved) {
        gesture.moved = true;
        if (kind === 'resize') { place(gesture.rect); gesture.rect = { ...rendered }; }
        try { node.setPointerCapture?.(event.pointerId); } catch { finishGesture(true); return; }
      }
      const rect = gesture.rect;
      gesture.last = { x: event.clientX, y: event.clientY };
      if (kind === 'move') {
        if (!dragPreview) { dragPreview = document.createElement('div'); dragPreview.className = 'ares-drag-preview'; dragPreview.setAttribute('aria-hidden', 'true'); document.body.append(dragPreview); }
        dragPreview.textContent = root.SeneschalI18n?.t(sidebarDrop(gesture.last) ? 'Release to dock in sidebar' : 'Release to place beside messages') || (sidebarDrop(gesture.last) ? 'Release to dock in sidebar' : 'Release to place beside messages');
        dragPreview.style.transform = `translate(${clamp(event.clientX - 90, 8, root.innerWidth - 210)}px, ${clamp(event.clientY + 16, 8, root.innerHeight - 54)}px)`;
        layout();
      } else place({ ...rect, width: rect.width + dx, height: rect.height + dy });
    });
    node.addEventListener('pointerup', event => {
      if (!event || gesture?.id === event.pointerId) {
        if (kind === 'resize' && gesture?.moved) suppressClickUntil = Date.now() + 500;
        finishGesture(false);
      }
    });
    node.addEventListener('pointercancel', event => { if (!event || gesture?.id === event.pointerId) finishGesture(true); });
    node.addEventListener('lostpointercapture', event => { if ((!event || gesture?.id === event.pointerId) && !node.hasPointerCapture?.(event?.pointerId)) finishGesture(true); });
    node.addEventListener('keydown', event => {
      if (maximized || !['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown'].includes(event.key)) return;
      event.preventDefault(); event.stopPropagation(); adjust(kind, event.key.replace('Arrow', '').toLowerCase(), event.shiftKey ? 32 : 12);
    });
    if (kind === 'resize') {
      node.addEventListener('click', event => {
        // Pointer-up emits a click after dragging. Only a real click or keyboard
        // activation should open options; it must not interrupt a resize gesture.
        if (event?.detail > 0 && Date.now() < suppressClickUntil) { suppressClickUntil = 0; return; }
        openedSizeMenu = true;
        if (!nodes.layoutPanel.matches?.(':popover-open')) nodes.layoutPanel.showPopover?.();
        nodes.layoutPanel.querySelector?.('[data-ares-size="1"]')?.focus({ preventScroll: true });
      });
      nodes.layoutPanel.addEventListener('toggle', () => {
        const open = Boolean(nodes.layoutPanel.matches?.(':popover-open'));
        node.setAttribute('aria-expanded', String(open));
        if (!open && openedSizeMenu) {
          openedSizeMenu = false;
          if (!node.hidden && !nodes.panel.hidden) node.focus({ preventScroll: true });
        }
      });
    }
  }
  function setCamera(yaw, pitch, persist = false) {
    settings.yaw = ((yaw + Math.PI) % (Math.PI * 2) + Math.PI * 2) % (Math.PI * 2) - Math.PI;
    settings.pitch = clamp(pitch, -1.15, 1.15);
    view?.setCamera?.(settings.yaw, settings.pitch); if (persist) saveLayout();
  }
  function finishOrbit(cancelled) {
    if (!orbitGesture) return;
    const previous = orbitGesture; orbitGesture = null;
    if (cancelled) setCamera(previous.yaw, previous.pitch);
    try { nodes.host.releasePointerCapture?.(previous.id); } catch {}
    if (!cancelled) saveLayout();
  }
  function orbitStep(direction) {
    setCamera(settings.yaw + (direction === 'left' ? -0.26 : direction === 'right' ? 0.26 : 0), settings.pitch + (direction === 'up' ? 0.18 : direction === 'down' ? -0.18 : 0), true);
  }
  function init({ loadScene } = {}) {
    if (initialized) return;
    const ids = { toggle: 'aresToggle', enabled: 'aresEnabled', panel: 'aresCompanion', host: 'aresCanvas', status: 'aresStatus', close: 'aresClose', motion: 'aresMotion', form: 'composerForm', retry: 'aresRetry', drag: 'aresDrag', resize: 'aresResize', minimize: 'aresMinimize', maximize: 'aresMaximize', reset: 'aresReset', stage: 'aresStage', layoutButton: 'aresLayoutButton', layoutPanel: 'aresLayoutPanel', talk: 'aresTalk', feedback: 'aresVoiceFeedback', dock: 'aresDock', cameraReset: 'aresCameraReset', cameraHome: 'aresCameraHome' };
    nodes = Object.fromEntries(Object.entries(ids).map(([key, id]) => [key, document.getElementById(id)]));
    if (Object.values(nodes).some(node => !node)) { nodes = null; return; }
    if (nodes.drag.append) {
      compactStatus = document.createElement('span'); compactStatus.className = 'ares-compact-status'; compactStatus.setAttribute('aria-hidden', 'true'); nodes.drag.append(compactStatus);
    }
    root.addEventListener('seneschal-session-selected', event => selectAgentSession(event.detail));
    root.addEventListener('seneschal-progress-context', onAgentContext);
    root.addEventListener('seneschal-progress-turn-start', event => {
      if (event.detail !== agentSession) return;
      clearTransient(); openTools.clear(); observedWork = false; phase = 'working'; refreshStatus();
    });
    root.addEventListener('seneschal-activity', onAgentEvent);
    root.addEventListener('seneschal:languagechange', refreshStatus);
    initialized = true; enabled = preference.get(); settings = readLayout(); floatingHome = nodes.panel.parentNode;
    try { const saved = localStorage.getItem('seneschal-ares-motion-style.v1'); if (performanceStyles.has(saved)) motionStyle = saved; } catch {}
    const motionChoice = document.getElementById('aresPerformanceStyle');
    if (motionChoice) { motionChoice.value = motionStyle; motionChoice.addEventListener('change', () => setMotionStyle(motionChoice.value)); }
    // Move existing layouts to the new sidebar home once. Explicit visibility,
    // minimization and camera preferences survive; subsequent dragging persists.
    try {
      if (localStorage.getItem('seneschal-ares-dock-layout') !== 'top-v1') {
        settings.floating = false; saveLayout(); localStorage.setItem('seneschal-ares-dock-layout', 'top-v1');
      }
    } catch {}
    function reveal() {
      if (root.innerWidth <= 680) {
        const options = document.getElementById('composerOptions'); if (options) options.open = false;
        const voice = document.getElementById('voiceOptionsPanel'); if (voice?.matches?.(':popover-open')) voice.hidePopover();
        enterStage(); refresh();
      } else if (settings.minimized) {
        settings.minimized = false; saveLayout(); refresh();
      }
      layout(); document.getElementById(settings.dockSide==='left'?'aresLeftSidebarSlot':'aresSidebarSlot')?.scrollIntoView?.({ block: 'nearest' });
    }
    function restoreCompanion() {
      closeLayoutMenu(); finishGesture(true);
      if (settings.minimized) { settings.minimized = false; saveLayout(); }
      refresh();
      // An automatic fold means the transcript cannot spare a real card.
      // Restore must still reveal the actual character, using the deliberate
      // full-screen stage with a clear way back to any pending decision.
      if (folded) { enterStage(); refresh(); nodes.maximize.focus({ preventScroll: true }); }
    }
    const phoneLauncher = document.getElementById('phoneMascotButton');
    function returnToChat() {
      leaveStage(); refresh();
      if (phoneLauncher?.getClientRects?.().length) phoneLauncher.focus({ preventScroll: true });
      else if (!nodes.panel.hidden) nodes.maximize.focus({ preventScroll: true });
    }
    phoneLauncher?.addEventListener('click', () => {
      if (!enabled || failed) void show(true, loadScene);
      reveal();
      if (nodes.stage.open) nodes.maximize.focus({ preventScroll: true });
    });
    nodes.drag.addEventListener('click',()=>{if(folded)restoreCompanion();else if(nodes.panel.classList.contains('ares-compact-preview')){enterStage();refresh();nodes.maximize.focus({preventScroll:true});}});
    nodes.toggle.addEventListener('click', () => { const next = !enabled; void show(next, loadScene); if (next) reveal(); });
    nodes.enabled.addEventListener('change', () => { void show(nodes.enabled.checked, loadScene); if (nodes.enabled.checked) reveal(); });
    nodes.retry.addEventListener('click', () => { void show(true, loadScene); reveal(); });
    nodes.close.addEventListener('click', () => {
      void show(false, loadScene);
      (phoneLauncher?.getClientRects?.().length ? phoneLauncher : nodes.toggle).focus({ preventScroll: true });
    });
    nodes.panel.addEventListener('keydown', event => {
      if (event.key !== 'Escape') return;
      event.stopPropagation(); if (nodes.layoutPanel.matches?.(':popover-open')) return;
      event.preventDefault();
      if (gesture) finishGesture(true);
      else if (orbitGesture) finishOrbit(true);
      else if (maximized) returnToChat();
      else { void show(false, loadScene); nodes.toggle.focus({ preventScroll: true }); }
    });
    nodes.stage.addEventListener('cancel', event => { event.preventDefault(); returnToChat(); });
    nodes.stage.addEventListener('keydown', event => {
      if (event.key !== 'Tab') return;
      const controls = [...nodes.stage.querySelectorAll('button:not([disabled]):not([hidden]),select:not([disabled]):not([hidden]),input:not([disabled]):not([hidden]),a[href]')].filter(control => control.getClientRects().length);
      const target = event.shiftKey && document.activeElement === controls[0] ? controls.at(-1) : !event.shiftKey && document.activeElement === controls.at(-1) ? controls[0] : null;
      if (target) { event.preventDefault(); target.focus({ preventScroll: true }); }
    });
    nodes.motion.addEventListener('click', () => { paused = !paused; refresh(); });
    nodes.minimize.addEventListener('click', () => { if (folded) { restoreCompanion(); return; } closeLayoutMenu(); settings.minimized = true; leaveStage(); saveLayout(); refresh(); });
    nodes.maximize.addEventListener('click', () => { closeLayoutMenu(); finishGesture(true); if (maximized) { returnToChat(); return; } enterStage(); refresh(); nodes.maximize.focus({ preventScroll: true }); });
    nodes.reset.addEventListener('click', () => { settings = { ...defaults(), yaw: settings.yaw, pitch: settings.pitch }; closeLayoutMenu(); saveLayout(); refresh(); nodes.drag.focus({ preventScroll: true }); });
    function dock(side) {
      closeLayoutMenu();settings.floating=false;settings.minimized=false;settings.dockSide=side;
      if(side==='left') {
        if(root.innerWidth<=680) {const sidebar=document.querySelector?.('.sidebar');sidebar?.classList.add('open');}
        else if(document.getElementById('appShell')?.classList.contains('left-panel-collapsed'))document.getElementById('leftPanelToggle')?.click();
      } else if(root.innerWidth<=1120)document.getElementById('openInspectorButton')?.click();
      else if(document.getElementById('appShell')?.classList.contains('right-panel-collapsed'))document.getElementById('rightPanelToggle')?.click();
      saveLayout();refresh();nodes.drag.focus({preventScroll:true});
    }
    nodes.dock.addEventListener('click',()=>dock('right'));
    document.getElementById('aresDockLeft')?.addEventListener('click',()=>dock('left'));
    nodes.cameraReset.addEventListener('click', () => setCamera(0, 0, true));
    nodes.cameraHome.addEventListener('click', () => setCamera(0, 0, true));
    nodes.talk.addEventListener('click', () => { document.getElementById('talkButton')?.click(); });
    bindGeometry(nodes.drag, 'move'); bindGeometry(nodes.resize, 'resize');
    nodes.host.addEventListener('pointerdown', event => {
      if (event.isPrimary === false || (event.button !== undefined && event.button !== 0)) return;
      event.preventDefault(); orbitGesture = { id: event.pointerId, x: event.clientX, y: event.clientY, yaw: settings.yaw, pitch: settings.pitch };
      try { nodes.host.setPointerCapture?.(event.pointerId); } catch { finishOrbit(true); }
    });
    nodes.host.addEventListener('pointermove', event => { if (orbitGesture?.id === event.pointerId) setCamera(orbitGesture.yaw - (event.clientX - orbitGesture.x) * 0.012, orbitGesture.pitch + (event.clientY - orbitGesture.y) * 0.009); });
    nodes.host.addEventListener('pointerup', event => { if (orbitGesture?.id === event.pointerId) finishOrbit(false); });
    for (const type of ['pointercancel', 'lostpointercapture']) nodes.host.addEventListener(type, event => { if (orbitGesture?.id === event.pointerId) finishOrbit(true); });
    nodes.host.addEventListener('keydown', event => { if (['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown'].includes(event.key)) { event.preventDefault(); event.stopPropagation(); orbitStep(event.key.replace('Arrow', '').toLowerCase()); } });
    for (const button of document.querySelectorAll?.('[data-ares-move]') || []) button.addEventListener('click', () => adjust('move', button.dataset.aresMove));
    for (const button of document.querySelectorAll?.('[data-ares-size]') || []) button.addEventListener('click', () => { const step = Number(button.dataset.aresSize) * 24; place({ ...rendered, width: rendered.width + step, height: rendered.height + step }); saveLayout(); });
    for (const button of document.querySelectorAll?.('[data-ares-orbit]') || []) button.addEventListener('click', () => orbitStep(button.dataset.aresOrbit));
    root.addEventListener('seneschal:layoutchange',layout);
    root.addEventListener('resize', () => { finishGesture(true); finishOrbit(true); layout(); }); root.visualViewport?.addEventListener('resize', layout);
    const readingScroll = document.getElementById('messageScroll');
    for (const type of ['wheel', 'touchstart', 'pointerdown', 'keydown']) readingScroll?.addEventListener(type, stopReadingRestore, { passive: true });
    readingScroll?.addEventListener('scroll', () => {
      // Scroll events caused by a pre-observer layout resize should not
      // erase the earlier latest-message reading position.
      if (!previousReading || previousReading.height === readingScroll.clientHeight) rememberReading(readingScroll);
    }, { passive: true });
    document.addEventListener('visibilitychange', refresh); reduced?.addEventListener('change', refresh);
    if (root.ResizeObserver) {
      const observer = new root.ResizeObserver(layout);
      for (const element of [nodes.form, document.getElementById('conversationBottom'), document.querySelector?.('.conversation-history')].filter(Boolean)) observer.observe(element);
    }
    if (root.IntersectionObserver) new root.IntersectionObserver(entries => {
      onScreen = entries.some(entry => entry.isIntersecting);
      view?.setVisible((maximized || onScreen) && !nodes.panel.hidden && !folded);
    }).observe(nodes.panel);
    if (root.MutationObserver) {
      const observer = new root.MutationObserver(layout);
      for (const element of document.querySelectorAll('dialog:not(#aresStage), #permissionDock, #questionDock, #modelPickerMenu, #inspector, #composerOptions, #appShell, .sidebar, body, #welcomeView, #messageScroll, #sessionHeader')) observer.observe(element, { attributes: true, attributeFilter: ['hidden', 'open', 'class'] });
      // Polling can discover more requests while the decision dock remains
      // open. Observe the existing public counters as well as visibility.
      const approvalBadge = document.getElementById('compactPermissionBadge');
      if (approvalBadge) observer.observe(approvalBadge, { attributes: true, attributeFilter: ['hidden'], childList: true, characterData: true, subtree: true });
      const questionStatus = document.getElementById('questionDock')?.querySelector('[role="status"]');
      if (questionStatus) observer.observe(questionStatus, { childList: true, characterData: true, subtree: true });
      const feedback = document.getElementById('voiceFeedback');
      if (feedback) new root.MutationObserver(() => { nodes.feedback.textContent = feedback.textContent; }).observe(feedback, { childList: true, characterData: true, subtree: true });
      const stateObserver = new root.MutationObserver(refreshStatus);
      for (const id of ['permissionDock', 'questionDock', 'connectionPill']) {
        const element = document.getElementById(id);
        if (element) stateObserver.observe(element, { attributes: true, attributeFilter: ['hidden', 'class', 'aria-haspopup'], childList: true, characterData: id === 'connectionPill', subtree: id !== 'permissionDock' });
      }
    }
    root.addEventListener('beforeunload', () => { generation++; root.clearTimeout?.(loadDeadline); clearTransient(); view?.dispose(); analyser = null; });
    refresh(); if (enabled) void show(true, loadScene);
  }
  root.SeneschalAres = { init, setState, setAnalyser, statusSnapshot, statusLabel, motionStyle: () => motionStyle };
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', () => init(), { once: true }); else init();
})(window);
