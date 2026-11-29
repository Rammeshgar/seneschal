(function (root) {
  "use strict";

  // The descriptions below classify a reported permission, not a command's
  // behavior. They never execute, transform, or implicitly approve a request.
  const language = () => root.document?.documentElement?.lang === "fa" ? "fa" : "en";
  const bilingual = (en, fa) => ({ en, fa });
  const TYPES = Object.freeze({
    read: ["read", bilingual("Read files", "خواندن فایل‌ها"), bilingual("Read only", "فقط خواندن"), bilingual("The agent requests access to file contents. This request does not grant permission to edit them.", "عامل درخواست دسترسی به محتوای فایل دارد. این درخواست مجوز تغییر فایل را نمی‌دهد.")],
    glob: ["read", bilingual("Find files", "یافتن فایل‌ها"), bilingual("Search", "جست‌وجو"), bilingual("The agent requests a file-name search. Results may reveal file names and paths.", "عامل درخواست جست‌وجوی نام فایل‌ها را دارد. نتیجه ممکن است نام و مسیر فایل‌ها را نشان دهد.")],
    grep: ["read", bilingual("Search file contents", "جست‌وجوی محتوای فایل‌ها"), bilingual("Search", "جست‌وجو"), bilingual("The agent requests a search within files. Results may reveal matching text.", "عامل درخواست جست‌وجو در فایل‌ها را دارد. نتیجه ممکن است متن مطابق با جست‌وجو را نشان دهد.")],
    list: ["read", bilingual("List files", "دیدن فهرست فایل‌ها"), bilingual("Read only", "فقط خواندن"), bilingual("The agent requests access to a directory listing.", "عامل درخواست دیدن فهرست یک پوشه را دارد.")],
    edit: ["change", bilingual("Modify files", "تغییر فایل‌ها"), bilingual("File changes", "تغییر فایل"), bilingual("This allows the requested file changes. Review the target and reported changes before allowing.", "این کار تغییرات درخواستی فایل را مجاز می‌کند. پیش از تأیید، مقصد و تغییرات گزارش‌شده را بررسی کنید.")],
    write: ["change", bilingual("Write files", "نوشتن فایل‌ها"), bilingual("File changes", "تغییر فایل"), bilingual("This allows writing to the indicated files. Existing contents may change.", "این کار نوشتن در فایل‌های مشخص‌شده را مجاز می‌کند. ممکن است محتوای فعلی تغییر کند.")],
    apply_patch: ["change", bilingual("Apply file changes", "اعمال تغییرات فایل"), bilingual("File changes", "تغییر فایل"), bilingual("This allows a file patch. It may modify, create, or remove files.", "این کار اعمال یک وصله را مجاز می‌کند. ممکن است فایل‌ها تغییر کنند، ایجاد یا حذف شوند.")],
    delete: ["delete", bilingual("Delete data", "حذف داده‌ها"), bilingual("Removal", "حذف"), bilingual("The agent requests permission to remove the indicated data. Recovery is not guaranteed.", "عامل درخواست مجوز حذف داده‌های مشخص‌شده را دارد. امکان بازیابی تضمین نمی‌شود.")],
    bash: ["command", bilingual("Run a command", "اجرای فرمان"), bilingual("Command", "فرمان"), bilingual("A command can read or change data and contact external services. Its full effects are not established by this request.", "یک فرمان می‌تواند داده‌ها را بخواند، تغییر دهد یا با سرویس‌های بیرونی ارتباط برقرار کند. تمام آثار آن در این درخواست مشخص نیست.")],
    webfetch: ["network", bilingual("Access a web address", "دسترسی به نشانی وب"), bilingual("Network", "شبکه"), bilingual("The agent requests network access. The destination may receive request information.", "عامل درخواست دسترسی شبکه را دارد. مقصد ممکن است اطلاعات درخواست را دریافت کند.")],
    websearch: ["network", bilingual("Search the web", "جست‌وجو در وب"), bilingual("Network", "شبکه"), bilingual("The agent requests a web search. The search service may receive the search terms.", "عامل درخواست جست‌وجوی وب را دارد. سرویس جست‌وجو ممکن است عبارت جست‌وجو را دریافت کند.")],
    download: ["network", bilingual("Download data", "دریافت داده‌ها"), bilingual("Network", "شبکه"), bilingual("The agent requests permission to retrieve data from an external source.", "عامل درخواست مجوز دریافت داده از یک منبع بیرونی را دارد.")],
    upload: ["external", bilingual("Upload data", "ارسال داده‌ها"), bilingual("External action", "عمل بیرونی"), bilingual("The agent requests permission to send data to an external service. Review the destination and data first.", "عامل درخواست مجوز ارسال داده به سرویس بیرونی را دارد. ابتدا مقصد و داده‌ها را بررسی کنید.")],
    external_directory: ["external", bilingual("Access another directory", "دسترسی به پوشه‌ای دیگر"), bilingual("Outside workspace", "خارج از فضای کار"), bilingual("This request concerns files or folders outside the working area. Other effects are not established here.", "این درخواست به فایل‌ها یا پوشه‌هایی خارج از محیط کار مربوط است. سایر آثار آن در اینجا مشخص نیست.")],
    browser: ["external", bilingual("Use the browser", "استفاده از مرورگر"), bilingual("Browser action", "عمل مرورگر"), bilingual("The agent requests a browser action. Depending on the action, website information or form data may be read or sent.", "عامل درخواست انجام عملی در مرورگر را دارد. بسته به عمل، اطلاعات سایت یا داده‌های فرم ممکن است خوانده یا ارسال شوند.")],
    blender: ["change", bilingual("Use Blender", "استفاده از بلندر"), bilingual("Application action", "عمل برنامه"), bilingual("The agent requests a Blender action. It may affect the current scene or application; review the reported details.", "عامل درخواست انجام عملی در بلندر را دارد. ممکن است صحنه یا برنامه تغییر کند؛ جزئیات گزارش‌شده را بررسی کنید.")],
    task: ["external", bilingual("Delegate a task", "واگذاری کار"), bilingual("Agent action", "عمل عامل"), bilingual("The agent requests another agent's involvement. This permission does not establish every action that agent may request.", "عامل درخواست مشارکت عامل دیگری را دارد. این مجوز به‌تنهایی تمام اقداماتی را که عامل دیگر ممکن است درخواست کند مشخص نمی‌کند.")],
    skill: ["external", bilingual("Use a skill", "استفاده از مهارت"), bilingual("Agent action", "عمل عامل"), bilingual("The agent requests use of a named skill. Review its identity and any later permission requests.", "عامل درخواست استفاده از مهارتی با نام مشخص را دارد. هویت مهارت و درخواست‌های مجوز بعدی را بررسی کنید.")],
  });
  const ALIASES = Object.freeze({ shell: "bash", multiedit: "edit", patch: "apply_patch", remove: "delete", subagent: "task", fetch: "webfetch", search: "websearch" });
  const UNKNOWN = ["unknown", bilingual("Other tool action", "عمل ابزار دیگر"), bilingual("Effects unknown", "آثار نامشخص"), bilingual("The engine has not provided enough information to establish this action's effects. Review technical details before deciding.", "موتور اطلاعات کافی برای تعیین آثار این عمل ارائه نکرده است. پیش از تصمیم‌گیری جزئیات فنی را بررسی کنید.")];
  const strings = Object.freeze({
    required: bilingual("Permission required", "مجوز لازم است"),
    waiting: bilingual("waiting", "در انتظار"),
    session: bilingual("Conversation", "گفت‌وگو"),
    project: bilingual("Project", "پروژه"),
    directory: bilingual("Working directory", "پوشهٔ کاری"),
    other: bilingual("This request is from another conversation.", "این درخواست مربوط به گفت‌وگویی دیگر است."),
    noProject: bilingual("Project not reported", "پروژه اعلام نشده است"),
    target: bilingual("Requested target", "مقصد درخواست"),
    more: bilingual("more in technical details", "مورد دیگر در جزئیات فنی"),
    requested: bilingual("Reported request", "درخواست گزارش‌شده"),
    noTarget: bilingual("Target not reported", "مقصد اعلام نشده است"),
    why: bilingual("Stated purpose · unverified", "هدف اعلام‌شده · تأیید نشده"),
    noPurpose: bilingual("No purpose provided by the agent.", "عامل هدفی ارائه نکرده است."),
    impact: bilingual("What allowing may do", "اثر احتمالی تأیید"),
    reject: bilingual("Reject", "رد کردن"),
    allow: bilingual("Allow once", "فقط این بار"),
    check: bilingual("Check status", "بررسی وضعیت"),
    detail: bilingual("Technical details", "جزئیات فنی"),
    permission: bilingual("Reported permission", "مجوز گزارش‌شده"),
    patterns: bilingual("Requested patterns", "الگوهای درخواستی"),
    noPattern: bilingual("No patterns reported", "الگویی اعلام نشده است"),
    proposed: bilingual("Proposed remembered patterns", "الگوهای پیشنهادی برای یادسپاری"),
    remember: bilingual("Remember approval for similar actions", "یادسپاری مجوز برای اقدامات مشابه"),
    unsupported: bilingual("Remembering is unavailable: the engine version or exact scope could not be verified. Allow once is still available.", "یادسپاری در دسترس نیست: نسخهٔ موتور یا دامنهٔ دقیق تأیید نشده است. تأیید یک‌باره همچنان در دسترس است."),
    scope: bilingual("The engine will save these matching patterns in the current working-directory instance, until OpenCode restarts. They may apply to other conversations using that directory.", "موتور این الگوهای مطابق را تا زمان راه‌اندازی دوبارهٔ OpenCode در نمونهٔ پوشهٔ کاری فعلی نگه می‌دارد. ممکن است در گفت‌وگوهای دیگر همان پوشه نیز اعمال شوند."),
    broad: bilingual("Broad scope: some patterns contain wildcards. More matching actions may run without asking again.", "دامنهٔ گسترده: بعضی الگوها نویسهٔ عام دارند. ممکن است اقدامات مطابق دیگری بدون پرسش مجدد اجرا شوند."),
    confirm: bilingual("Confirm remembered approval", "تأیید مجوز یادسپاری‌شده"),
    confirmHelp: bilingual("This is a broader decision than Allow once. Continue only if you trust the exact scope shown.", "این تصمیم گسترده‌تر از تأیید یک‌باره است. تنها در صورت اعتماد به دامنهٔ دقیق نمایش‌داده‌شده ادامه دهید."),
    pending: bilingual("Sending your decision…", "در حال ارسال تصمیم شما…"),
    checking: bilingual("Checking approval status… No decision is being sent.", "در حال بررسی وضعیت مجوز… هیچ تصمیمی ارسال نمی‌شود."),
    uncertain: bilingual("Could not confirm your reply. Nothing was resent. Check status before trying again.", "تأیید پاسخ ممکن نبود. چیزی دوباره ارسال نشد. پیش از تلاش مجدد وضعیت را بررسی کنید."),
    idle: bilingual("Choose a decision. No action is approved automatically.", "تصمیم بگیرید. هیچ عملی خودکار تأیید نمی‌شود."),
    verify: bilingual("Checking the engine and exact approval scope…", "در حال بررسی موتور و دامنهٔ دقیق مجوز…"),
    changed: bilingual("Scope or engine could not be verified. Nothing was approved. Review the request again.", "دامنه یا موتور تأیید نشد. هیچ مجوزی داده نشد. درخواست را دوباره بررسی کنید."),
    cropped: bilingual("Some reported values were shortened or hidden for display. The request itself is unchanged.", "بعضی مقادیر گزارش‌شده برای نمایش کوتاه یا پنهان شده‌اند. خود درخواست تغییری نکرده است."),
    detailsEmpty: bilingual("No additional details were provided by the engine.", "موتور جزئیات دیگری ارائه نکرده است."),
    changedFile: bilingual("Reported file changes", "تغییرات گزارش‌شدهٔ فایل"),
    reason: bilingual("Reported purpose", "هدف گزارش‌شده"),
    command: bilingual("Reported command", "فرمان گزارش‌شده"),
    location: bilingual("Reported location", "مکان گزارش‌شده"),
    search: bilingual("Reported search", "جست‌وجوی گزارش‌شده"),
    web: bilingual("Reported web address", "نشانی وب گزارش‌شده"),
  });
  const get = (key, lang = language()) => strings[key][lang];
  const value = (item, lang = language()) => item[lang];
  const escape = (input) => String(input ?? "").replace(/[&<>"']/g, char => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[char]));
  const list = (input) => Array.isArray(input) ? input.filter(item => typeof item === "string") : typeof input === "string" ? [input] : [];
  const nonblank = (input) => typeof input === "string" && input.trim().length > 0;
  const first = (...inputs) => inputs.find(nonblank) || "";
  // Redact only common explicit credential shapes. This is display protection,
  // not a claim that all secret formats can be recognized. Never alter replies.
  function sanitizeDisplay(input, max = 1200) {
    const raw = String(input ?? "");
    const visible = raw.replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F\u202A-\u202E\u2066-\u2069]/g,
      char => "[U+" + char.charCodeAt(0).toString(16).toUpperCase().padStart(4, "0") + "]")
      .replace(/(Bearer\s+)[^\s"',;]+/gi, "$1[hidden]")
      .replace(/((?:api[_-]?key|access[_-]?token|password|secret)\s*[:=]\s*)(?:"[^"]*"|'[^']*'|[^\s&,;]+)/gi, "$1[hidden]")
      .replace(/(https?:\/\/)[^\s/@]+:[^\s/@]+@/gi, "$1[hidden]@");
    return { text: visible.length > max ? visible.slice(0, max) + "…" : visible, complete: visible === raw && visible.length <= max };
  }
  function displayList(input, { limit = 48, max = 1200 } = {}) {
    const raw = list(input);
    const entries = raw.slice(0, limit).map(item => sanitizeDisplay(item, max));
    return { entries, complete: raw.length <= limit && entries.every(item => item.complete), count: raw.length };
  }
  function classify(permission) {
    const type = first(permission.permission, permission.type, permission.action).toLowerCase();
    const canonical = Object.hasOwn(ALIASES, type) ? ALIASES[type] : type;
    if (Object.hasOwn(TYPES, canonical)) return TYPES[canonical];
    if (/^(?:playwright_|browser_)[a-z0-9_]+$/i.test(type)) return TYPES.browser;
    if (/^blender_[a-z0-9_]+$/i.test(type)) return TYPES.blender;
    return UNKNOWN;
  }
  function rawScope(permission, directory, health) {
    const patterns = permission.always;
    // These exact V1 releases use directory-keyed, in-memory approval rules.
    // Sources: anomalyco/opencode tags v1.18.21 and v1.19.0,
    // packages/opencode/src/permission/index.ts and
    // packages/opencode/src/effect/instance-state.ts. Do not infer newer scope.
    const verifiedVersion = health?.healthy === true && ["1.18.21", "1.19.0"].includes(health.version);
    const complete = Array.isArray(patterns) && patterns.length > 0 && patterns.length <= 32 &&
      patterns.every(item => nonblank(item) && sanitizeDisplay(item, 1024).complete);
    const requestValid = Array.isArray(permission.patterns) && permission.patterns.length &&
      permission.patterns.every(nonblank) && nonblank(permission.id) && nonblank(permission.sessionID);
    if (!verifiedVersion || !nonblank(permission.permission) || !nonblank(directory) || !complete || !requestValid ||
        !sanitizeDisplay(permission.permission, 256).complete || !sanitizeDisplay(directory, 1024).complete) return null;
    return { directory, patterns: patterns.slice(), permission: permission.permission, version: health.version,
      broad: patterns.some(pattern => /[*?]/.test(pattern)) };
  }
  function describe(permission = {}, { session, project, engineHealth, currentSessionID } = {}) {
    if (session?.id !== permission.sessionID) { session = undefined; project = undefined; }
    const metadata = permission.metadata && typeof permission.metadata === "object" && !Array.isArray(permission.metadata) ? permission.metadata : {};
    const type = first(permission.permission, permission.type, permission.action);
    const [kind, title, badge, effect] = classify(permission);
    const directory = session && session.id === permission.sessionID ? first(session.directory) : "";
    const purpose = first(metadata.description, metadata.purpose, permission.title, permission.message);
    const rawPatterns = permission.patterns ?? permission.pattern ?? permission.resources;
    const location = first(metadata.filePath, metadata.filepath, metadata.path, metadata.parentDir, metadata.workdir, metadata.cwd, metadata.directory);
    const command = first(metadata.command);
    const web = first(metadata.url);
    const query = first(metadata.query, metadata.search);
    // The actual permission patterns take precedence over a descriptive target.
    // All supplied patterns remain available in technical details.
    const candidates = list(rawPatterns);
    const target = candidates.length ? candidates : [first(kind === "command" && command, location, web, query)].filter(nonblank);
    const values = {
      permission: sanitizeDisplay(type, 256), targets: displayList(target, { limit: 3, max: 160 }),
      patterns: displayList(rawPatterns), proposed: displayList(permission.always),
      purpose: sanitizeDisplay(purpose, 220), fullPurpose: sanitizeDisplay(purpose, 1200),
      location: sanitizeDisplay(location, 1200), command: sanitizeDisplay(command, 1200), web: sanitizeDisplay(web, 1200),
      search: sanitizeDisplay(query, 1200), changedFile: sanitizeDisplay(first(metadata.diff), 3000),
      session: sanitizeDisplay(first(session?.title, permission.sessionID), 140),
      project: sanitizeDisplay(first(project, session?.projectDirectory, directory), 140),
      directory: sanitizeDisplay(directory, 1024)
    };
    const scope = rawScope(permission, directory, engineHealth);
    const fingerprint = JSON.stringify([permission.id, permission.sessionID, type, list(rawPatterns), permission.always ?? null,
      purpose, location, command, web, query, first(metadata.diff), directory, engineHealth?.healthy, engineHealth?.version]);
    return { kind, title, badge, effect, values, scope, fingerprint, other: Boolean(currentSessionID && nonblank(permission.sessionID) && permission.sessionID !== currentSessionID) };
  }
  function keyMarkup(key, val, lang) {
    if (!val?.text) return "";
    return '<div class="approval-review-field"><dt>' + escape(get(key, lang)) + '</dt><dd><pre dir="auto" tabindex="0"' +
      (key === "patterns" ? ' class="permission-pattern"' : "") + ' aria-label="' + escape(get(key, lang)) + '">' + escape(val.text) + '</pre></dd></div>';
  }
  function listMarkup(items) {
    return items.entries.map(item => item.text).join("\n");
  }
  function render(model, { lang = "en", count = 1, action = {}, statusMessage = "", remembering = false, detailOpen = false, rememberOpen = false } = {}) {
    const v = model.values;
    const locked = action.status === "pending" || action.status === "uncertain" || remembering;
    const busy = action.status === "pending" || Boolean(action.checking) || remembering;
    const status = remembering ? get("verify", lang) : action.status === "pending" ? get("pending", lang) :
      action.checking ? get("checking", lang) : (statusMessage ? get(statusMessage, lang) : "") ||
      (action.status === "uncertain" ? action.message ? String(action.message) : get("uncertain", lang) : get("idle", lang));
    const statusLabel = action.status === "uncertain" && action.message && lang === "fa" ? get("uncertain", lang) + " " + String(action.message) : status;
    const disabled = locked ? " disabled" : "";
    const technical = [
      keyMarkup("permission", v.permission, lang),
      keyMarkup("patterns", { text: listMarkup(v.patterns) || get("noPattern", lang) }, lang),
      keyMarkup("proposed", { text: listMarkup(v.proposed) }, lang),
      keyMarkup("location", v.location, lang), keyMarkup("command", v.command, lang), keyMarkup("web", v.web, lang),
      keyMarkup("search", v.search, lang), keyMarkup("reason", v.fullPurpose, lang), keyMarkup("changedFile", v.changedFile, lang)
    ].join("");
    const target = v.targets.entries.length ? v.targets.entries.map(entry => '<bdi class="approval-target-value">' + escape(entry.text) + '</bdi>').join("") +
      (v.targets.count > v.targets.entries.length ? '<span class="approval-review-more">+' + escape(v.targets.count - v.targets.entries.length) + " " + escape(get("more", lang)) + '</span>' : "") : '<span>' + escape(get("noTarget", lang)) + '</span>';
    const cropped = Object.values(v).some(item => !item.complete);
    const extra = model.scope ?
      '<details class="approval-review-details approval-remember" data-approval-details="remember"' + (rememberOpen ? " open" : "") + '><summary data-approval-focus="remember">' + escape(get("remember", lang)) + '</summary><div class="approval-review-detail-body"><p>' + escape(get("scope", lang)) + '</p><dl class="approval-technical-list">' +
      keyMarkup("directory", { text: model.scope.directory }, lang) + keyMarkup("permission", { text: model.scope.permission }, lang) +
      keyMarkup("proposed", { text: model.scope.patterns.join("\n") }, lang) + '</dl>' +
      (model.scope.broad ? '<p class="approval-broad-scope">' + escape(get("broad", lang)) + '</p>' : "") +
      '<p id="permissionRememberHelp">' + escape(get("confirmHelp", lang)) + '</p><button type="button" class="approval-confirm" data-reply="always" aria-describedby="permissionRememberHelp permissionReplyStatus"' + disabled + '>' + escape(get("confirm", lang)) + '</button></div></details>' :
      '<details class="approval-review-details approval-remember" data-approval-details="remember"' + (rememberOpen ? " open" : "") + '><summary data-approval-focus="remember">' + escape(get("remember", lang)) + '</summary><p class="approval-review-detail-body">' + escape(get("unsupported", lang)) + '</p></details>';
    return '<div class="permission-content approval-review" data-no-i18n data-kind="' + escape(model.kind) + '">' +
      '<div class="permission-copy"><div class="approval-review-kicker"><span class="permission-kicker"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="m12 3 8 3v6c0 5-8 9-8 9s-8-4-8-9V6l8-3Z"/><path d="M12 8v5m0 3h.01"/></svg>' +
      escape(get("required", lang)) + (count > 1 ? " · " + escape(count) + " " + escape(get("waiting", lang)) : "") + '</span><span class="approval-impact-badge">' + escape(value(model.badge, lang)) + '</span></div>' +
      '<h3 id="permissionReviewTitle" tabindex="-1">' + escape(value(model.title, lang)) + '</h3>' +
      '<div class="approval-review-context"><span>' + escape(get("session", lang)) + ': <bdi>' + escape(v.session.text || "—") + '</bdi></span><span>' + escape(get("project", lang)) + ': <bdi>' + escape(v.project.text || get("noProject", lang)) + '</bdi></span></div>' +
      (model.other ? '<p class="approval-other-session">' + escape(get("other", lang)) + '</p>' : "") +
      '<p class="approval-review-effect"><strong>' + escape(get("impact", lang)) + ':</strong> ' + escape(value(model.effect, lang)) + '</p>' +
      '<div class="approval-review-target"><span class="approval-target-label">' + escape(get("target", lang)) + '</span><div>' + target + '</div></div>' +
      '<p class="approval-review-purpose"><strong>' + escape(get("why", lang)) + ':</strong> ' + (v.purpose.text ? '<bdi>' + escape(v.purpose.text) + '</bdi>' : escape(get("noPurpose", lang))) + '</p></div>' +
      '<div class="approval-primary"><div class="permission-actions" aria-busy="' + String(busy) + '"><button type="button" class="reject" data-reply="reject" aria-describedby="permissionReviewTitle permissionReplyStatus"' + disabled + '>' + escape(get("reject", lang)) + '</button><button type="button" class="allow" data-reply="once" aria-describedby="permissionReviewTitle permissionReplyStatus"' + disabled + '>' + escape(get("allow", lang)) + '</button>' +
      (action.status === "uncertain" ? '<button type="button" data-check-permission aria-describedby="permissionReplyStatus"' + (busy ? " disabled" : "") + '>' + escape(get("check", lang)) + '</button>' : "") +
      '</div><p id="permissionReplyStatus" role="status" aria-live="polite" aria-atomic="true" tabindex="-1">' + escape(statusLabel) + '</p></div>' +
      '<div class="approval-review-more-info"><details class="approval-review-details" data-approval-details="technical"' + (detailOpen ? " open" : "") + '><summary data-approval-focus="technical">' + escape(get("detail", lang)) + '</summary><div class="approval-review-detail-body"><dl class="approval-technical-list">' + technical + '</dl>' +
      (cropped ? '<p>' + escape(get("cropped", lang)) + '</p>' : "") + '</div></details>' + extra + '</div></div>';
  }

  const mounted = new WeakMap();
  let languageListener = false;
  let redraw = null;
  function mount(dock, permission, options) {
    const old = mounted.get(dock);
    const active = dock.contains(root.document.activeElement) ? root.document.activeElement : null;
    const model = describe(permission, options);
    const same = old?.model.fingerprint === model.fingerprint;
    const view = same ? old : { model, remembering: false, statusMessage: "" };
    const detailOpen = same && Boolean(dock.querySelector('[data-approval-details="technical"]')?.open);
    const rememberOpen = same && Boolean(dock.querySelector('[data-approval-details="remember"]')?.open);
    const focus = active?.getAttribute("data-reply") ? '[data-reply="' + active.getAttribute("data-reply") + '"]' :
      active?.getAttribute("data-approval-focus") ? '[data-approval-focus="' + active.getAttribute("data-approval-focus") + '"]' :
      active?.hasAttribute("data-check-permission") ? "[data-check-permission]" : "";
    const scrollParent = dock.parentElement;
    const scrollTop = scrollParent?.scrollTop;
    view.model = model;
    mounted.set(dock, view);
    if (options.action?.status) view.statusMessage = "";
    dock.innerHTML = render(model, { lang: language(), count: options.count, action: options.action,
      remembering: view.remembering, statusMessage: view.statusMessage, detailOpen, rememberOpen });
    dock.setAttribute("aria-labelledby", "permissionReviewTitle");
    dock.querySelectorAll("[data-reply]").forEach(button => button.addEventListener("click", async () => {
      if (mounted.get(dock) !== view || view.remembering || button.disabled) return;
      const reply = button.dataset.reply;
      if (reply !== "always") { options.reply(permission, reply); return; }
      // Opening the secondary details is not a decision. The explicitly named
      // confirmation button first refreshes engine/scope through a read-only API.
      if (!model.scope || !dock.querySelector('[data-approval-details="remember"]')?.open) return;
      view.remembering = true;
      view.statusMessage = "";
      options.redraw();
      let verified = false;
      try { verified = await options.verifyRememberedScope(permission, model.fingerprint); } catch {}
      if (mounted.get(dock) !== view) return;
      view.remembering = false;
      if (verified) { options.reply(permission, "always"); return; }
      view.statusMessage = "changed";
      options.redraw();
    }));
    dock.querySelector("[data-check-permission]")?.addEventListener("click", () => options.check(permission));
    if (same && scrollParent && Number.isFinite(scrollTop)) scrollParent.scrollTop = scrollTop;
    if (active) {
      const previous = same && focus ? dock.querySelector(focus + ":not(:disabled)") : null;
      const replacement = previous || (same ? dock.querySelector("[data-check-permission]:not(:disabled),[data-reply=once]:not(:disabled)") : null) ||
        dock.querySelector(same ? "#permissionReplyStatus" : "#permissionReviewTitle");
      replacement?.focus({ preventScroll: true });
    }
    redraw = options.redraw;
    if (!languageListener) {
      languageListener = true;
      root.addEventListener("seneschal:languagechange", () => redraw?.());
    }
  }
  function clear(dock) { mounted.delete(dock); dock.removeAttribute("aria-labelledby"); }
  const api = { sanitizeDisplay, describe, render, mount, clear };
  if (typeof module === "object" && module.exports) module.exports = api;
  else root.SeneschalApprovalReview = api;
})(typeof globalThis === "object" ? globalThis : this);
