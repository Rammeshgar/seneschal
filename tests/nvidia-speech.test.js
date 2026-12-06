'use strict';
const test = require('node:test'), assert = require('node:assert/strict'), http = require('node:http'), fs = require('node:fs'), path = require('node:path'), vm = require('node:vm');
const { API, CONSENT, validWave, transcript, createNvidiaSpeech } = require('../scripts/nvidia-speech.cjs');
const { allowedRoute } = require('../scripts/private-access-policy.cjs');
const clientCode = fs.readFileSync(path.join(__dirname, '../app/nvidia-speech.js'), 'utf8');
function browser(globals = {}) {
  const controls = Object.fromEntries(['voiceServiceSelect', 'nvidiaVoiceConsent', 'nvidiaVoiceNotice', 'nvidiaVoiceStatus', 'checkNvidiaVoice', 'typedVoiceProviderSelect', 'typedNvidiaSpeechConsent', 'voiceApprovalAlerts', 'approvalNvidiaSpeechConsent'].map(id => [id, { value: 'browser', checked: false, hidden: false, disabled: false, listeners: {}, addEventListener(type, handler) { this.listeners[type] = handler; } }]));
  const window = {}, c = vm.createContext({ window, document: { getElementById: id => controls[id] }, localStorage: { getItem: () => null, setItem() {} }, AbortController, setTimeout, clearTimeout, navigator: {}, fetch: () => assert.fail('Unexpected external call'), ...globals });
  vm.runInContext(clientCode, c); return { voice: window.SeneschalNvidiaVoice, controls, c, window };
}
function wav() { return Buffer.from(browser().voice.wave(new Float32Array(1600), 16000)); }
async function fixture(t, options = {}) {
  const calls = [], speech = createNvidiaSpeech({ readKey: () => 'nvapi-synthetic-test-key-not-a-real-credential', fetcher: async (...args) => { calls.push(args); return new Response(JSON.stringify({ text: 'Synthetic voice test' }), { status: 200 }); }, ...options });
  const server = http.createServer((req, res) => { if (!speech.handle(req, res, req.url, (res, status, body) => { res.writeHead(status, { 'content-type': 'application/json' }); res.end(JSON.stringify(body)); })) { res.writeHead(404); res.end(); } });
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  t.after(() => { server.closeAllConnections(); return new Promise(resolve => server.close(resolve)); });
  const base = `http://127.0.0.1:${server.address().port}`;
  const send = (action, body = {}, headers = {}) => fetch(`${base}/workspace/nvidia-speech/${action}`, { method: 'POST', headers: { 'Content-Type': action === 'transcribe' ? 'audio/wav' : 'application/json', 'X-Seneschal-Voice-Consent': CONSENT, ...headers }, body: action === 'transcribe' ? body : JSON.stringify(body) });
  return { calls, base, send };
}
test('voice is opt-in, cloud consent is required, and corrupt preferences cannot start a microphone', () => {
  const { voice, controls } = browser({ localStorage: { getItem: () => 'null', setItem() {} } }); voice.init();
  assert.equal(voice.selected(), false); assert.equal(controls.nvidiaVoiceNotice.hidden, true); assert.equal(controls.checkNvidiaVoice.disabled, true);
  controls.voiceServiceSelect.value = 'nvidia'; controls.voiceServiceSelect.listeners.change(); assert.equal(voice.ready(), false);
  controls.nvidiaVoiceConsent.checked = true; controls.nvidiaVoiceConsent.listeners.change(); assert.equal(voice.ready(), true);
});
test('typed NVIDIA configuration is read-only and its independent consent gates speech while Talk stays browser', async () => {
  const calls = [], errors = [], states = [];
  const b = browser({ fetch: async (route, options) => {
    calls.push({ route, options });
    if (options.method === 'GET') return { ok: true, json: async () => ({ configured: true }) };
    return { ok: true, arrayBuffer: async () => new ArrayBuffer(8) };
  } });
  b.voice.init(); b.controls.typedVoiceProviderSelect.value = 'nvidia';
  assert.equal(await b.voice.checkTypedConfiguration(), 'configured');
  assert.equal(calls.length, 1); assert.equal(calls[0].route, '/workspace/nvidia-speech/status');
  assert.equal(calls[0].options.body, undefined);
  assert.equal(b.voice.readyTyped(), false); assert.equal(b.voice.ready(), false);
  await b.voice.speakTyped('Private test', { onState() {}, onEnd() {}, onError(error) { errors.push(error.message); } });
  assert.equal(calls.length, 1); assert.match(errors[0], /typed reply NVIDIA consent/);
  b.controls.typedNvidiaSpeechConsent.checked = true;
  assert.equal(b.voice.readyTyped(), true); assert.equal(b.voice.ready(), false);
  let source;
  b.window.AudioContext = class { constructor() {this.state='running';this.destination={};} async decodeAudioData(){return{};} createBufferSource(){source={connect(){},disconnect(){},start(){},stop(){}};return source;} };
  await b.voice.speakTyped('Synthetic typed reply', { onState(stage) { states.push(stage); }, onEnd() {}, onError(error) { errors.push(error.message); } });
  assert.equal(calls.at(-1).route, '/workspace/nvidia-speech/speak'); assert.equal(JSON.parse(calls.at(-1).options.body).text, 'Synthetic typed reply');
  assert.deepEqual(states, ['Preparing voice', 'Speaking']);
  const old = source.onended;
  b.controls.voiceServiceSelect.value = 'nvidia'; b.controls.voiceServiceSelect.listeners.change();
  assert.equal(source.onended, old, 'changing the Talk provider does not interrupt independent typed playback');
  b.voice.cancelSpeech(); assert.equal(source.onended, null);
  assert.equal(errors.length, 1);
});

test('NVIDIA approval synthesis requires independent consent and sends only a fixed generic phrase', async () => {
  const calls = [], errors = [], states = [];
  const b = browser({ fetch: async (route, options) => { calls.push({ route, options }); return { ok: true, arrayBuffer: async () => new ArrayBuffer(8) }; } });
  b.voice.init(); b.controls.typedVoiceProviderSelect.value = 'nvidia'; b.controls.typedNvidiaSpeechConsent.checked = true;
  b.controls.voiceApprovalAlerts.checked = true;
  const handlers = { onState(stage) { states.push(stage); }, onEnd() {}, onError(error) { errors.push(error.message); }, text: 'not sent', permission: { pattern: 'private path' } };
  await b.voice.speakApproval(handlers);
  assert.equal(b.voice.readyApproval(), false); assert.equal(calls.length, 0); assert.match(errors[0], /separate NVIDIA approval-alert consent/);
  b.controls.typedNvidiaSpeechConsent.checked = false; b.controls.approvalNvidiaSpeechConsent.checked = true;
  let node;
  b.window.AudioContext = class { constructor() { this.state = 'running'; this.destination = {}; } async decodeAudioData() { return {}; } createBufferSource() { node = { connect() {}, disconnect() {}, start() {}, stop() {} }; return node; } };
  assert.equal(b.voice.readyApproval(), true); assert.equal(b.voice.readyTyped(), false); assert.equal(b.voice.ready(), false);
  await b.voice.speakApproval(handlers);
  assert.equal(calls.length, 1); assert.equal(calls[0].route, '/workspace/nvidia-speech/speak');
  assert.deepEqual(JSON.parse(calls[0].options.body), { text: 'An approval is waiting for your review.' });
  assert.equal(states.at(-1), 'Speaking');
  const old = node.onended; b.controls.voiceServiceSelect.value = 'nvidia'; b.controls.voiceServiceSelect.listeners.change();
  assert.equal(node.onended, old, 'Talk settings never interrupt an independent approval alert');
  b.voice.cancelSpeech(); assert.equal(node.onended, null);
  b.controls.voiceApprovalAlerts.checked = false; await b.voice.speakApproval(handlers); assert.equal(calls.length, 1);
  b.controls.voiceApprovalAlerts.checked = true; b.controls.typedVoiceProviderSelect.value = 'local'; await b.voice.speakApproval(handlers); assert.equal(calls.length, 1);
});

test('typed NVIDIA setup describes missing configuration and old host without sending anything', async () => {
  const responses=[{ok:true,json:async()=>({configured:false})},{ok:false,status:404},{ok:false,status:500}];
  const b=browser({fetch:async(route,options)=>{assert.equal(route,'/workspace/nvidia-speech/status');assert.equal(options.method,'GET');return responses.shift();}});
  assert.equal(await b.voice.checkTypedConfiguration(),'unconfigured');
  assert.equal(await b.voice.checkTypedConfiguration(),'host');
  assert.equal(await b.voice.checkTypedConfiguration(),'connection');
});
test('browser conversion generates bounded mono 16-bit 16 kHz WAV and rejects malformed audio', () => {
  const { voice } = browser(); const bytes = Buffer.from(voice.wave(new Float32Array(48000), 48000));
  assert.equal(bytes.length, 32044); assert.equal(validWave(bytes), true);
  bytes.writeUInt16LE(2, 22); assert.equal(validWave(bytes), false); assert.equal(validWave(Buffer.from('not audio')), false);
});
test('status never calls NVIDIA, returns no key or entitlement promise', async t => {
  const f = await fixture(t); const result = await (await fetch(f.base + '/workspace/nvidia-speech/status')).json();
  assert.deepEqual(result, { configured: true, language: 'en-US', mode: 'hosted-developer-trial', freeQuotaVerified: false }); assert.equal(f.calls.length, 0);
});
test('missing consent, cross-origin requests and wrong formats never call a provider', async t => {
  const f = await fixture(t);
  assert.equal((await f.send('speak', { text: 'test' }, { 'X-Seneschal-Voice-Consent': '' })).status, 403);
  assert.equal((await f.send('speak', { text: 'test' }, { Origin: 'https://foreign.example' })).status, 403);
  assert.equal((await f.send('transcribe', Buffer.from('not audio'))).status, 400);
  assert.equal((await f.send('speak', { text: 'test', baseURL: 'http://foreign.example' })).status, 400);
  assert.equal((await f.send('speak', { text: 'x'.repeat(1001) })).status, 400); assert.equal(f.calls.length, 0);
});
test('speech endpoints stay fixed and credentials never reach the client', async t => {
  const f = await fixture(t); const response = await f.send('transcribe', wav()); const value = await response.json();
  assert.equal(response.status, 200); assert.equal(value.text, 'Synthetic voice test'); assert.equal(f.calls[0][0], API.transcribe);
  assert.equal(f.calls[0][1].redirect, 'error'); assert.ok(f.calls[0][1].headers.Authorization.startsWith('Bearer ')); assert.equal(JSON.stringify(value).includes('nvapi'), false);
  assert.equal(f.calls[0][1].body.get('language'), 'en-US'); assert.equal(f.calls.length, 1);
});
test('speech synthesis uses the named stock voice, not voice cloning or arbitrary model URLs', async t => {
  const audio = wav(); const f = await fixture(t, { fetcher: async (url, options) => { assert.equal(url, API.speak); assert.equal(options.body.get('voice'), 'Magpie-Multilingual.EN-US.Aria'); assert.equal(options.body.has('audio_prompt'), false); return new Response(audio); } });
  const res = await f.send('speak', { text: 'Synthetic text' }); assert.equal(res.status, 200); assert.equal(res.headers.get('content-type'), 'audio/wav'); assert.equal((await res.arrayBuffer()).byteLength, audio.length);
});
test('denied access, provider rate limits and errors never retry, echo errors, or use paid fallbacks', async t => {
  for (const code of [401, 403, 429, 500]) {
    let calls = 0; const f = await fixture(t, { fetcher: async () => { calls++; return new Response('sensitive upstream diagnostics', { status: code }); } });
    const res = await f.send('speak', { text: 'Synthetic test' }); const text = await res.text(); assert.ok(res.status >= 400); assert.equal(calls, 1); assert.doesNotMatch(text, /sensitive upstream|nvapi/);
  }
});
test('concurrent requests are single-flight and timeouts do not retry', async t => {
  let started, release; const pending = new Promise(resolve => { started = resolve; });
  const f = await fixture(t, { fetcher: async () => { started(); await new Promise(resolve => { release = resolve; }); return new Response(JSON.stringify({ text: 'test' })); } });
  const first = f.send('transcribe', wav()); await pending;
  assert.equal((await f.send('transcribe', wav())).status, 409); release(); assert.equal((await first).status, 200);
  let calls = 0; const timed = await fixture(t, { timeoutMs: 30, fetcher: (_url, { signal }) => new Promise((_resolve, reject) => { calls++; signal.addEventListener('abort', () => reject(Error('aborted'))); }) });
  assert.equal((await timed.send('transcribe', wav())).status, 504); assert.equal(calls, 1);
});
test('local safety limit bounds automated voice calls without pretending to know free quota', async t => {
  const f = await fixture(t, { now: () => 1000 });
  for (let i = 0; i < 20; i++) assert.equal((await f.send('transcribe', wav())).status, 200);
  assert.equal((await f.send('transcribe', wav())).status, 429); assert.equal(f.calls.length, 20);
});
test('transcript parsing supports NVIDIA response shape without treating errors as speech', () => {
  assert.equal(transcript({ transcripts: [{ transcript: 'Hello' }, { alternatives: [{ transcript: 'world' }] }] }), 'Hello world');
  assert.throws(() => transcript({ error: 'sensitive diagnostics' }), /unexpected transcript/);
});
test('only exact speech routes pass phone policy; provider configuration remains PC-only', () => {
  assert.equal(allowedRoute('GET', '/workspace/nvidia-speech.js'), true);
  assert.equal(allowedRoute('POST', '/workspace/nvidia-speech/transcribe'), true);
  assert.equal(allowedRoute('POST', '/workspace/nvidia-speech/speak'), true);
  for (const route of ['/workspace/nvidia-speech/config', '/workspace/nvidia-speech/token', '/workspace/nvidia-speech/speak/extra', '/api/auth/nvidia']) assert.equal(allowedRoute('POST', route), false);
});
test('existing approvals and model selection remain the only execution path', () => {
  const app = fs.readFileSync(path.join(__dirname, '../app/app.js'), 'utf8');
  assert.match(app, /await sendPrompt\(text, \{ voice: true \}\)/); assert.match(app, /window\.SeneschalNvidiaVoice\?\.stop\(\)/);
  assert.doesNotMatch(clientCode, /apiKey|Authorization|nvapi-/); assert.doesNotMatch(clientCode, /\/api\/session|prompt_async|permission.*reply/);
});
test('Stop during a microphone permission prompt releases a late stream and sends nothing', async () => {
  let grant, stopped = 0, results = 0;
  const b = browser({ navigator: { mediaDevices: { getUserMedia: () => new Promise(resolve => { grant = resolve; }) } } });
  b.controls.voiceServiceSelect.value = 'nvidia'; b.controls.nvidiaVoiceConsent.checked = true;
  b.window.AudioContext = class { constructor() { this.state = 'running'; } close() { this.state = 'closed'; return Promise.resolve(); } };
  b.voice.listen({ onState() {}, onResult() { results++; }, onError() { results++; } }); await new Promise(resolve => setImmediate(resolve));
  b.voice.stop(); grant({ getTracks: () => [{ stop() { stopped++; } }] }); await new Promise(resolve => setImmediate(resolve));
  assert.equal(stopped, 1); assert.equal(results, 0);
});
test('synthetic microphone capture stops its tracks and transcribes exactly once after silence', async () => {
  let processor, stopped = 0, requests = 0, result;
  const received = new Promise(resolve => { result = resolve; });
  const node = () => ({ connect() {}, disconnect() {} });
  const b = browser({ navigator: { mediaDevices: { getUserMedia: async () => ({ getTracks: () => [{ stop() { stopped++; } }] }) } }, fetch: async (url, options) => {
    requests++; assert.equal(url, '/workspace/nvidia-speech/transcribe'); assert.equal(options.headers['X-Seneschal-Voice-Consent'], CONSENT); assert.equal(validWave(Buffer.from(options.body)), true);
    return { ok: true, json: async () => ({ text: 'Synthetic capture' }) };
  } });
  b.controls.voiceServiceSelect.value = 'nvidia'; b.controls.nvidiaVoiceConsent.checked = true;
  b.window.AudioContext = class { constructor() { this.state = 'running'; this.sampleRate = 16000; } createMediaStreamSource() { return node(); } createScriptProcessor() { processor = node(); return processor; } createGain() { return { ...node(), gain: {} }; } close() { this.state = 'closed'; return Promise.resolve(); } };
  b.voice.listen({ onState() {}, onResult: result, onError: error => assert.fail(error.message) }); await new Promise(resolve => setImmediate(resolve));
  for (const volume of [0.2, 0.2, 0, 0, 0, 0, 0]) processor.onaudioprocess?.({ inputBuffer: { getChannelData: () => new Float32Array(4096).fill(volume) } });
  assert.equal(await received, 'Synthetic capture'); assert.equal(stopped, 1); assert.equal(requests, 1); b.voice.stop();
});

function talkFixture(nvidia = false) {
  const instances = [], timers = new Map(), notices = [], stages = [], sent = [], played = [], feedback = { textContent: '' };
  let nextTimer = 0, cloudCallbacks, playbackCallbacks;
  class Recognition {
    constructor() { instances.push(this); }
    start() { this.onstart?.(); }
    abort() { this.onerror?.({ error: 'aborted' }); void this.onend?.(); }
  }
  const state = { conversationMode: true, conversationRecognition: null, voiceSpeaking: false, voiceAwaitingResponse: false, voiceTurn: null, messages: [], statuses: {}, currentSessionID: 'ses_synthetic', attachments: [], currentDirectory: 'synthetic-project', models: [{}] };
  const context = vm.createContext({ state, els: { prompt: { value: '' } }, storage: { set() {} }, navigator: { language: 'en-US' }, document: { querySelectorAll: () => [], getElementById: () => null },
    AbortController, cleanSpeechText: value => String(value), api: () => assert.fail('Unexpected engine request'),
    window: { crypto: require('node:crypto').webcrypto, SpeechRecognition: Recognition, speechSynthesis: { cancel() {} }, SeneschalNvidiaVoice: {
      selected: () => nvidia, ready: () => true, stop() {}, listen(callbacks) { cloudCallbacks = callbacks; return { abort() {} }; },
      speak(text, callbacks) { played.push(text); playbackCallbacks = callbacks; return Promise.resolve(); }
    } }, selectedSession: () => null, autoSizePrompt() {}, setTalkState: stage => stages.push(stage || 'stopped'),
    $: () => feedback, toast: message => notices.push(message), sendPrompt: async text => sent.push(text),
    setTimeout: fn => { const id = ++nextTimer; timers.set(id, fn); return id; }, clearTimeout: id => timers.delete(id)
  });
  const app = fs.readFileSync(path.join(__dirname, '../app/app.js'), 'utf8');
  vm.runInContext(app.slice(app.indexOf('  function cleanSpeechText('), app.indexOf('  function stopMediaRecording(')), context);
  return { state, instances, timers, notices, stages, sent, played, feedback, context, cloud: () => cloudCallbacks, playback: () => playbackCallbacks };
}

test('mic mute aborts browser capture, preserves draft and blocks late transcripts without stopping the task', async () => {
  const f = talkFixture(); f.context.startConversationListening(); const recognition = f.instances[0];
  recognition.onresult({ results: [[{ transcript: 'Unsent partial draft' }]] });
  f.context.setVoiceMicMuted(true);
  recognition.onresult({ results: [[{ transcript: 'Must not replace draft' }]] }); await recognition.onend();
  assert.equal(f.context.els.prompt.value, 'Unsent partial draft'); assert.equal(f.sent.length, 0);
  assert.equal(f.state.conversationMode, true); assert.equal(f.state.conversationRecognition, null); assert.equal(f.timers.size, 0);
  f.context.setVoiceMicMuted(false); const resume = [...f.timers.values()][0]; f.timers.clear(); resume();
  assert.equal(f.instances.length, 1); assert.match(f.feedback.textContent, /draft is kept/);
});

test('mic mute blocks stale NVIDIA results even after unmuting, and keeps an awaited reply intact', async () => {
  const f = talkFixture(true); f.context.startConversationListening(); const previous = f.cloud();
  f.context.setVoiceMicMuted(true); f.context.setVoiceMicMuted(false); f.context.startConversationListening();
  const current = f.state.conversationRecognition;
  await previous.onResult('Stale muted audio'); previous.onError(Error('Old capture error'));
  assert.equal(f.sent.length, 0); assert.equal(f.state.conversationRecognition, current); assert.equal(f.state.conversationMode, true);
  const turn = beginVoiceTurn(f); f.context.setVoiceMicMuted(true);
  assert.equal(f.state.voiceTurn, turn); assert.equal(f.state.voiceAwaitingResponse, true);
});

test('speaker mute cancels only playback and new muted replies never call speech synthesis', () => {
  const f = talkFixture(true); let cancelled = 0;
  f.context.window.SeneschalNvidiaVoice.cancelSpeech = () => cancelled++;
  const turn = beginVoiceTurn(f); f.context.speakLatestAssistant(turn, [voiceAnswer('msg_answer', turn.messageID, 'Current answer')]);
  const callbacks = f.playback(); f.context.setVoiceSpeakerMuted(true); callbacks.onEnd(); callbacks.onError(Error('Cancelled'));
  assert.equal(cancelled, 1); assert.equal(f.state.conversationMode, true); assert.equal(f.state.voiceSpeaking, false);
  const mutedTurn = beginVoiceTurn(f); f.context.speakLatestAssistant(mutedTurn, [voiceAnswer('msg_muted', mutedTurn.messageID, 'Text only')]);
  assert.deepEqual(f.played, ['Current answer']); assert.equal(f.state.voiceAwaitingResponse, false);
  f.context.setVoiceSpeakerMuted(false); assert.deepEqual(f.played, ['Current answer'], 'unmuting never replays old speech');
});

test('NVIDIA cancellation while speech is being prepared never starts late audio or reports a false error', async () => {
  let release, calls = 0, callbacks = 0;
  const b = browser({ fetch: async () => { calls++; return new Promise(resolve => { release = resolve; }); } });
  b.controls.voiceServiceSelect.value = 'nvidia'; b.controls.nvidiaVoiceConsent.checked = true;
  const pending = b.voice.speak('Synthetic test', { onState() {}, onEnd() { callbacks++; }, onError() { callbacks++; } });
  b.voice.cancelSpeech(); release({ ok: true, arrayBuffer: async () => new ArrayBuffer(0) }); await pending;
  assert.equal(calls, 1); assert.equal(callbacks, 0);
});

test('NVIDIA speaker mute stops a playing source, disconnects the analyser and suppresses late playback callbacks', async () => {
  let source, stopped = 0, disconnected = 0, ended = 0, failed = 0;
  const b = browser({ fetch: async () => ({ ok: true, arrayBuffer: async () => new ArrayBuffer(0) }) });
  b.controls.voiceServiceSelect.value = 'nvidia'; b.controls.nvidiaVoiceConsent.checked = true;
  b.window.SeneschalAres = { setAnalyser() {} };
  b.window.AudioContext = class {
    constructor() { this.state = 'running'; this.destination = {}; }
    async decodeAudioData() { return {}; }
    createBufferSource() { source = { connect() {}, disconnect() {}, start() {}, stop() { stopped++; } }; return source; }
    createAnalyser() { return { connect() {}, disconnect() { disconnected++; } }; }
  };
  await b.voice.speak('Synthetic playback', { onState() {}, onEnd() { ended++; }, onError() { failed++; } });
  const late = source.onended; b.voice.cancelSpeech(); late();
  assert.equal(stopped, 1); assert.ok(disconnected >= 1); assert.equal(ended, 0); assert.equal(failed, 0);
});

test('browser speaker mute cancels playback but keeps Talk and the task independent', () => {
  const f = talkFixture(); let cancelled = 0;
  f.context.window.speechSynthesis.cancel = () => cancelled++;
  beginVoiceTurn(f); f.state.voiceSpeaking = true; f.context.setVoiceSpeakerMuted(true);
  assert.equal(cancelled, 1); assert.equal(f.state.conversationMode, true); assert.equal(f.state.voiceSpeaking, false);
  const turn = beginVoiceTurn(f); f.context.speakLatestAssistant(turn, [voiceAnswer('msg_browser_muted', turn.messageID, 'Text stays in chat')]);
  assert.equal(f.state.voiceAwaitingResponse, false); assert.equal(f.sent.length, 0);
});

test('muting before microphone permission resolves immediately releases the late stream without recording', async () => {
  const f = talkFixture(); let grant, stopped = 0, recorders = 0;
  f.context.navigator.mediaDevices = { getUserMedia: () => new Promise(resolve => { grant = resolve; }) };
  f.context.window.MediaRecorder = f.context.MediaRecorder = class { constructor() { recorders++; } };
  const source = fs.readFileSync(path.join(__dirname, '../app/app.js'), 'utf8');
  f.context.setListening = () => {};
  vm.runInContext(source.slice(source.indexOf('  function stopMediaRecording()'), source.indexOf('  async function toggleVoiceDictation()')), f.context);
  const pending = f.context.startMediaRecording(); f.context.setVoiceMicMuted(true);
  grant({ getTracks: () => [{ stop() { stopped++; } }] }); await pending;
  assert.equal(stopped, 1); assert.equal(recorders, 0); assert.equal(f.state.mediaRecorder, null);
});

test('muting an attachment recording discards late chunks and never attaches or sends audio', async () => {
  const f = talkFixture(); let recorder, stopped = 0, attached = 0;
  f.context.navigator.mediaDevices = { getUserMedia: async () => ({ getTracks: () => [{ stop() { stopped++; } }] }) };
  f.context.window.MediaRecorder = f.context.MediaRecorder = class {
    static isTypeSupported() { return true; }
    constructor() { recorder = this; this.state = 'inactive'; }
    start() { this.state = 'recording'; }
    stop() { this.state = 'inactive'; this.ondataavailable?.({ data: { size: 5 } }); void this.onstop?.(); }
  };
  f.context.setListening = () => {}; f.context.addFiles = () => attached++;
  const source = fs.readFileSync(path.join(__dirname, '../app/app.js'), 'utf8');
  vm.runInContext(source.slice(source.indexOf('  function stopMediaRecording()'), source.indexOf('  async function toggleVoiceDictation()')), f.context);
  await f.context.startMediaRecording(); f.context.setVoiceMicMuted(true);
  recorder.ondataavailable({ data: { size: 5 } });
  assert.ok(stopped >= 1); assert.equal(f.state.mediaChunks.length, 0); assert.equal(attached, 0); assert.equal(f.sent.length, 0);
});

test('browser network failure stops Talk once, keeps partial draft, and never restarts or submits', async () => {
  const f = talkFixture(); vm.runInContext('startConversationListening()', f.context);
  const recognition = f.instances[0];
  recognition.onresult({ results: [[{ transcript: 'unfinished draft' }]] });
  recognition.onerror({ error: 'network' });
  recognition.onerror({ error: 'network' }); recognition.onstart(); await recognition.onend();
  assert.equal(f.state.conversationMode, false); assert.equal(f.state.conversationRecognition, null);
  assert.equal(f.timers.size, 0); assert.equal(f.notices.length, 1); assert.equal(f.sent.length, 0);
  assert.match(f.feedback.textContent, /Browser speech.*Talk stopped/);
  assert.equal(f.context.els.prompt.value, 'unfinished draft'); assert.equal(f.stages.at(-1), 'stopped');
});

test('silence may restart browser listening; terminal errors and stale callbacks cannot', async () => {
  const f = talkFixture(); vm.runInContext('startConversationListening()', f.context);
  const first = f.instances[0]; first.onerror({ error: 'no-speech' }); await first.onend();
  assert.equal(f.notices.length, 0); assert.equal(f.timers.size, 1);
  const resume = [...f.timers.values()][0]; f.timers.clear(); resume();
  const second = f.instances[1]; first.onerror({ error: 'network' }); await first.onend();
  assert.equal(f.state.conversationRecognition, second); assert.equal(f.state.conversationMode, true);
  second.onerror({ error: 'service-not-allowed' }); await second.onend();
  assert.equal(f.state.conversationMode, false); assert.equal(f.timers.size, 0); assert.equal(f.notices.length, 1);
});

test('NVIDIA Talk uses cloud capture, not browser recognition, and errors stop without fallback', () => {
  const f = talkFixture(true); f.state.conversationMode = false; vm.runInContext('toggleConversationMode()', f.context);
  assert.equal(f.instances.length, 0); assert.match(f.feedback.textContent, /NVIDIA cloud voice selected/);
  f.cloud().onError(Error('Synthetic NVIDIA failure'));
  assert.equal(f.state.conversationMode, false); assert.equal(f.timers.size, 0);
  assert.equal(f.feedback.textContent, 'Synthetic NVIDIA failure'); assert.equal(f.instances.length, 0);
});

test('an older host without voice routes gives restart guidance instead of a generic network message', async () => {
  let calls = 0;
  const b = browser({ fetch: async () => { calls++; return { status: 404, ok: false }; } });
  b.voice.init(); b.controls.voiceServiceSelect.value = 'nvidia'; b.controls.nvidiaVoiceConsent.checked = true; b.controls.nvidiaVoiceConsent.listeners.change();
  await b.controls.checkNvidiaVoice.listeners.click();
  assert.equal(calls, 1); assert.match(b.controls.nvidiaVoiceStatus.textContent, /restart Seneschal.*reload/);
  assert.equal(b.controls.checkNvidiaVoice.disabled, false);
});

test('choosing NVIDIA with an unloaded client never silently uses browser speech', () => {
  const f = talkFixture(); f.state.conversationMode = false;
  f.context.window.SeneschalNvidiaVoice = undefined;
  f.context.$ = selector => selector === '#voiceServiceSelect' ? { value: 'nvidia' } : f.feedback;
  vm.runInContext('toggleConversationMode()', f.context);
  assert.equal(f.instances.length, 0); assert.equal(f.state.conversationMode, false);
  assert.match(f.feedback.textContent, /restart Seneschal.*Browser speech was not used/);
  const app = fs.readFileSync(path.join(__dirname, '../app/app.js'), 'utf8');
  assert.match(app, /async function toggleVoiceDictation\(\) \{[\s\S]*?if \(!voiceServiceAvailable\(\)\) return;/);
});

const voiceAnswer = (id, parentID, text, extra = {}) => ({ info: { id, role: 'assistant', sessionID: 'ses_synthetic', parentID, time: { created: 1, completed: 2 }, finish: 'stop', ...extra }, parts: [{ type: 'text', text }] });
function beginVoiceTurn(f, messageID = 'msg_current') {
  f.context.beginConversationTurn({ id: 'ses_synthetic', directory: 'synthetic-project' }, messageID);
  return f.state.voiceTurn;
}

test('voice playback ignores a previous answer, incomplete streaming text, tool preambles and other sessions', () => {
  const f = talkFixture(true), turn = beginVoiceTurn(f);
  const snapshots = [
    [voiceAnswer('msg_old_answer', 'msg_previous', 'Previous answer')],
    [voiceAnswer('msg_partial', turn.messageID, 'Partial answer', { time: { created: 1 } })],
    [voiceAnswer('msg_tool', turn.messageID, 'Let me check', { finish: 'tool-calls' })],
    [voiceAnswer('msg_other', turn.messageID, 'Other chat', { sessionID: 'ses_other' })],
    [voiceAnswer('msg_summary', turn.messageID, 'Summary', { summary: true })]
  ];
  for (const messages of snapshots) f.context.speakLatestAssistant(turn, messages);
  assert.equal(f.played.length, 0); assert.equal(f.state.voiceAwaitingResponse, true);
  f.context.speakLatestAssistant(turn, [voiceAnswer('msg_old_answer', 'msg_previous', 'Previous answer'), voiceAnswer('msg_final', turn.messageID, 'Current answer')]);
  assert.deepEqual(f.played, ['Current answer']); assert.equal(f.state.voiceAwaitingResponse, false);
  f.context.speakLatestAssistant(turn, [voiceAnswer('msg_final', turn.messageID, 'Current answer')]);
  assert.equal(f.played.length, 1);
});

test('reply recovery reads only, waits through lag and busy snapshots, then speaks the matched final answer once', async () => {
  const f = talkFixture(true), turn = beginVoiceTurn(f); let messages = [voiceAnswer('msg_old', 'msg_previous', 'Old')], status = 'idle';
  const calls = [];
  f.context.api = async (route, options) => { calls.push({ route, options }); return route === '/session/status' ? { ses_synthetic: { type: status } } : messages; };
  await f.context.checkConversationReply(turn); assert.equal(f.played.length, 0); assert.equal(f.state.voiceAwaitingResponse, true);
  messages = [voiceAnswer('msg_final', turn.messageID, 'New answer')]; status = 'busy';
  await f.context.checkConversationReply(turn); assert.equal(f.played.length, 0);
  status = 'idle'; await f.context.checkConversationReply(turn); await f.context.checkConversationReply(turn);
  assert.deepEqual(f.played, ['New answer']); assert.equal(calls.length, 6);
  assert.equal(f.state.statuses.ses_synthetic.type, 'idle');
  assert.ok(calls.every(call => !call.options.method && call.options.directory === 'synthetic-project'));
  f.playback().onEnd(); assert.equal(f.state.voiceTurn, null); assert.equal(f.state.voiceSpeaking, false);
});

test('late snapshots and playback callbacks cannot cross Stop, a new voice turn or a session switch', async () => {
  const f = talkFixture(true), first = beginVoiceTurn(f, 'msg_first'); let release;
  f.context.api = route => route === '/session/status' ? Promise.resolve({}) : new Promise(resolve => { release = resolve; });
  const pending = f.context.checkConversationReply(first);
  f.context.stopConversationMode(false); f.state.conversationMode = true;
  const second = beginVoiceTurn(f, 'msg_second');
  release([voiceAnswer('msg_first_answer', first.messageID, 'Stale answer')]); await pending;
  assert.equal(f.played.length, 0); assert.equal(f.state.voiceTurn, second);
  f.context.speakLatestAssistant(second, [voiceAnswer('msg_second_answer', second.messageID, 'Second answer')]);
  const latePlayback = f.playback(); f.context.stopConversationMode(false); f.state.conversationMode = true;
  const third = beginVoiceTurn(f, 'msg_third'); latePlayback.onEnd(); latePlayback.onError(Error('stale'));
  assert.equal(f.state.voiceTurn, third); assert.equal(f.state.voiceAwaitingResponse, true);
  f.state.currentSessionID = 'ses_other'; await f.context.checkConversationReply(third);
  assert.equal(f.state.conversationMode, false); assert.equal(f.state.voiceTurn, null);
});

test('lost reply reads never resend a prompt; failure and bounded waiting never speak old text', async () => {
  const f = talkFixture(true), turn = beginVoiceTurn(f); let reads = 0;
  f.context.api = async () => { reads++; throw Error('synthetic disconnect'); };
  await f.context.checkConversationReply(turn); assert.equal(reads, 2); assert.equal(f.played.length, 0); assert.equal(f.state.voiceAwaitingResponse, true);
  f.context.api = async route => route === '/session/status' ? {} : [voiceAnswer('msg_failed', turn.messageID, 'Do not speak', { error: { name: 'APIError' } })];
  await f.context.checkConversationReply(turn); assert.equal(f.state.conversationMode, false); assert.equal(f.played.length, 0);
  f.state.conversationMode = true; const timed = beginVoiceTurn(f); timed.started = Date.now() - 300001;
  await f.context.checkConversationReply(timed); assert.equal(f.state.conversationMode, false); assert.match(f.feedback.textContent, /task was not cancelled/);
  assert.equal(f.sent.length, 0);
});

test('voice request IDs preserve the engine layout and ordering; waiting begins before the POST can finish', () => {
  const f = talkFixture(true), first = f.context.nextVoiceMessageID(), second = f.context.nextVoiceMessageID();
  assert.match(first, /^msg_[0-9a-f]{12}[0-9A-Za-z]{14}$/); assert.ok(second > first);
  const app = fs.readFileSync(path.join(__dirname, '../app/app.js'), 'utf8');
  assert.match(app, /submittedMessageID = desktopVoice \|\| voiceMessageID \|\|/);
  assert.match(app, /messageID: submittedMessageID, model:/);
  assert.match(app, /if \(options.voice\) beginConversationTurn\(session, voiceMessageID\)/);
  assert.doesNotMatch(app, /refreshMessages\(true\)\.then\(speakLatestAssistant\)/);
  assert.doesNotMatch(app, /if \(options.voice\) state.voiceAwaitingResponse = true/);
});

test('a fast answer before the send acknowledgement is spoken once and never puts Talk back into waiting', async () => {
  const f = talkFixture(true), session = { id: 'ses_synthetic', directory: 'synthetic-project' };
  const activityEvents = [];
  f.context.CustomEvent = class CustomEvent { constructor(type, options) { this.type = type; this.detail = options?.detail; } };
  f.context.window.dispatchEvent = event => { activityEvents.push([event.type, event.detail]); return true; };
  Object.assign(f.state, { openCodeCommands: [], selectedAgent: 'build', selectedVariants: {}, statuses: {} });
  const noop = () => {};
  Object.assign(f.context, {
    selectedSession: () => session, selectedModel: () => ({ providerID: 'synthetic', id: 'fixture', value: 'synthetic/fixture' }),
    expandSessionReferences: async text => text, setPromptDeliveryStatus: noop, promptToolRestrictions: () => ({}), runtimeInstructionSystem: () => '',
    renderAttachments: noop, renderHeader: noop, renderMessages: noop, updateConversationClearance: noop, log: noop, refreshMessages: noop,
    submitSessionInput: async (sessionID, directory, body, onReady) => {
      assert.equal(sessionID, session.id); assert.equal(directory, session.directory);
      onReady(); const turn = f.state.voiceTurn;
      assert.equal(turn.messageID, body.messageID); assert.equal(f.state.voiceAwaitingResponse, true);
      f.context.speakLatestAssistant(turn, [voiceAnswer('msg_fast_answer', body.messageID, 'Fast current answer')]);
      f.playback().onEnd();
      assert.equal(f.state.voiceAwaitingResponse, false);
      return undefined;
    }
  });
  const app = fs.readFileSync(path.join(__dirname, '../app/app.js'), 'utf8');
  vm.runInContext(app.slice(app.indexOf('  async function sendPrompt('), app.indexOf('  async function expandSessionReferences(')), f.context);
  assert.equal(await f.context.sendPrompt('Current spoken question', { voice: true }), true);
  assert.deepEqual(f.played, ['Fast current answer']); assert.equal(f.state.voiceAwaitingResponse, false); assert.equal(f.state.voiceTurn, null);
  assert.deepEqual(activityEvents, [['seneschal-progress-turn-start', session.id]]);
});

test('concurrent idle events share one read-only reply check', async () => {
  const f = talkFixture(true), turn = beginVoiceTurn(f); let release, calls = 0;
  f.context.api = route => { calls++; return route === '/session/status' ? Promise.resolve({}) : new Promise(resolve => { release = resolve; }); };
  const first = f.context.checkConversationReply(turn); await f.context.checkConversationReply(turn);
  assert.equal(calls, 2); release([voiceAnswer('msg_answer', turn.messageID, 'One answer')]); await first;
  assert.deepEqual(f.played, ['One answer']);
});

function typedFixture({ nvidiaSelected = false, typedCloud = false, typedProvider = 'local', hidden = false, localAvailable = true, availability = 'configured', approvalEnabled = false, approvalCloud = false } = {}) {
  const f = talkFixture(nvidiaSelected), utterances = [], stages = [], cancellations = [], requests = [];
  const session = { id: 'ses_synthetic', directory: 'synthetic-project' };
  const controls = { voiceServiceSelect: { value: nvidiaSelected ? 'nvidia' : 'browser' }, voiceReplyStatus: {}, typedVoiceProviderSelect:{value:typedProvider},typedNvidiaSpeechConsent:{checked:typedCloud},typedNvidiaVoiceStatus:{},typedNvidiaVoiceNotice:{},settingsReplyVoiceStatus:{},approvalVoiceAlerts:{checked:approvalEnabled},voiceApprovalAlerts:{checked:approvalEnabled},approvalNvidiaSpeechConsent:{checked:approvalCloud},approvalVoiceRouteStatus:{},approvalPolicyVoiceRouteStatus:{} };
  const preferences = new Map();
  Object.assign(f.state, { conversationMode: false, currentSessionID: session.id, voiceSpeakerMuted: false, typedVoiceTurn: null, typedVoiceProvider: typedProvider, typedVoiceCloudEnabled: typedCloud, typedVoiceAvailability: availability, approvalVoiceAlerts: approvalEnabled, approvalVoiceCloudEnabled: approvalCloud, permissions: [] });
  f.context.selectedSession = () => session;
  f.context.$ = id => controls[id.slice(1)] || f.feedback;
  f.context.document.hidden = hidden;
  f.context.document.getElementById = id => controls[id] || null;
  f.context.storage.set = (key, value) => preferences.set(key, value);
  f.context.navigator.userActivation = { hasBeenActive: true };
  f.context.window.SeneschalAres = { setState: stage => stages.push(stage) };
  f.context.window.SpeechSynthesisUtterance = class { constructor(text) { this.text = text; } };
  f.context.window.speechSynthesis = {
    getVoices() {
      return [{ name: 'Cloud voice', lang: 'en-US', default: true, localService: false },
        ...(localAvailable ? [{ name: 'Device voice', lang: 'en-US', default: false, localService: true }] : [])];
    },
    speak(utterance) { utterances.push(utterance); },
    cancel() { cancellations.push('local'); }
  };
  f.context.window.SeneschalNvidiaVoice.cancelSpeech = () => cancellations.push('nvidia');
  const alerts = [];
  Object.assign(f.context.window.SeneschalNvidiaVoice,{readyTyped:()=>controls.typedVoiceProviderSelect.value==='nvidia'&&controls.typedNvidiaSpeechConsent.checked===true,prepareTypedPlayback:async()=>{},checkTypedConfiguration:async()=>availability,speakTyped:f.context.window.SeneschalNvidiaVoice.speak,
    readyApproval:()=>controls.typedVoiceProviderSelect.value==='nvidia'&&controls.voiceApprovalAlerts.checked===true&&controls.approvalNvidiaSpeechConsent.checked===true,prepareApprovalPlayback:async()=>{},speakApproval:async (...args)=>{assert.equal(args.length,1); alerts.push(args[0]);}});
  let messages = [], status = {};
  f.context.api = async (route, options) => {
    requests.push({ route, options });
    return route === '/session/status' ? status : messages;
  };
  return { ...f, session, controls, preferences, stages, utterances, cancellations, requests, alerts,
    setSnapshot(next, nextStatus = {}) { messages = next; status = nextStatus; }, setAvailability(value){availability=value;},
    begin(messageID = 'msg_typed') { return f.context.beginTypedReplyTurn(session, messageID); },
    ask(id) { const permission = { id, target: 'PRIVATE_TARGET' }; f.state.permissions.push(permission); return f.context.maybeAnnounceApproval(permission); } };
}
const typedUser = (id, sessionID = 'ses_synthetic') => ({ info: { id, role: 'user', sessionID, time: { created: 1 } }, parts: [] });
const flush = () => new Promise(resolve => setImmediate(resolve));

test('typed speaker defaults on and has a permanently reachable composer and settings toggle', () => {
  const app = fs.readFileSync(path.join(__dirname, '../app/app.js'), 'utf8');
  const html = fs.readFileSync(path.join(__dirname, '../app/index.html'), 'utf8');
  assert.match(app, /voiceSpeakerMuted: storage.get\("seneschal-speaker-muted", false\) === true/);
  const group = html.slice(html.indexOf('class="voice-live-controls"'), html.indexOf('id="voiceOptionsPanel"'));
  assert.match(group, /<\/span>\s*<button[^>]+id="composerSpeakerButton"/);
  assert.match(html, /id="composerSpeakerButton"[^>]+aria-label="Mute speaker"[^>]+aria-pressed="false"/);
  assert.match(html, /id="settingsSpeakerButton"[^>]+data-voice-mute="speaker"/);
  assert.match(html, /id="typedVoiceProviderSelect"[^>]*>\s*<option value="local">/);
  assert.match(html, /id="typedNvidiaSpeechConsent"[^>]+aria-describedby="typedNvidiaSpeechHelp"/);
  assert.match(html, /id="settingsReplyVoiceButton"[^>]+aria-controls="voiceOptionsPanel"/);
  assert.match(app, /sendPrompt\(els.prompt.value, \{ typed: true \}\)/);
});

test('only an acknowledged originating typed turn can speak, including a minimized workspace', async () => {
  const f = typedFixture({ hidden: true });
  f.setSnapshot([typedUser('msg_old'), voiceAnswer('msg_old_reply', 'msg_old', 'Do not read history')]);
  await f.context.checkTypedReply(); assert.equal(f.requests.length, 0);
  const turn = f.begin();
  await f.context.checkTypedReply(turn); assert.equal(f.requests.length, 0, 'not yet acknowledged');
  f.setSnapshot([typedUser(turn.messageID), voiceAnswer('msg_current', turn.messageID, 'Current answer')], { ses_synthetic: { type: 'busy' } });
  f.context.acceptTypedReplyTurn(turn); await flush();
  assert.equal(f.utterances.length, 0); assert.equal(f.requests.length, 1, 'busy status avoids message fetch');
  f.setSnapshot([typedUser(turn.messageID), voiceAnswer('msg_current', turn.messageID, 'Current answer')]);
  await f.context.checkTypedReply(turn);
  assert.equal(f.utterances.length, 1);
  assert.equal(f.utterances[0].text, 'Current answer');
  assert.equal(f.utterances[0].voice.name, 'Device voice');
  assert.equal(f.played.length, 0, 'no NVIDIA or online voice used');
  f.utterances[0].onstart(); assert.equal(f.state.typedVoiceStage, 'Speaking'); assert.equal(f.stages.at(-1), 'Speaking');
  await f.context.checkTypedReply(turn); assert.equal(f.utterances.length, 1);
  f.utterances[0].onend();
  assert.equal(f.state.typedVoiceTurn, null); assert.equal(f.stages.at(-1), 'Idle');
  await f.context.checkTypedReply(turn); assert.equal(f.utterances.length, 1);
  assert.ok(f.requests.every(request => !request.options.method && request.options.directory === f.session.directory));
});

test('typed narration skips incomplete, tool, hidden synthetic and other-device answers', async () => {
  const f = typedFixture(), turn = f.begin();
  const user = typedUser(turn.messageID);
  const tool = voiceAnswer('msg_tool', turn.messageID, 'Working on it', { finish: 'tool-calls' });
  const stream = voiceAnswer('msg_partial', turn.messageID, 'Streaming', { time: { created: 1 } });
  const outside = voiceAnswer('msg_other', turn.messageID, 'Outside', { sessionID: 'ses_unrelated' });
  const summary = voiceAnswer('msg_summary', turn.messageID, 'Summary', { summary: true });
  f.setSnapshot([user, tool, stream, outside, summary]);
  f.context.acceptTypedReplyTurn(turn); await flush();
  assert.equal(f.utterances.length, 0);
  const final = voiceAnswer('msg_final', turn.messageID, 'Final answer.');
  final.parts.push({ type: 'text', synthetic: true, text: 'Internal hidden text' }, { type: 'reasoning', text: 'Private reasoning' });
  f.setSnapshot([user, tool, outside, summary, final]);
  await f.context.checkTypedReply(turn);
  assert.equal(f.utterances[0].text, 'Final answer.');
  f.utterances[0].onend();
  const next = f.begin('msg_fresh'); f.setSnapshot([typedUser(next.messageID), voiceAnswer('msg_fresh_reply', next.messageID, 'Stale after another device'), typedUser('msg_other_user')]);
  f.context.acceptTypedReplyTurn(next); await flush();
  assert.equal(f.utterances.length, 1); assert.equal(f.state.typedVoiceTurn, null);
});

test('speaker mute immediately cancels typed speech, persists and never replays when unmuted', async () => {
  const f = typedFixture(), waiting = f.begin('msg_waiting');
  f.setSnapshot([typedUser(waiting.messageID), voiceAnswer('msg_wait_answer', waiting.messageID, 'Pending answer')]);
  f.context.setVoiceSpeakerMuted(true);
  f.context.acceptTypedReplyTurn(waiting); await flush();
  assert.equal(f.utterances.length, 0); assert.equal(f.preferences.get('seneschal-speaker-muted'), true);
  assert.equal(f.begin(), undefined, 'muted sends cannot arm speech');
  f.context.setVoiceSpeakerMuted(false); assert.equal(f.preferences.get('seneschal-speaker-muted'), false);
  assert.equal(f.utterances.length, 0);
  const playing = f.begin('msg_playing');
  f.setSnapshot([typedUser(playing.messageID), voiceAnswer('msg_play_answer', playing.messageID, 'A'.repeat(500))]);
  f.context.acceptTypedReplyTurn(playing); await flush();
  const previous = f.utterances[0]; previous.onstart();
  f.context.setVoiceSpeakerMuted(true);
  assert.equal(f.state.typedVoiceTurn, null); assert.equal(f.state.typedVoiceStage, '');
  assert.ok(f.cancellations.includes('local')); previous.onend(); previous.onerror();
  f.context.setVoiceSpeakerMuted(false); assert.equal(f.utterances.length, 1, 'late callbacks did not start another chunk');
});

test('switching sessions or a new turn invalidates a late read-only reply check', async () => {
  const f = typedFixture(), turn = f.begin(); let release;
  f.context.api = route => route === '/session/status' ? Promise.resolve({}) : new Promise(resolve => { release = resolve; });
  f.context.acceptTypedReplyTurn(turn); await flush();
  f.state.currentSessionID = 'ses_other';
  release([typedUser(turn.messageID), voiceAnswer('msg_late', turn.messageID, 'Late answer')]); await flush();
  assert.equal(f.utterances.length, 0);
  f.state.currentSessionID = f.session.id;
  const newer = f.begin('msg_newer');
  assert.ok(newer); assert.notEqual(newer, turn);
  await f.context.checkTypedReply(turn);
  assert.equal(f.state.typedVoiceTurn, newer);
});

test('typed narration uses local voices by default even if NVIDIA is selected for Talk; cloud requires separate explicit opt-in', async () => {
  const f = typedFixture({ nvidiaSelected: true });
  let turn = f.begin(); f.setSnapshot([typedUser(turn.messageID), voiceAnswer('msg_local', turn.messageID, 'Default local answer')]);
  f.context.acceptTypedReplyTurn(turn); await flush();
  assert.equal(f.utterances.length, 1); assert.equal(f.played.length, 0); f.utterances[0].onend();
  f.controls.voiceServiceSelect.value = 'browser'; // Typed provider selection never changes Talk.
  f.context.setTypedVoiceProvider('nvidia'); await flush();
  assert.equal(f.controls.voiceServiceSelect.value, 'browser');
  assert.equal(f.preferences.get('seneschal-typed-voice-provider'),'nvidia');
  assert.equal(f.begin('msg_no_consent'),undefined);assert.equal(f.utterances.length,1);assert.equal(f.played.length,0);
  f.context.setTypedCloudConsent(true); await flush();
  turn = f.begin('msg_cloud'); f.setSnapshot([typedUser(turn.messageID), voiceAnswer('msg_cloud_answer', turn.messageID, 'Opted-in cloud answer')]);
  f.context.acceptTypedReplyTurn(turn); await flush();
  assert.deepEqual(f.played, ['Opted-in cloud answer']); assert.equal(f.utterances.length, 1);
  f.playback().onState('Speaking'); assert.equal(f.state.typedVoiceStage, 'Speaking');
  f.context.setVoiceSpeakerMuted(true); f.playback().onEnd(); f.playback().onError();
  assert.ok(f.cancellations.includes('nvidia'));
  f.context.setVoiceSpeakerMuted(false);
  f.context.window.SeneschalNvidiaVoice.readyTyped = () => false;
  turn = f.begin('msg_no_consent'); f.setSnapshot([typedUser(turn.messageID), voiceAnswer('msg_no_consent_answer', turn.messageID, 'Do not upload')]);
  f.context.acceptTypedReplyTurn(turn); await flush();
  assert.deepEqual(f.played, ['Opted-in cloud answer']); assert.equal(f.utterances.length, 1);
  assert.match(f.controls.voiceReplyStatus.textContent, /Review typed-reply consent/);
});

test('NVIDIA not configured keeps the selected provider and never falls back to local narration', async () => {
  const f=typedFixture({availability:'unconfigured'});f.context.setTypedVoiceProvider('nvidia');await flush();
  assert.match(f.controls.typedNvidiaVoiceStatus.textContent,/not configured/);assert.equal(f.controls.typedVoiceProviderSelect.value,'nvidia');
  f.context.setTypedCloudConsent(true);const turn=f.begin();f.setSnapshot([typedUser(turn.messageID),voiceAnswer('msg_unconfigured',turn.messageID,'Keep text local')]);f.context.acceptTypedReplyTurn(turn);await flush();await flush();
  assert.deepEqual(f.played,[]);assert.deepEqual(f.utterances,[]);assert.equal(f.state.typedVoiceTurn,null);
  assert.equal(f.state.typedVoiceProvider,'nvidia');assert.match(f.controls.voiceReplyStatus.textContent,/not configured/);
  f.setAvailability('configured');await f.context.refreshTypedVoiceAvailability();
  const retry=f.begin('msg_retry');f.setSnapshot([typedUser(retry.messageID),voiceAnswer('msg_retry_answer',retry.messageID,'New reply')]);f.context.acceptTypedReplyTurn(retry);await flush();
  assert.deepEqual(f.played,['New reply']);
  f.context.setTypedVoiceProvider('local');assert.ok(f.cancellations.includes('nvidia'));assert.equal(f.preferences.get('seneschal-typed-voice-nvidia'),false);
  f.playback().onEnd();f.playback().onError();assert.equal(f.state.typedVoiceTurn,null);assert.equal(f.utterances.length,0);
  f.context.setTypedVoiceProvider('nvidia');assert.equal(f.begin('msg_requires_fresh_consent'),undefined);
});

test('NVIDIA-selected approvals stay silent until separate consent, even with typed NVIDIA narration enabled', async () => {
  const f = typedFixture({ typedProvider:'nvidia', typedCloud:true, approvalEnabled:true });
  await f.ask('p_1');
  assert.equal(f.alerts.length,0); assert.equal(f.utterances.length,0);
  assert.match(f.controls.approvalVoiceRouteStatus.textContent,/separate NVIDIA alert consent/);
  f.context.setApprovalCloudConsent(true); await flush();
  assert.equal(f.preferences.get('seneschal-approval-voice-nvidia'),true); assert.equal(f.alerts.length,0,'consent does not replay a pending alert');
  await f.ask('p_2'); assert.equal(f.alerts.length,1); assert.equal(f.utterances.length,0);
  f.alerts[0].onState('Speaking'); assert.match(f.controls.approvalVoiceRouteStatus.textContent,/with NVIDIA/);
  f.alerts[0].onEnd(); assert.match(f.controls.approvalVoiceRouteStatus.textContent,/Last approval alert: NVIDIA/);
  assert.equal(f.state.approvalVoiceTurn,null);
});

test('approval failures and unavailable providers retain the selected route without fallback', async () => {
  const f = typedFixture({ typedProvider:'nvidia', approvalEnabled:true, approvalCloud:true, availability:'unconfigured' });
  await f.ask('p_1'); assert.equal(f.alerts.length,0); assert.equal(f.utterances.length,0); assert.match(f.controls.approvalVoiceRouteStatus.textContent,/No Browser voice was used/);
  f.setAvailability('configured'); await f.context.refreshTypedVoiceAvailability(); await f.ask('p_2');
  assert.equal(f.alerts.length,1); f.alerts[0].onError();
  assert.equal(f.utterances.length,0); assert.match(f.controls.approvalVoiceRouteStatus.textContent,/No Browser voice was used/);
  assert.equal(f.controls.typedVoiceProviderSelect.value,'nvidia');
});

test('approval playback is canceled before typed reply playback and stale alert callbacks cannot stop the answer', async () => {
  const f = typedFixture({ typedProvider:'nvidia', typedCloud:true, approvalEnabled:true, approvalCloud:true });
  const turn=f.begin(); await f.ask('p_1'); await f.ask('p_2'); assert.equal(f.alerts.length,1,'no simultaneous reminders');
  const stale=f.alerts[0]; stale.onState('Speaking');
  f.setSnapshot([typedUser(turn.messageID),voiceAnswer('msg_final',turn.messageID,'New reply')]);
  f.context.acceptTypedReplyTurn(turn); await flush();
  assert.deepEqual(f.cancellations,['nvidia']); assert.deepEqual(f.played,['New reply']);
  f.playback().onState('Speaking'); stale.onState('Speaking'); stale.onEnd(); stale.onError();
  assert.deepEqual(f.cancellations,['nvidia']); assert.equal(f.state.typedVoiceStage,'Speaking');
  await f.ask('p_3'); assert.equal(f.alerts.length,1,'do not interrupt spoken reply');
});

test('mute, switching provider, and withdrawing approval consent cancel alerts without replaying them', async () => {
  const f=typedFixture({ typedProvider:'nvidia', approvalEnabled:true, approvalCloud:true });
  await f.ask('p_1'); f.context.setVoiceSpeakerMuted(true); f.context.setVoiceSpeakerMuted(false);
  assert.deepEqual(f.cancellations,['nvidia']); assert.equal(f.alerts.length,1);
  await f.ask('p_2'); f.context.setApprovalCloudConsent(false); assert.deepEqual(f.cancellations,['nvidia','nvidia']);
  f.context.setApprovalCloudConsent(true); await f.ask('p_3'); f.context.setTypedVoiceProvider('local');
  assert.deepEqual(f.cancellations,['nvidia','nvidia','nvidia']); assert.equal(f.preferences.get('seneschal-approval-voice-nvidia'),false);
  await f.ask('p_4'); assert.equal(f.utterances.length,1); assert.equal(f.utterances[0].voice.localService,true);
  f.utterances[0].onstart(); assert.match(f.controls.approvalVoiceRouteStatus.textContent,/Browser device-local/);
  f.context.setApprovalVoiceAlerts(false); assert.equal(f.cancellations.at(-1),'local'); assert.equal(f.controls.voiceApprovalAlerts.checked,false); assert.equal(f.controls.approvalVoiceAlerts.checked,false);
  await f.ask('p_5'); assert.equal(f.utterances.length,1);
});

test('a local speech failure never silently selects an online voice or uploads text', async () => {
  const f = typedFixture({ localAvailable: false }), turn = f.begin();
  f.setSnapshot([typedUser(turn.messageID), voiceAnswer('msg_unavailable', turn.messageID, 'No fallback test')]);
  f.context.acceptTypedReplyTurn(turn); await flush();
  assert.equal(f.utterances.length, 0); assert.equal(f.played.length, 0);
  assert.match(f.controls.voiceReplyStatus.textContent, /device-local voice/);
  assert.equal(f.state.typedVoiceTurn, null);
});

test('typed spoken prose is chunked and code fences and private message parts are not read', async () => {
  const f = typedFixture(), turn = f.begin();
  const prose = 'Here is a sentence to read aloud. '.repeat(30);
  const final = voiceAnswer('msg_long', turn.messageID, prose + '\n```js\nPRIVATE_CODE\n```');
  f.setSnapshot([typedUser(turn.messageID), final]);
  f.context.acceptTypedReplyTurn(turn); await flush();
  for (let i = 0; i < f.utterances.length; i++) f.utterances[i].onend();
  assert.ok(f.utterances.length > 1);
  assert.ok(f.utterances.every(utterance => utterance.text.length <= 240 && !utterance.text.includes('PRIVATE_CODE')));
  assert.match(f.utterances.map(utterance => utterance.text).join(' '), /Code block omitted/);
});

test('ordinary typed send arms its exact message ID only once; uncertain delivery and internally generated sends do not speak', async () => {
  const f = typedFixture(), noop = () => {};
  f.context.CustomEvent = class { constructor(type, options) {this.type=type;this.detail=options?.detail;} };
  f.context.window.dispatchEvent = noop;
  Object.assign(f.state, { openCodeCommands: [], selectedAgent: 'build', selectedVariants: {}, statuses: {} });
  Object.assign(f.context, {
    selectedModel: () => ({ providerID: 'synthetic', id: 'fixture', value: 'synthetic/fixture' }),
    expandSessionReferences: async value => value, setPromptDeliveryStatus: noop, promptToolRestrictions: () => ({}), runtimeInstructionSystem: () => '',
    renderAttachments: noop, renderHeader: noop, renderMessages: noop, updateConversationClearance: noop, log: noop, refreshMessages: noop
  });
  const app = fs.readFileSync(path.join(__dirname, '../app/app.js'), 'utf8');
  vm.runInContext(app.slice(app.indexOf('  async function sendPrompt('), app.indexOf('  async function expandSessionReferences(')), f.context);
  f.context.submitSessionInput = async (id, dir, body, ready) => {
    ready();
    assert.match(body.messageID, /^msg_[0-9a-f]{12}[0-9A-Za-z]{14}$/);
    assert.equal(f.state.typedVoiceTurn.messageID, body.messageID);
    assert.equal(f.state.typedVoiceTurn.accepted, false);
    f.setSnapshot([typedUser(body.messageID), voiceAnswer('msg_final', body.messageID, 'Acknowledged answer')]);
    // The engine may already have returned an idle event; it must not speak
    // before acknowledgement of the user's send.
    await f.context.checkTypedReply(); assert.equal(f.requests.length, 0);
  };
  assert.equal(await f.context.sendPrompt('My typed question', { typed: true }), true);
  await flush(); assert.equal(f.utterances.length, 1); f.utterances[0].onend();
  f.context.submitSessionInput = async (_id, _dir, body, ready) => {
    ready(); f.setSnapshot([typedUser(body.messageID), voiceAnswer('msg_uncertain', body.messageID, 'Must not read ambiguous delivery')]);
    throw Object.assign(Error('uncertain'), { inputMayHaveReachedEngine: true });
  };
  assert.equal(await f.context.sendPrompt('Another typed question', { typed: true }), false);
  await f.context.checkTypedReply(); assert.equal(f.utterances.length, 1); assert.equal(f.state.typedVoiceTurn, null);
  f.context.submitSessionInput = async (_id, _dir, _body, ready) => ready();
  assert.equal(await f.context.sendPrompt('Generated task'), true);
  assert.equal(f.state.typedVoiceTurn, null); assert.equal(f.utterances.length, 1);
});
