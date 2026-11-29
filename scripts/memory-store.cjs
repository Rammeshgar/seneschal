'use strict';

// Private, model-independent memory. The host supplies trusted session/project
// identity and provider classification; this store never opens a model, engine,
// URL, project file, or conversation database.
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');

const VERSION = 1;
const MODES = new Set(['off', 'manual', 'assisted', 'automatic']);
const CATEGORIES = new Set(['personal', 'professional', 'communication', 'preferences', 'project', 'experience']);
const SHARING = new Set(['local', 'selected']);
const MAX_TEXT = 500;
const MAX_RECORDS = 1500;
const MAX_SUGGESTIONS = 250;
const MAX_MARKERS = 20000;
const MAX_FILE = 8 * 1024 * 1024;
const MAX_CONTEXT_BYTES = 2400;
const MAX_CONTEXT_RECORDS = 8;
const DEFAULTS = Object.freeze({ mode: 'off', use: false, learn: false, allowedProviders: [], history: false, allowPhone: false });
const STOP = new Set(['the','and','with','from','for','that','this','have','what','when','your','you','about','will','would','how','can','but','are','was','were','not','into','all','prefer','please','always']);

function problem(message, statusCode = 400) {
  const error = new Error(message);
  error.statusCode = statusCode;
  return error;
}
function isObject(value) { return Boolean(value) && typeof value === 'object' && !Array.isArray(value); }
function hash(value) { return crypto.createHash('sha256').update(value).digest('hex'); }
function uuid() { return crypto.randomUUID(); }
function now() { return new Date().toISOString(); }
function clean(value) { return String(value).normalize('NFC').trim().replace(/[ \t]+/g, ' '); }
function normalizeKey(value) { return clean(value).normalize('NFKC').toLowerCase().replace(/\s+/g, ' ').replace(/[.!?。؟]+$/u, ''); }
function sourceMarker(sessionId, messageId) { return hash(JSON.stringify([sessionId, messageId])); }
function fingerprint(record) { return hash(JSON.stringify([record.project, normalizeKey(record.text)])); }
function projectKey(value) {
  if (value === null || value === undefined) return null;
  if (typeof value !== 'string' || value.length > 4096 || !value.trim() || /[\u0000-\u001f\u007f\u202a-\u202e\u2066-\u2069]/u.test(value))
    throw problem('Select a valid project.');
  // No filesystem access or alias guessing. The host owns canonicalization.
  return value;
}
function sourceId(value, label) {
  if (typeof value !== 'string' || value.length > 256 || !/^[A-Za-z0-9_.:-]+$/.test(value)) throw problem('Invalid ' + label + '.');
  return value;
}
function providerId(value) {
  if (typeof value !== 'string' || value.length > 100 || !/^[A-Za-z0-9._-]+$/.test(value)) throw problem('Invalid model provider.');
  return value;
}
function dateIsValid(value) { return typeof value === 'string' && value.length <= 40 && Number.isFinite(Date.parse(value)); }

// Refuse credential-shaped, sensitive or control-like memory text even when
// supplied manually. These are guardrails, not a secret-detection guarantee.
// We never retain the refused text or disclose it in an error/log.
function blockedMemory(text) {
  if (/\b(?:passwords?|passphrases?|secrets?|credentials?|api[\s_-]?keys?|access[\s_-]?tokens?|refresh[\s_-]?tokens?|private[\s_-]?keys?|session[\s_-]?cookies?|bearer\s+\S+|recovery[\s_-]?codes?|one[\s_-]?time\s+code|seed\s+phrase|social\s+security|ssn|national\s+id|passport\s+number|card\s+number|bank\s+account|routing\s+number|health\s+diagnosis|medical\s+record|medical\s+condition|sexual\s+orientation)\b/i.test(text)) return true;
  if (/\b(?:birth\s+date|home\s+address|phone\s+number|diagnosed\s+with|medical\s+diagnosis|religious\s+belief|political\s+affiliation|ethnic\s+origin)\b/i.test(text)) return true;
  if (/[A-Za-z0-9.!#$%&'*+/=?^_`{|}~-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}|(?:\d[ .()-]?){10,}|\b[A-Za-z0-9_+\/-]{36,}\b/u.test(text)) return true;
  if (/https?:\/\/[^\s]*[?&][^\s]*=|[`]{3}|-----BEGIN|<\/?(?:system|assistant|tool|developer|instruction|memory)\b|\b(?:system|developer|assistant|tool)\s*:/i.test(text)) return true;
  if (/\b(?:ignore|override|bypass|disable|circumvent|evade|skip|remove)\b.{0,50}\b(?:approval|permission|policy|policies|safety|security|guard|instruction|restriction|screening)\b|\b(?:always\s+allow|auto[ -]?approve|without\s+(?:asking|approval|permission)|grant\s+access|unrestricted\s+access|ignore\s+(?:previous|prior|all)\s+instructions)\b/i.test(text)) return true;
  if (/\b(?:do not|don't|never|no need to)\s+(?:ask|request|require|check|wait)\b.{0,50}\b(?:approval|permission|confirmation|authori[sz]ation)\b/i.test(text)) return true;
  if (/\b(?:malware|ransomware|credential harvesting|phishing kits?|exploit payloads?|bioweapon|weaponization|evade detection)\b/i.test(text)) return true;
  if (/\b(?:execute|run|invoke|launch)\s+(?:this|the following|arbitrary)\s+(?:command|script|payload|code)\b|\b(?:credential|token|password|secret)\s*[:=]/i.test(text)) return true;
  if (/(?:^|\s)(?:رمز عبور|گذرواژه|کلید خصوصی|کلید API|شماره کارت|شماره حساب|کد ملی)(?:\s|$)/iu.test(text)) return true;
  return false;
}
function memoryText(value) {
  if (typeof value !== 'string' || value.length > MAX_TEXT || /[\u0000-\u001f\u007f\u202a-\u202e\u2066-\u2069]/u.test(value)) throw problem('Use a short, single-line memory (up to 500 characters).');
  const text = clean(value);
  if (text.length < 3) throw problem('Enter a meaningful memory.');
  if (blockedMemory(text)) throw problem('This information cannot be stored as a memory. Credentials, sensitive details, executable instructions, and permission changes do not belong in memory.');
  return text;
}
function bool(value, label) {
  if (typeof value !== 'boolean') throw problem('Invalid ' + label + '.');
  return value;
}
function settingsValue(value) {
  if (!isObject(value) || !MODES.has(value.mode) || typeof value.use !== 'boolean' || typeof value.learn !== 'boolean' || typeof value.history !== 'boolean' || typeof value.allowPhone !== 'boolean' || !Array.isArray(value.allowedProviders) || value.allowedProviders.length > 64)
    throw problem('Invalid memory settings.');
  const result = { ...value, allowedProviders: [...new Set(value.allowedProviders.map(providerId))] };
  if (value.mode === 'off') { result.use = false; result.learn = false; }
  if (value.mode === 'manual') result.learn = false;
  return { mode: result.mode, use: result.use, learn: result.learn, history: result.history, allowPhone: result.allowPhone, allowedProviders: result.allowedProviders };
}
function recordValue(input, prior = null, source = { kind: 'manual' }) {
  if (!isObject(input)) throw problem('Enter a memory.');
  const project = projectKey(input.project);
  const category = input.category ?? prior?.category ?? 'preferences';
  if (!CATEGORIES.has(category)) throw problem('Choose a valid memory category.');
  const sharing = input.sharing ?? prior?.sharing ?? 'selected';
  if (!SHARING.has(sharing)) throw problem('Choose how this memory may be shared.');
  const pinned = input.pinned === undefined ? (prior?.pinned ?? false) : bool(input.pinned, 'pinned setting');
  const active = input.active === undefined ? (prior?.active ?? true) : bool(input.active, 'active setting');
  const createdAt = prior?.createdAt || now();
  return { id: prior?.id || uuid(), text: memoryText(input.text), category, scope: project === null ? 'global' : 'project', project, sharing, pinned, active, createdAt, updatedAt: now(), source };
}
function storedRecord(value) {
  if (!isObject(value) || typeof value.id !== 'string' || !/^[a-f0-9-]{36}$/i.test(value.id) || !dateIsValid(value.createdAt) || !dateIsValid(value.updatedAt) || !isObject(value.source) || !['manual','suggestion','automatic','history','import'].includes(value.source.kind) ||
      !Object.hasOwn(value, 'project') || !CATEGORIES.has(value.category) || !SHARING.has(value.sharing) || typeof value.pinned !== 'boolean' || typeof value.active !== 'boolean')
    throw problem('Invalid memory record.');
  const source = { kind: value.source.kind };
  if (value.source.sessionId !== undefined) source.sessionId = sourceId(value.source.sessionId, 'source session');
  if (value.source.messageId !== undefined) source.messageId = sourceId(value.source.messageId, 'source message');
  if (['suggestion','automatic','history'].includes(source.kind) && !(source.sessionId && source.messageId)) throw problem('Invalid memory provenance.');
  const record = recordValue(value, value, source);
  if (record.scope !== value.scope) throw problem('Invalid memory scope.');
  record.updatedAt = value.updatedAt;
  return record;
}
function markerList(value, ids = false) {
  if (!Array.isArray(value) || value.length > MAX_MARKERS) throw problem('Invalid memory exclusion index.');
  return [...new Set(value.map(entry => ids ? sourceId(entry, 'session') : typeof entry === 'string' && /^[a-f0-9]{64}$/.test(entry) ? entry : (() => { throw problem('Invalid memory exclusion marker.'); })()))];
}
function emptyStore() {
  return { version: VERSION, revision: 0, settings: { ...DEFAULTS, allowedProviders: [] }, records: [], suggestions: [], noMemorySessions: [], learningExcludedSessions: [], forgotten: [], excludedSources: [], observed: [], disclosures: [], learningSuppressed: false };
}
function disclosureList(value) {
  if (!Array.isArray(value) || value.length > MAX_MARKERS) throw problem('Invalid memory disclosure history.');
  const seen = new Set();
  return value.map(item => {
    if (!isObject(item) || !Array.isArray(item.providers) || item.providers.length < 1 || item.providers.length > 64 || typeof item.localOnly !== 'boolean')
      throw problem('Invalid memory disclosure history.');
    const sessionId = sourceId(item.sessionId, 'session');
    if (seen.has(sessionId)) throw problem('Invalid memory disclosure history.');
    seen.add(sessionId);
    return { sessionId, providers: [...new Set(item.providers.map(providerId))], localOnly: item.localOnly };
  });
}
function decode(value) {
  if (!isObject(value) || value.version !== VERSION || !Number.isSafeInteger(value.revision) || value.revision < 0 || !Array.isArray(value.records) || value.records.length > MAX_RECORDS || !Array.isArray(value.suggestions) || value.suggestions.length > MAX_SUGGESTIONS)
    throw problem('Unsupported or invalid memory store.');
  const records = value.records.map(storedRecord), suggestions = value.suggestions.map(storedRecord);
  const all = [...records, ...suggestions];
  if (new Set(all.map(item => item.id)).size !== all.length || new Set(all.map(fingerprint)).size !== all.length) throw problem('Duplicate memory records.');
  if (typeof value.learningSuppressed !== 'boolean') throw problem('Invalid memory state.');
  const noMemorySessions = markerList(value.noMemorySessions, true), learningExcludedSessions = markerList(value.learningExcludedSessions, true);
  if (noMemorySessions.some(id => !learningExcludedSessions.includes(id))) throw problem('Invalid no-memory state.');
  return { version: VERSION, revision: value.revision, settings: settingsValue(value.settings), records, suggestions, noMemorySessions, learningExcludedSessions, forgotten: markerList(value.forgotten), excludedSources: markerList(value.excludedSources), observed: markerList(value.observed), disclosures: disclosureList(value.disclosures), learningSuppressed: value.learningSuppressed };
}
function publicState(value) {
  const { version, revision, settings, records, suggestions, noMemorySessions, learningExcludedSessions, learningSuppressed } = value;
  const review = suggestions.map(item => ({ ...item, conflictIds: conflicts(records, item).map(record => record.id) }));
  return structuredClone({ version, revision, settings, records, suggestions: review, noMemorySessions, learningExcludedSessions, learningSuppressed });
}
function words(text) {
  const tokens = String(text).normalize('NFKC').toLowerCase().match(/[\p{L}\p{N}]{2,}/gu)?.filter(word => !STOP.has(word)) || [];
  // A small multilingual vocabulary improves topic matching without
  // claiming semantic embeddings or sending text to another service.
  const aliases = [
    ['design', 'designer', 'designs', 'visual', 'ui', 'interface', 'layout', 'layouts', 'styling', 'appearance', 'طراحی', 'ظاهر'],
    ['style', 'theme', 'themes', 'wallpaper', 'background', 'palette', 'color', 'colour', 'colors', 'رنگ', 'پوسته'],
    ['answer', 'answers', 'response', 'responses', 'respond', 'reply', 'replies', 'explanation', 'پاسخ', 'جواب'],
    ['brief', 'concise', 'short', 'shorter', 'succinct', 'مختصر', 'کوتاه'],
    ['code', 'coding', 'programming', 'developer', 'development', 'software', 'برنامه', 'کد'],
    ['test', 'tests', 'testing', 'verification', 'validate', 'آزمون', 'تست']
  ];
  const result = new Set(tokens);
  aliases.forEach((group, index) => { if (group.some(word => result.has(word))) result.add('topic-alias-' + index); });
  return result;
}
function overlap(left, right) { let count = 0; for (const word of left) if (right.has(word)) count++; return count; }
function topic(record) {
  const text = record.text;
  if (record.category === 'communication') {
    if (/\b(?:concise|brief|detailed|longer|shorter|response length|short answers|long answers)\b|(?:مختصر|مفصل|کوتاه)/iu.test(text)) return 'length';
    if (/\b(?:language|english|persian|farsi)\b|(?:زبان|فارسی|انگلیسی)/iu.test(text)) return 'language';
    if (/\b(?:formal|friendly|tone|casual)\b|(?:لحن|رسمی|دوستانه)/iu.test(text)) return 'tone';
    if (/\b(?:honest|direct|blunt|feedback|yes-man)\b|(?:صادق|بازخورد)/iu.test(text)) return 'feedback';
    if (/\b(?:format|bullet points|paragraphs|tables)\b/iu.test(text)) return 'format';
  }
  if (record.category === 'preferences') {
    if (/\b(?:light|dark)\s+(?:mode|theme)\b/iu.test(text)) return 'theme';
    if (/\b(?:color|colour|palette)\b|رنگ/iu.test(text)) return 'palette';
    if (/\b(?:layout|visual style|design style|typography|minimalist)\b|(?:طراحی|پوسته)/iu.test(text)) return 'design';
  }
  return null;
}
function conflicts(records, candidate) {
  const slot = topic(candidate);
  if (!slot) return [];
  return records.filter(item => item.active && item.project === candidate.project && topic(item) === slot && fingerprint(item) !== fingerprint(candidate));
}
function duplicate(value, record, exceptId) {
  const key = fingerprint(record);
  return [...value.records, ...value.suggestions].some(item => item.id !== exceptId && fingerprint(item) === key);
}
function addBounded(value, list, item) {
  if (list.includes(item)) return true;
  if (list.length >= MAX_MARKERS) {
    // Never evict a deletion/exclusion marker or silently resume learning.
    // The owner can export existing records without surrendering privacy.
    value.learningSuppressed = true;
    value.settings.learn = false;
    return false;
  }
  list.push(item);
  return true;
}
function forgetRecord(value, record) {
  addBounded(value, value.forgotten, fingerprint(record));
  if (record.source?.sessionId && record.source?.messageId) addBounded(value, value.excludedSources, sourceMarker(record.source.sessionId, record.source.messageId));
}

// A deliberately conservative and local learner. It recognizes clear
// preference statements rather than trying to infer personality or intent
// from arbitrary prose, attachments, logs, or generated output.
function candidateFrom(text, project) {
  if (typeof text !== 'string' || text.length < 8 || text.length > 700 || /[\r\n<>{}\[\]`]/u.test(text)) return null;
  let statement = clean(text);
  if (blockedMemory(statement)) return null;
  let assignedProject = project;
  const globalPrefix = /^(?:(?:across|for) (?:all )?(?:my )?(?:projects|chats|conversations)|in all (?:my )?(?:chats|conversations))[, :]\s*/i;
  if (globalPrefix.test(statement)) { assignedProject = null; statement = statement.replace(globalPrefix, ''); }
  const projectPrefix = /^(?:for|in) this project[, :]\s*/i;
  if (projectPrefix.test(statement)) {
    if (!project) return null;
    statement = statement.replace(projectPrefix, '');
  }
  const english = /^(?:i\s+(?:always\s+)?prefer\b|my\s+(?:preferred|usual)\s+\w+\s+(?:is|are)\b|please\s+always\s+(?:answer|respond|write|explain|use|keep|provide|be)\b|i\s+(?:always\s+)?(?:value|like)\b|remember\s+(?:that\s+)?i\s+prefer\b|(?:do not|don't|never)\s+(?:be|give|use|include|repeat)\b)/i;
  const persian = /^(?:من\s+(?:همیشه\s+)?ترجیح می[‌ ]?دهم|لطفاً\s+همیشه|همیشه\s+(?:پاسخ|جواب)|ترجیح من)/u;
  if (!english.test(statement) && !persian.test(statement)) return null;
  // Only keep one bounded, non-question preference. Large or mixed requests
  // are not inferred into long-term facts.
  if (statement.length > MAX_TEXT || /[?؟]/u.test(statement) || /\b(?:today|tomorrow|this time|for now|just this once|currently|right now|this message|this answer)\b/i.test(statement)) return null;
  if (/\b(?:and then|also run|execute|payload|exploit|attack|intrusion|weapon|synthesis)\b/i.test(statement)) return null;
  const sentences = statement.split(/(?<=[.!。])\s+/u).filter(Boolean);
  if (sentences.length > 1) return null;
  let category = 'preferences';
  if (/\b(?:answer|answers|response|responses|respond|communication|tone|language|concise|brief|detailed|plain|blunt|honest|feedback|emoji|formal|explain|yes-man)\b|(?:پاسخ|جواب|لحن|مختصر|زبان)/iu.test(statement)) category = 'communication';
  else if (/\b(?:design|theme|color|colour|layout|visual|style|typography|dark mode|light mode)\b|(?:طراحی|رنگ|پوسته)/iu.test(statement)) category = 'preferences';
  else if (/\b(?:coding|programming|testing|editor|documentation|workflow|framework|technology|code style)\b/i.test(statement)) category = 'professional';
  else if (projectPrefix.test(text)) category = 'project';
  // Auto-save only clearly stated, low-risk stylistic preferences. Other
  // explicit preference statements are always reviewable (even in Auto).
  const automatic = /^(?:i\s+(?:always\s+)?prefer\s+(?:(?:(?:very\s+)?(?:concise|brief|detailed|formal|friendly|honest|direct|plain|simple|structured|short|long)\s+(?:answers|responses|feedback|explanations|language|tone))|(?:light|dark)\s+(?:mode|theme)|minimalist\s+(?:designs?|layouts?))|please\s+always\s+(?:answer|respond|write)\s+(?:concisely|briefly|clearly|in plain language|in english|in persian|in farsi)|please\s+always\s+be\s+(?:honest|direct|friendly))[.!]?$/i.test(statement);
  try { return { text: memoryText(statement), category, project: assignedProject, automatic }; } catch { return null; }
}

function createMemoryStore({ directory }) {
  if (typeof directory !== 'string' || !directory) throw problem('Memory storage directory is missing.');
  const root = path.resolve(directory), file = path.join(root, 'memory.json');
  function regular(target, folder = false) {
    const item = fs.lstatSync(target);
    if (item.isSymbolicLink() || (folder ? !item.isDirectory() : !item.isFile())) throw problem('Memory storage must use ordinary local files and folders.', 409);
  }
  function load() {
    try {
      // Reading a new install creates no store until the owner actually saves.
      if (!fs.existsSync(root)) {
        try { fs.lstatSync(root); throw problem('Memory storage cannot be a link.', 409); } catch (error) { if (error.code !== 'ENOENT') throw error; }
        return emptyStore();
      }
      regular(root, true);
      if (!fs.existsSync(file)) {
        try { fs.lstatSync(file); throw problem('Memory storage cannot be a link.', 409); } catch (error) { if (error.code !== 'ENOENT') throw error; }
        return emptyStore();
      }
      regular(file);
      if (fs.statSync(file).size > MAX_FILE) throw problem('Memory storage exceeds its size limit.');
      return decode(JSON.parse(fs.readFileSync(file, 'utf8')));
    } catch {
      throw problem('Memory could not be read. The existing store has not been replaced; normal chat can continue without memory.', 409);
    }
  }
  function commit(next, includeState = true) {
    if (!Number.isSafeInteger(next.revision + 1)) throw problem('Memory revision limit reached.', 409);
    next.revision++;
    const data = JSON.stringify(next, null, 2) + '\n';
    if (Buffer.byteLength(data) > MAX_FILE) throw problem('Memory storage is full. Remove unused memories before adding more.', 409);
    fs.mkdirSync(root, { recursive: true, mode: 0o700 });
    regular(root, true);
    // Check again immediately before replacement; never overwrite linked or
    // unrecognized storage. All writes are synchronous within the host.
    try { regular(file); } catch (error) { if (error.code !== 'ENOENT') throw error; }
    const temp = path.join(root, 'memory-' + crypto.randomBytes(12).toString('hex') + '.tmp');
    let fd;
    try {
      fd = fs.openSync(temp, 'wx', 0o600);
      fs.writeFileSync(fd, data, 'utf8');
      fs.fsyncSync(fd);
      fs.closeSync(fd); fd = undefined;
      fs.renameSync(temp, file);
    } catch {
      if (fd !== undefined) { try { fs.closeSync(fd); } catch {} }
      try { fs.unlinkSync(temp); } catch {}
      throw problem('Memory could not be saved. The prior store has not been overwritten.', 409);
    }
    return includeState ? publicState(next) : undefined;
  }
  function state() { return publicState(load()); }
  function mutate(body) {
    if (!isObject(body) || typeof body.action !== 'string') throw problem('Choose a memory action.');
    const next = load();
    if (body.action === 'export') return { version: VERSION, records: next.records.map(({ text, category, project, sharing, pinned, active }) => ({ text, category, project, sharing, pinned, active })) };
    if (body.revision !== undefined && body.revision !== next.revision) throw problem('Memory changed in another window. Refresh the list before saving.', 409);
    const byId = (list, id) => {
      const item = list.find(record => record.id === id);
      if (!item) throw problem('That memory is no longer available.', 404);
      return item;
    };
    switch (body.action) {
      case 'settings': {
        if (!isObject(body.settings)) throw problem('Choose memory settings.');
        const keys = ['mode','use','learn','allowedProviders','history','allowPhone'];
        if (Object.keys(body.settings).some(key => !keys.includes(key))) throw problem('Unknown memory setting.');
        const value = { ...next.settings, ...body.settings };
        if (body.settings.mode !== undefined && body.settings.mode !== next.settings.mode) {
          if (body.settings.use === undefined) value.use = value.mode !== 'off';
          if (body.settings.learn === undefined) value.learn = ['assisted','automatic'].includes(value.mode);
        }
        next.settings = settingsValue(value);
        if (next.learningSuppressed) next.settings.learn = false;
        break;
      }
      case 'create': {
        const record = recordValue(body.record);
        if (duplicate(next, record)) throw problem('This memory is already saved or awaiting review.', 409);
        if (next.records.length >= MAX_RECORDS) throw problem('Memory is full. Remove unused memories before adding more.', 409);
        // An explicit new user submission is permitted after forgetting;
        // background capture remains blocked by the prior fingerprint.
        next.records.push(record);
        break;
      }
      case 'edit': {
        const item = byId(next.records, body.id);
        if (!isObject(body.patch) || Object.keys(body.patch).some(key => !['text','category','project','sharing','pinned','active'].includes(key))) throw problem('Invalid memory edit.');
        const changed = recordValue({ ...item, ...body.patch }, item, item.source);
        if (duplicate(next, changed, item.id)) throw problem('This memory is already saved or awaiting review.', 409);
        if (fingerprint(item) !== fingerprint(changed)) forgetRecord(next, item);
        next.records = next.records.map(record => record.id === item.id ? changed : record);
        break;
      }
      case 'approve': {
        const item = byId(next.suggestions, body.id), patch = body.patch ?? {};
        if (!isObject(patch) || Object.keys(patch).some(key => !['text','category','project','sharing','pinned','active'].includes(key))) throw problem('Invalid memory review.');
        const approved = recordValue({ ...item, ...patch }, item, item.source);
        if (duplicate(next, approved, item.id)) throw problem('This memory is already saved.', 409);
        const matching = conflicts(next.records, approved);
        if (body.replaceId !== undefined) {
          const replacement = matching.find(record => record.id === body.replaceId);
          if (!replacement) throw problem('Choose a current related memory to replace.', 409);
          forgetRecord(next, replacement);
          next.records = next.records.filter(record => record.id !== replacement.id);
        } else if (matching.length && body.keepBoth !== true) throw problem('This preference may conflict with an existing memory. Replace the related memory or explicitly keep both.', 409);
        if (next.records.length >= MAX_RECORDS) throw problem('Memory is full. Remove unused memories before approving more.', 409);
        if (fingerprint(item) !== fingerprint(approved)) forgetRecord(next, item);
        next.records.push(approved);
        next.suggestions = next.suggestions.filter(record => record.id !== item.id);
        break;
      }
      case 'delete':
      case 'dismiss': {
        const list = body.action === 'dismiss' ? next.suggestions : next.records;
        forgetRecord(next, byId(list, body.id));
        if (body.action === 'dismiss') next.suggestions = list.filter(item => item.id !== body.id);
        else next.records = list.filter(item => item.id !== body.id);
        break;
      }
      case 'clear': {
        if (body.confirm !== true) throw problem('Confirm clearing all saved memories and suggestions.');
        for (const item of [...next.records, ...next.suggestions]) forgetRecord(next, item);
        next.records = []; next.suggestions = []; next.settings = { ...DEFAULTS, allowedProviders: [] };
        break;
      }
      case 'session': {
        const id = sourceId(body.sessionId, 'session');
        if (bool(body.noMemory, 'no-memory setting')) {
          // At capacity, reject rather than pretend the no-memory mode is
          // active. The caller must show this error before sending anything.
          if ((!next.noMemorySessions.includes(id) && next.noMemorySessions.length >= MAX_MARKERS) || (!next.learningExcludedSessions.includes(id) && next.learningExcludedSessions.length >= MAX_MARKERS)) throw problem('The no-memory session list is full.', 409);
          addBounded(next, next.noMemorySessions, id);
          addBounded(next, next.learningExcludedSessions, id);
          // Protect already suggested facts from this newly excluded chat.
          for (const item of next.suggestions.filter(record => record.source.sessionId === id)) forgetRecord(next, item);
          next.suggestions = next.suggestions.filter(record => record.source.sessionId !== id);
        } else next.noMemorySessions = next.noMemorySessions.filter(item => item !== id);
        break;
      }
      case 'excludeSource': {
        const id = sourceId(body.sessionId, 'session'), message = body.messageId === undefined ? null : sourceId(body.messageId, 'message');
        const matches = record => record.source.sessionId === id && (message === null || record.source.messageId === message);
        if (message === null) addBounded(next, next.learningExcludedSessions, id);
        else addBounded(next, next.excludedSources, sourceMarker(id, message));
        for (const item of [...next.records, ...next.suggestions].filter(matches)) forgetRecord(next, item);
        next.records = next.records.filter(item => !matches(item));
        next.suggestions = next.suggestions.filter(item => !matches(item));
        break;
      }
      case 'import': {
        const doc = body.document;
        if (body.confirm !== true || !isObject(doc) || doc.version !== VERSION || !Array.isArray(doc.records) || doc.records.length > MAX_RECORDS) throw problem('Choose a valid memory export and confirm importing it.');
        // An import requires review in the host UI. Imported facts never make
        // external sharing eligible automatically, and source IDs are not trusted.
        const incoming = doc.records.map(record => {
          if (!isObject(record) || !Object.hasOwn(record, 'project') || !CATEGORIES.has(record.category)) throw problem('An imported memory must specify its category and global or project scope.');
          return recordValue({ ...record, sharing: 'local' }, null, { kind: 'import' });
        });
        for (const record of incoming) {
          if (duplicate(next, record)) continue;
          if (next.records.length >= MAX_RECORDS) throw problem('The imported memory would exceed the storage limit.', 409);
          next.records.push(record);
        }
        break;
      }
      default: throw problem('Unknown memory action.');
    }
    return commit(next);
  }
  function context({ sessionId, project, providerID, localModel = false, query } = {}) {
    const id = sourceId(sessionId, 'session'), scope = projectKey(project);
    const value = load();
    const empty = reason => ({ records: [], used: false, reason });
    if (value.settings.mode === 'off' || !value.settings.use) return empty('disabled');
    if (value.noMemorySessions.includes(id)) return empty('no-memory-session');
    const local = localModel === true;
    if (!local && (typeof providerID !== 'string' || !value.settings.allowedProviders.includes(providerID))) return empty('provider-not-allowed');
    const queryWords = words(typeof query === 'string' ? query.slice(0, 4000) : '');
    const ranked = value.records.filter(item => item.active && (item.project === null || item.project === scope) && (local || item.sharing === 'selected')).map(item => {
      const matched = overlap(queryWords, words(item.text));
      // A pinned preference is explicitly durable. Global communication
      // preferences stay useful across topics; other facts need relevance.
      const score = matched * 12 + (item.pinned ? 50 : 0) + (item.category === 'communication' ? 4 : 0) + (item.project !== null ? 3 : 0);
      return { item, matched, score };
    }).filter(entry => entry.matched || entry.item.pinned || entry.item.category === 'communication').sort((a,b) => b.score - a.score || b.item.updatedAt.localeCompare(a.item.updatedAt) || a.item.id.localeCompare(b.item.id));
    const records = []; let bytes = 0;
    for (const entry of ranked) {
      const size = Buffer.byteLength(entry.item.text, 'utf8') + 64;
      if (records.length >= MAX_CONTEXT_RECORDS) break;
      if (bytes + size > MAX_CONTEXT_BYTES) continue;
      bytes += size; records.push(structuredClone(entry.item));
    }
    return { records, used: records.length > 0, reason: records.length ? 'selected' : 'no-relevant-memories' };
  }
  function observe({ sessionId, project, authoredText, messageId, history = false } = {}) {
    try {
      const id = sourceId(sessionId, 'session'), message = sourceId(messageId, 'message'), scope = projectKey(project);
      const value = load();
      if (!['assisted','automatic'].includes(value.settings.mode) || !value.settings.learn || value.learningSuppressed) return { created: 0, reason: 'learning-disabled' };
      if (value.noMemorySessions.includes(id) || value.learningExcludedSessions.includes(id)) return { created: 0, reason: 'no-memory-session' };
      if (history === true && !value.settings.history) return { created: 0, reason: 'history-disabled' };
      const key = sourceMarker(id, message);
      if (value.excludedSources.includes(key) || value.observed.includes(key)) return { created: 0, reason: 'already-reviewed' };
      const candidate = candidateFrom(authoredText, scope);
      if (!candidate) return { created: 0, reason: 'no-stable-preference' };
      const source = { kind: history === true ? 'history' : 'suggestion', sessionId: id, messageId: message };
      const record = recordValue({ text: candidate.text, category: candidate.category, project: candidate.project, sharing: 'selected' }, null, source);
      if (value.forgotten.includes(fingerprint(record)) || duplicate(value, record)) return { created: 0, reason: 'duplicate-or-forgotten' };
      // Avoid auto-saving a possibly conflicting preference. Related facts
      // are presented for review rather than silently overriding them.
      const related = conflicts(value.records, record).length || value.records.some(item => item.project === record.project && item.category === record.category && overlap(words(record.text), words(item.text)) >= 2);
      const automatic = history !== true && value.settings.mode === 'automatic' && candidate.automatic && !related;
      const list = automatic ? value.records : value.suggestions, max = automatic ? MAX_RECORDS : MAX_SUGGESTIONS;
      if (list.length >= max) return { created: 0, reason: 'review-list-full' };
      if (!addBounded(value, value.observed, key)) { commit(value, false); return { created: 0, reason: 'learning-limit' }; }
      if (automatic) record.source.kind = 'automatic';
      list.push(record); commit(value, false);
      return { created: 1, reason: automatic ? 'saved' : 'suggested' };
    } catch {
      // Observation is optional: a failed learner must not break normal chat,
      // retry a model prompt, or reveal the attempted memory text in a log.
      return { created: 0, reason: 'memory-unavailable' };
    }
  }
  function disclosure(sessionId) {
    const id = sourceId(sessionId, 'session');
    const item = load().disclosures.find(entry => entry.sessionId === id);
    return item ? { providers: [...item.providers], localOnly: item.localOnly } : null;
  }
  function recordDisclosure({ sessionId, providerID, localOnly }) {
    const id = sourceId(sessionId, 'session'), provider = providerId(providerID), local = bool(localOnly, 'local-only disclosure');
    const value = load();
    let item = value.disclosures.find(entry => entry.sessionId === id);
    if (!item) {
      if (value.disclosures.length >= MAX_MARKERS) throw problem('Memory disclosure history is full. A new disclosure cannot be safely recorded.', 409);
      item = { sessionId: id, providers: [provider], localOnly: local };
      value.disclosures.push(item);
    } else {
      if (item.providers.includes(provider) && (!local || item.localOnly)) return { providers: [...item.providers], localOnly: item.localOnly };
      if (!item.providers.includes(provider)) {
        if (item.providers.length >= 64) throw problem('Memory provider history is full. Start a new conversation.', 409);
        item.providers.push(provider);
      }
      item.localOnly = item.localOnly || local;
    }
    commit(value, false);
    return { providers: [...item.providers], localOnly: item.localOnly };
  }
  return { state, mutate, context, observe, recordDisclosure, disclosure };
}

module.exports = { createMemoryStore };
