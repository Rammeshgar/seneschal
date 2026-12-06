"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");
const root = path.join(__dirname, "..");
const read = file => fs.readFileSync(path.join(root, "app", file), "utf8");
const markup = read("index.html");
const css = read("workspace-controls.css");

test("compact chat header preserves title, live status, Stop and restore outside collapsible extras", () => {
  const header = markup.slice(markup.indexOf('id="sessionHeader"'), markup.indexOf('id="pinnedMessageShelf"'));
  const details = header.match(/<div\b[^>]*id="sessionHeaderDetails"[^>]*>([\s\S]*?)<\/div>/)?.[1];
  assert.ok(details, "extra actions have a dedicated collapsible container");
  const fixed = header.replace(details, "");
  for (const id of ["sessionTitle", "sessionStatus", "abortButton", "sessionHeaderToggle"]) {
    assert.ok(fixed.includes(`id="${id}"`), `${id} must remain reachable with extras minimized`);
    assert.ok(!details.includes(`id="${id}"`));
  }
  for (const id of ["renameSessionButton", "moveSessionButton", "exportSessionButton", "sendSessionToBoardButton", "openSessionVsCodeButton", "deleteSessionButton", "archivedMessagesButton"]) {
    assert.ok(details.includes(`id="${id}"`), `${id} is an optional header action`);
  }
  const toggle = header.match(/<button\b[^>]*id="sessionHeaderToggle"[^>]*>/)?.[0];
  assert.ok(toggle);
  assert.match(toggle, /type="button"/);
  assert.match(toggle, /aria-expanded="true"/);
  assert.match(toggle, /aria-controls="sessionHeaderDetails"/);
  assert.match(toggle, /aria-label="[^"]+"/);
});

test("compact header owns narrow layout, hidden details and reduced-motion behavior", () => {
  assert.match(css, /\.session-action-details\[hidden\]\s*\{[^}]*display\s*:\s*none/);
  assert.match(css, /\.session-header\.is-compact\s*\{[^}]*grid-template-columns\s*:\s*minmax\(0,1fr\)\s+auto/);
  assert.match(css, /@media\(max-width:680px\)\s*\{[\s\S]*?\.session-action-details\s*\{[^}]*overflow-x\s*:\s*auto/);
  assert.match(css, /@media\(prefers-reduced-motion:reduce\)\s*\{[^\n]*#sessionHeaderToggle\s+svg\s*\{[^}]*transition\s*:\s*none/);
});

test("desktop-companion toggle is accessible directly from the mascot header", () => {
  const companion = markup.slice(markup.indexOf('id="aresCompanion"'), markup.indexOf('id="aresRetry"'));
  const header = companion.match(/<header>([\s\S]*?)<\/header>/)?.[1];
  assert.ok(header);
  const direct = header.match(/<button\b[^>]*id="aresDesktopPresence"[^>]*>([\s\S]*?)<\/button>/)?.[0];
  assert.ok(direct, "desktop activation must not require opening the Layout menu");
  assert.match(direct, /type="button"/);
  assert.match(direct, /aria-pressed="false"/);
  assert.match(direct, /aria-label="Desktop companion"/);
  assert.match(direct, /aria-describedby="aresDesktopPresenceHint"/);
  assert.match(direct, /<svg\b[^>]*aria-hidden="true"/);
  assert.match(direct, /data-desktop-state="off"/);
  assert.match(direct, /data-desktop-on-mark/);
  assert.match(direct, /data-desktop-alert-mark/);
  assert.match(direct, /<span data-desktop-label>Desktop off<\/span>/);
  assert.match(markup, /<button\b[^>]*id="aresDesktopPresenceMenu"[^>]*aria-pressed="false"[^>]*aria-describedby="aresDesktopPresenceHint"/);
  assert.match(markup, /<p\b[^>]*id="aresDesktopPresenceHint"[^>]*role="status"[^>]*aria-live="polite"/);
  const companionCSS = read("ares.css");
  assert.match(read("styles.css"), /\[hidden\]\s*\{\s*display:\s*none\s*!important/);
  assert.match(companionCSS, /\.ares-desktop-presence\[aria-pressed="true"\][^{]*\{[^}]*border-color/);
  assert.match(companionCSS, /\.ares-desktop-presence\[data-connection="unknown"\][^{]*\{[^}]*border-color/);
  assert.match(companionCSS, /\.ares-desktop-presence\s+:is\(\[data-desktop-on-mark\],\[data-desktop-alert-mark\]\)\s*\{[^}]*display:none/);
  assert.match(companionCSS, /\.ares-desktop-presence:is\(\[data-desktop-state="visible"\],\[data-desktop-state="hidden"\]\)\s+\[data-desktop-on-mark\]\s*\{[^}]*display:inline/);
  assert.match(companionCSS, /@container\s*\(max-width:\s*380px\)\s*\{\s*\.ares-desktop-presence\s*\[data-desktop-label\]\s*\{[^}]*display:\s*none/);
});

// Small, deterministic DOM and native-controller client fixture. No live
// browser, server, engine, desktop window, renderer, microphone or network is
// accessed. The Windows window itself requires separate integration tests.
class Target {
  constructor() { this.listeners = new Map(); }
  addEventListener(type, fn, options = {}) {
    const list = this.listeners.get(type) || [];
    list.push({ fn, once: Boolean(options.once) }); this.listeners.set(type, list);
  }
  removeEventListener(type, fn) { this.listeners.set(type, (this.listeners.get(type) || []).filter(entry => entry.fn !== fn)); }
  emit(type, detail) {
    for (const entry of [...(this.listeners.get(type) || [])]) {
      if (entry.once) this.removeEventListener(type, entry.fn);
      entry.fn({ type, detail, currentTarget: this });
    }
  }
}
class Element extends Target {
  constructor(tag = "div", id = "") {
    super(); this.tagName = tag.toUpperCase(); this.id = id; this.hidden = false; this.disabled = false;
    this.dataset = {}; this.attributes = new Map(); this.children = []; this.textContent = "";
    const names = new Set(); this.classList = { contains: value => names.has(value), add: value => names.add(value), toggle: (value, force) => { if (force) names.add(value); else names.delete(value); } };
  }
  setAttribute(name, value) { this.attributes.set(name, String(value)); }
  getAttribute(name) { return this.attributes.get(name) ?? null; }
  querySelector(selector) { return selector === '[data-desktop-label]' ? this.children.find(node => 'desktopLabel' in node.dataset) || null : null; }
  append(...nodes) { this.children.push(...nodes); }
  remove() { this.removed = true; }
  replaceChildren(...nodes) { this.children = nodes; }
  matches() { return false; }
  find(id) { return this.id === id ? this : this.children.map(node => node.find(id)).find(Boolean); }
  walk() { return [this, ...this.children.flatMap(node => node.walk())]; }
  click() { if (!this.disabled) this.emit("click"); }
}
const pause = () => new Promise(resolve => setImmediate(resolve));

let pageSequence=0;
function fixture({ hostname = "127.0.0.1", protocol = "http:", remote = false, supported = true, active = false, enabled=active, restorePending=false, visible=active?false:null, focused=true, storage = new Map() } = {}) {
  const nodes = new Map();
  const add = id => { const element = new Element("div", id); nodes.set(id, element); return element; };
  for (const id of ["sessionHeader", "sessionHeaderDetails", "sessionHeaderToggle", "aresDesktopPresence", "aresDesktopPresenceMenu", "aresDesktopPresenceHint", "aresMotion", "aresLayoutPanel", "toastRegion"]) add(id);
  for (const id of ["aresDesktopPresence", "aresDesktopPresenceMenu", "aresDesktopPresenceHint"]) nodes.get(id).hidden = true;
  const label = new Element("span"); label.dataset.desktopLabel = ""; nodes.get("aresDesktopPresence").append(label);
  const doc = Object.assign(new Target(), { documentElement: new Element("html"), body: new Element("body"), getElementById: id => nodes.get(id), createElement: tag => new Element(tag), hidden:false, focused, hasFocus(){return this.focused;} });
  doc.documentElement.lang = "en"; doc.documentElement.dir = "ltr";
  if (remote) doc.body.classList.add("remote-client");
  const root = new Target(), reduced = new Target();
  reduced.matches = false;
  const observers = [], calls = { requests: [], changed: 0, intervals: [], timeouts: [] };
  const controller = { supported, active, enabled, restorePending, visible, fail: null, blocked: null, missing: false, deferVisibility:false, gate:null };
  let state = { state: "working", label: "Agent working" };
  root.location = { hostname, protocol };
  const clientId=(++pageSequence).toString(16).padStart(32,'0');
  root.crypto={randomUUID:()=>clientId};
  root.localStorage = { getItem: key => storage.get(key) ?? null, setItem: (key, value) => storage.set(key, value) };
  root.matchMedia = () => reduced;
  root.SeneschalAres = { statusSnapshot: () => state, motionStyle: () => controller.style || 'expressive' };
  root.MutationObserver = class { constructor(callback) { this.callback = callback; this.disconnected = false; observers.push(this); } observe() {} disconnect() { this.disconnected = true; } };
  root.setInterval = (fn, delay) => { calls.intervals.push({ fn, delay }); return calls.intervals.length; };
  root.setTimeout = (fn, delay) => { calls.timeouts.push({ fn, delay, cancelled:false }); return calls.timeouts.length; };
  root.clearTimeout = id => { if(calls.timeouts[id-1])calls.timeouts[id-1].cancelled=true; };
  root.fetch = async (url, options) => {
    const body = JSON.parse(options.body); calls.requests.push({ url, options, body });
    if (controller.fail === body.action) throw Error("Synthetic network error");
    if(controller.gate?.action===body.action){const gate=controller.gate;controller.gate=null;await gate.promise;}
    if (controller.blocked !== body.action) {
      if (body.action === "start" && controller.supported) {controller.enabled=true;controller.active=true;controller.restorePending=false;}
      if (body.action === "resume" && controller.supported && controller.enabled && controller.restorePending) {controller.active=true;controller.restorePending=false;}
      if (body.action === "stop") {controller.enabled=false;controller.active=false;controller.restorePending=false;controller.visible=null;}
      if(controller.active&&typeof body.workspaceFocused==='boolean'&&!controller.deferVisibility)controller.visible=!body.workspaceFocused;
    }
    return { ok: true, json: async () => controller.missing ? {} : { supported: controller.supported, active: controller.active, enabled:controller.enabled, restorePending:controller.restorePending, visible:controller.visible } };
  };
  const controls = read("workspace-controls.js");
  const start = controls.indexOf("  const isPersian="), end = controls.indexOf("  // Only ordinary panels", start);
  assert.ok(start >= 0 && end > start);
  const extracted = controls.slice(start, end);
  const context = vm.createContext({ doc, root, $: id => nodes.get(id), changed: () => calls.changed++, AbortSignal });
  vm.runInContext(extracted, context);
  return { context, doc, nodes, root, reduced, storage, calls, observers, controller, clientId,
    emitState: value => { state = value; root.emit("seneschal:companion-status", value); },
    heartbeat: () => calls.intervals[0].fn(),
    deferNext: action=>{let release;const promise=new Promise(resolve=>release=resolve);controller.gate={action,promise};return release;},
    confirmVisibility:()=>{const timer=calls.timeouts.findLast(timer=>timer.delay===1000&&!timer.cancelled);assert.ok(timer,'a bounded visibility confirmation was scheduled');timer.cancelled=true;timer.fn();},
    bodies: () => calls.requests.map(call => call.body),
    button: nodes.get("aresDesktopPresence"), menu: nodes.get("aresDesktopPresenceMenu"), hint: nodes.get("aresDesktopPresenceHint"),
    label, toast: () => nodes.get("toastRegion").children.at(-1),
  };
}

function expectSnapshot(f, expected, body=f.bodies().at(-1)) {
  const {clientId,focusVersion,...display}=body;
  assert.equal(clientId,f.clientId);assert.match(clientId,/^[a-zA-Z0-9]{16,64}$/);
  assert.ok(Number.isSafeInteger(focusVersion)&&focusVersion>0);
  assert.deepEqual(display,{workspaceFocused:true,...expected});
  return focusVersion;
}

test("header toggle persists browser preference and updates accessible labels on language change", () => {
  const f = fixture(); f.context.initSessionHeader();
  const header = f.nodes.get("sessionHeader"), details = f.nodes.get("sessionHeaderDetails"), button = f.nodes.get("sessionHeaderToggle");
  assert.equal(details.hidden, false); assert.equal(button.getAttribute("aria-expanded"), "true");
  button.click();
  assert.equal(header.classList.contains("is-compact"), true); assert.equal(details.hidden, true);
  assert.equal(button.getAttribute("aria-expanded"), "false"); assert.match(button.getAttribute("aria-label"), /Restore/i);
  assert.equal(f.storage.get("seneschal-chat-header-collapsed.v1"), "1"); assert.equal(f.calls.changed, 1);
  f.doc.documentElement.lang = "fa"; f.root.emit("seneschal:languagechange");
  assert.match(button.getAttribute("aria-label"), /[\u0600-\u06ff]/);
  const restored = fixture({ storage: f.storage }); restored.context.initSessionHeader();
  assert.equal(restored.nodes.get("sessionHeaderDetails").hidden, true, "new page restores compact preference");
  restored.nodes.get("sessionHeaderToggle").click();
  assert.equal(restored.nodes.get("sessionHeaderDetails").hidden, false); assert.equal(f.storage.get("seneschal-chat-header-collapsed.v1"), "0");
});

test("desktop companion is explicit opt-in, with a disabled checking state and readiness guidance", async () => {
  const f = fixture(); f.context.initDesktopCompanion();
  assert.equal(f.button.disabled, true);
  assert.equal(f.menu.disabled, true);
  assert.match(f.hint.textContent, /Checking/i);
  await pause();
  assert.equal(f.button.hidden, false); assert.equal(f.menu.hidden, false); assert.equal(f.hint.hidden, false);
  assert.equal(f.button.disabled, false); assert.equal(f.button.getAttribute("aria-pressed"), "false");
  assert.equal(f.label.textContent, "Desktop off");
  assert.equal(f.button.dataset.desktopState,"off");
  assert.match(f.hint.textContent, /minimize|switch/i);
  assert.deepEqual(f.bodies(), [{ action: "status" }]);
  assert.equal(f.calls.intervals[0].delay, 25000);
  f.emitState({ state: "working", label: "synthetic message" }); await pause();
  f.heartbeat(); await pause();
  assert.deepEqual(f.bodies(), [{ action: "status" }, { action: "status" }]);
  f.button.click(); await pause();
  assert.equal(f.controller.active, true);
  assert.equal(f.button.getAttribute("aria-pressed"), "true");
  assert.equal(f.menu.getAttribute("aria-pressed"), "true");
  assert.match(f.menu.textContent, /Turn off/i); assert.match(f.toast().textContent, /companion is on/i);
  assert.equal(f.button.dataset.desktopState,"hidden");
  assert.equal(f.label.textContent,"Desktop on");
  expectSnapshot(f,{ action: "start", state: "working", motion: true, language: "en", style:"expressive" });
  const request = f.calls.requests.at(-1);
  assert.equal(request.url, "/workspace/desktop-companion"); assert.equal(request.options.method, "POST");
  assert.equal(request.options.credentials, "same-origin"); assert.equal(request.options.headers["Content-Type"], "application/json");
  f.menu.click(); await pause();
  assert.equal(f.controller.active, false); assert.equal(f.button.getAttribute("aria-pressed"), "false");
  assert.deepEqual(f.bodies().at(-1), { action: "stop" }); assert.match(f.toast().textContent, /off/i);
  assert.equal(f.label.textContent,"Desktop off");assert.equal(f.button.dataset.desktopState,"off");
});

test("native controls never activate or contact controller from remote and nonloopback clients", async () => {
  for (const f of [fixture({ remote: true }), fixture({ hostname: "example.invalid" }), fixture({ protocol: "https:" }), fixture({ hostname: "localhost" })]) {
    f.context.initDesktopCompanion(); f.button.click(); f.menu.click(); f.emitState({ state: "working" });
    f.doc.emit("visibilitychange"); await pause();
    assert.equal(f.button.hidden, true); assert.equal(f.menu.hidden, true); assert.equal(f.hint.hidden, true);
    assert.deepEqual(f.bodies(), []); assert.equal(f.calls.intervals.length, 0);
  }
  const unsupported = fixture({ supported: false }); unsupported.context.initDesktopCompanion(); await pause();
  assert.equal(unsupported.button.hidden, false);
  assert.equal(unsupported.button.disabled, true); assert.equal(unsupported.menu.disabled, true);
  assert.match(unsupported.hint.textContent, /not available/i);
  unsupported.button.click(); unsupported.menu.click(); await pause();
  assert.deepEqual(unsupported.bodies(), [{ action: "status" }]);
});

test("native state sync only sends recognized enum, reduced-motion, supported language and transient focus, never chat or tool content", async () => {
  const f = fixture(); f.context.initDesktopCompanion(); await pause(); f.button.click(); await pause();
  for (const state of ["awaiting-approval", "working", "reading","researching","building","planning","using-tools", "turn-ended", "error", "not-a-real-state"]) {
    f.emitState({ state, label: "synthetic private conversation", tool: "dummy", arguments: { secret: 123 }, motion: false }); await pause();
    expectSnapshot(f,{ action: "update", state: state === "not-a-real-state" ? "reconnecting" : state, motion: true, language: "en",style:"expressive" });
  }
  f.emitState({ state: "thinking" }); await pause();
  f.reduced.matches = true; f.reduced.emit("change"); await pause();
  expectSnapshot(f,{ action: "update", state: "thinking", motion: false, language: "en",style:"expressive" });
  f.reduced.matches = false; f.nodes.get("aresMotion").setAttribute("aria-pressed", "true");
  f.observers[0].callback(); await pause();
  assert.equal(f.bodies().at(-1).motion, false);
  f.doc.documentElement.lang = "fa"; f.root.emit("seneschal:languagechange"); await pause();
  expectSnapshot(f,{ action: "update", state: "thinking", motion: false, language: "fa",style:"expressive" });
  assert.match(f.label.textContent, /[\u0600-\u06ff]/);
  f.doc.documentElement.lang = "de"; f.root.emit("seneschal:languagechange"); await pause();
  assert.equal(f.bodies().at(-1).language, "en");
  const before = f.bodies().length; f.doc.emit("visibilitychange"); await pause();
  assert.equal(f.bodies().length, before + 1);
  assert.equal(f.bodies().at(-1).action, "update");
  f.nodes.get("aresMotion").setAttribute("aria-pressed","false");
  f.controller.style="professional";f.root.emit("seneschal:companion-motion");await pause();
  assert.equal(f.bodies().at(-1).style,"professional");assert.equal(f.bodies().at(-1).motion,true);
  f.controller.style="minimal";f.root.emit("seneschal:companion-motion");await pause();
  assert.equal(f.bodies().at(-1).style,"minimal");assert.equal(f.bodies().at(-1).motion,false);
  f.controller.style="invalid";f.root.emit("seneschal:companion-motion");await pause();assert.equal(f.bodies().at(-1).style,"expressive");
  assert.ok(!JSON.stringify(f.bodies()).includes("synthetic private conversation"));
  const versions=f.bodies().filter(body=>body.clientId).map(body=>body.focusVersion);
  assert.deepEqual(versions,[...new Set(versions)].sort((a,b)=>a-b));
});

test("refresh observes an existing opt-in, native Close is reflected at heartbeat and explicit reopen works", async () => {
  const f = fixture({ active: true }); f.context.initDesktopCompanion(); await pause();
  assert.equal(f.bodies().length,2);assert.deepEqual(f.bodies()[0],{action:"status"});
  expectSnapshot(f,{ action: "update", state: "working", motion: true, language: "en",style:"expressive" });
  assert.equal(f.button.getAttribute("aria-pressed"), "true");
  // Simulate native Close, rather than requesting a browser-owned stop.
  f.controller.active = false;f.controller.enabled=false;f.controller.visible=null; f.heartbeat(); await pause();
  assert.equal(f.button.getAttribute("aria-pressed"), "false"); assert.equal(f.menu.getAttribute("aria-pressed"), "false");
  f.heartbeat(); await pause();
  assert.equal(f.bodies().at(-1).action, "status"); assert.ok(!f.bodies().some(body => body.action === "start"||body.action==="resume"));
  f.menu.click(); await pause();
  assert.equal(f.controller.active, true); assert.equal(f.button.getAttribute("aria-pressed"), "true");
  f.button.click(); await pause();
  assert.equal(f.controller.active, false); assert.equal(f.menu.getAttribute("aria-pressed"), "false");
});

test("focused workspace hides the separate companion; leaving it shows the companion without changing the saved opt-in", async () => {
  const f=fixture();f.context.initDesktopCompanion();await pause();f.button.click();await pause();
  const started=expectSnapshot(f,{action:"start",state:"working",motion:true,language:"en",style:"expressive"});
  assert.equal(f.button.dataset.desktopState,"hidden");assert.equal(f.button.getAttribute("aria-pressed"),"true");
  assert.match(f.hint.textContent,/window is hidden/i);
  f.controller.deferVisibility=true;f.controller.visible=null;f.doc.focused=false;f.root.emit("blur");await pause();
  assert.ok(expectSnapshot(f,{action:"update",state:"working",motion:true,language:"en",style:"expressive",workspaceFocused:false})>started);
  assert.equal(f.button.dataset.desktopState,"unknown");assert.equal(f.button.getAttribute("aria-pressed"),"true");
  assert.match(f.hint.textContent,/visibility has not been confirmed/i);
  f.controller.visible=true;f.confirmVisibility();await pause();
  assert.deepEqual(f.bodies().at(-1),{action:"status"});assert.equal(f.button.dataset.desktopState,"visible");
  assert.match(f.hint.textContent,/window is visible/i);
  assert.equal(f.calls.timeouts.filter(t=>t.delay===1000&&!t.cancelled).length,0,"confirmation read never schedules a second confirmation");

  f.controller.deferVisibility=false;f.doc.focused=true;f.doc.hidden=true;f.doc.emit("visibilitychange");await pause();
  assert.equal(f.bodies().at(-1).workspaceFocused,false,"a hidden page cannot report foreground presence even if its focus API is stale");
  f.doc.hidden=false;f.doc.emit("visibilitychange");await pause();
  assert.equal(f.bodies().at(-1).workspaceFocused,true);assert.equal(f.button.dataset.desktopState,"hidden");
  assert.ok(f.controller.enabled);assert.equal(f.bodies().filter(body=>body.action==="start").length,1);
  assert.ok(!f.bodies().some(body=>body.action==="stop"||body.action==="resume"));
  f.doc.focused=false;f.root.emit("blur");await pause();assert.equal(f.button.dataset.desktopState,"visible");
  f.doc.focused=true;f.root.emit("focus");await pause();assert.equal(f.button.dataset.desktopState,"hidden");
});

test("busy requests coalesce to the latest focus; unloading releases focus with a versioned keepalive update", async () => {
  const f=fixture({active:true});f.context.initDesktopCompanion();await pause();
  const release=f.deferNext("update");f.doc.focused=false;f.root.emit("blur");
  const first=f.bodies().at(-1);assert.equal(first.workspaceFocused,false);
  const before=f.bodies().length;
  f.doc.focused=true;f.root.emit("focus");f.doc.hidden=true;f.doc.emit("visibilitychange");f.doc.hidden=false;f.doc.emit("visibilitychange");
  assert.equal(f.bodies().length,before,"focus changes do not create an unbounded update queue");
  release();await pause();assert.equal(f.bodies().length,before+1);
  assert.equal(f.bodies().at(-1).workspaceFocused,true);assert.ok(f.bodies().at(-1).focusVersion>first.focusVersion);

  const releasePending=f.deferNext("update");f.heartbeat();const inFlight=f.bodies().at(-1);
  assert.equal(inFlight.workspaceFocused,true);f.root.emit("pagehide");
  const outgoing=f.calls.requests.at(-1);
  assert.equal(outgoing.options.keepalive,true);assert.equal(outgoing.body.action,"update");assert.equal(outgoing.body.workspaceFocused,false);
  assert.equal(outgoing.body.clientId,inFlight.clientId);assert.ok(outgoing.body.focusVersion>inFlight.focusVersion,"the host can discard an older late-arriving true update");
  const leavingCount=f.bodies().length;releasePending();await pause();
  assert.equal(f.bodies().length,leavingCount,"departing pages do not dispatch stale queued focus");
  f.heartbeat();await pause();assert.equal(f.bodies().length,leavingCount);
  f.root.emit("pageshow");await pause();assert.equal(f.bodies().at(-1).workspaceFocused,true);assert.ok(f.bodies().at(-1).focusVersion>outgoing.body.focusVersion);
  assert.notEqual(f.clientId,fixture().clientId,"different pages have distinct transient ids");
});

test("durable prior opt-in resumes only on host-authorized pending restore; explicit Close and startup failure never auto-open", async () => {
  const f=fixture({enabled:true,restorePending:true});f.context.initDesktopCompanion();await pause();
  assert.deepEqual(f.bodies().map(body=>body.action),["status","resume"]);
  expectSnapshot(f,{action:"resume",state:"working",motion:true,language:"en",style:"expressive"});
  assert.equal(f.button.getAttribute("aria-pressed"),"true");assert.equal(f.button.dataset.desktopState,"hidden");
  f.heartbeat();await pause();assert.equal(f.bodies().at(-1).action,"update");
  // A new host may be encountered from an existing page (not just reload).
  f.controller.active=false;f.controller.restorePending=true;f.controller.visible=null;
  f.heartbeat();await pause();assert.equal(f.bodies().at(-1).action,"resume");assert.equal(f.controller.active,true);
  f.controller.enabled=false;f.controller.active=false;f.controller.visible=null;f.heartbeat();await pause();
  f.heartbeat();await pause();assert.equal(f.button.getAttribute("aria-pressed"),"false");assert.equal(f.bodies().at(-1).action,"status");
  assert.equal(f.bodies().filter(body=>body.action==="resume").length,2,"only one resume per host-authorized restore");
  assert.ok(!f.bodies().some(body=>body.action==="start"));

  const failed=fixture({enabled:true,restorePending:true});failed.controller.fail="resume";failed.context.initDesktopCompanion();await pause();
  failed.controller.fail=null;failed.heartbeat();await pause();failed.heartbeat();await pause();
  assert.equal(failed.bodies().filter(body=>body.action==="resume").length,1,"failed restore does not cause a relaunch loop");
  assert.equal(failed.button.dataset.desktopState,"unavailable");assert.equal(failed.button.getAttribute("aria-pressed"),"true");
  assert.match(failed.hint.textContent,/not running/i);
  failed.button.click();await pause();assert.equal(failed.controller.enabled,false);assert.equal(failed.bodies().at(-1).action,"stop");
});

test("native startup, close and connectivity failures clearly report state and can be retried", async () => {
  const f = fixture(); f.controller.fail = "status"; f.context.initDesktopCompanion(); await pause();
  assert.equal(f.button.disabled, false, "status failure does not permanently disable retry");
  assert.equal(f.button.dataset.connection, "unknown"); assert.match(f.hint.textContent, /Could not confirm/i);
  f.controller.fail = null;
  f.controller.blocked = "start"; f.button.click(); await pause();
  assert.equal(f.button.getAttribute("aria-pressed"), "false"); assert.match(f.hint.textContent, /did not open/i);
  assert.match(f.toast().className, /warn/);
  f.controller.blocked = null; f.button.click(); await pause();
  assert.equal(f.button.getAttribute("aria-pressed"), "true"); assert.equal(f.button.dataset.connection, undefined);
  f.controller.blocked = "stop"; f.menu.click(); await pause();
  assert.equal(f.button.getAttribute("aria-pressed"), "true"); assert.match(f.hint.textContent, /Could not close/i);
  assert.match(f.toast().className, /warn/);
  f.controller.blocked = null; f.menu.click(); await pause();
  assert.equal(f.controller.active, false); assert.equal(f.button.getAttribute("aria-pressed"), "false");
  const malformed = fixture(); malformed.controller.missing = true; malformed.context.initDesktopCompanion(); await pause();
  assert.match(malformed.hint.textContent, /Could not confirm/i);
  assert.equal(malformed.button.dataset.connection, "unknown");
});
