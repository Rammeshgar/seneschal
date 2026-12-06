"use strict";

const http = require("http");
const https = require("https");
const net = require("net");
const fs = require("fs");
const os = require("os");
const path = require("path");
const crypto = require("crypto");
const { spawn } = require("child_process");
const { quoteShell, openCodeCommand } = require("./scripts/opencode-location.cjs");
const { launchRuntime: moliLaunchRuntime, launchConfig: moliLaunchConfig } = require("./scripts/moli-mcp.cjs");

const host = "127.0.0.1";
const publicPort = Number(process.env.SENESCHAL_PORT) || 4196;
const upstreamPort = 4097;
const classicPort = Number(process.env.SENESCHAL_CLASSIC_PORT) || 4198;
const blenderPort = 9876;
const testedOpenCodeVersion = "1.18.21";
const installDirectory = __dirname;
const appDirectory = path.join(installDirectory, "app");
const dataDirectory = path.join(installDirectory, "data");
fs.mkdirSync(dataDirectory, { recursive: true });
const settingsFile = path.join(dataDirectory, "settings.json");
const localSettings = require("./scripts/local-settings.cjs").readLocalSettings(settingsFile);
const wslDistribution = process.env.SENESCHAL_WSL_DISTRO || process.env.DIGITAL_SERVANT_WSL_DISTRO || localSettings.wslDistribution || "Ubuntu";
const inferredLinuxUser = String(process.env.USERNAME || "user").toLowerCase();
const wslLinuxHome = process.env.SENESCHAL_WSL_HOME || process.env.DIGITAL_SERVANT_WSL_HOME || localSettings.wslLinuxHome || `/home/${inferredLinuxUser}`;
const launchDirectory = process.env.SENESCHAL_PROJECTS || process.env.DIGITAL_SERVANT_PROJECTS || localSettings.launchDirectory || `${wslLinuxHome}/projects`;
const openCodeExecutable = localSettings.openCodeExecutable;
const openCode = openCodeCommand(openCodeExecutable);
const backups = require('./scripts/backup-manager.cjs').createBackupManager({ root: installDirectory, distribution: wslDistribution, linuxHome: wslLinuxHome });
const blenderRoot = "C:\\Program Files\\Blender Foundation";
const detectedBlender = fs.existsSync(blenderRoot)
  ? fs.readdirSync(blenderRoot).filter((name) => /^Blender \d/.test(name)).sort().reverse().map((name) => path.join(blenderRoot, name, "blender.exe")).find(fs.existsSync)
  : null;
const blenderExecutable = process.env.SENESCHAL_BLENDER || process.env.DIGITAL_SERVANT_BLENDER || localSettings.blenderExecutable || detectedBlender || "";
const wslHome = path.win32.join(`\\\\wsl.localhost\\${wslDistribution}`, ...wslLinuxHome.split("/").filter(Boolean));
const openCodeConfigDirectory = path.win32.join(wslHome, ".config", "opencode");
const openCodeConfigFile = path.win32.join(openCodeConfigDirectory, "opencode.json");
const personaFile = path.win32.join(openCodeConfigDirectory, "AGENTS.md");
const generalInstructionsFile = path.win32.join(openCodeConfigDirectory, "GENERAL.md");
const instructionDataDirectory = path.join(dataDirectory, "instructions");
const instructionBackupDirectory = path.join(dataDirectory, "instruction-backups");
const instructionJournalFile = path.join(instructionBackupDirectory, "journal.json");
const agentBoardFile = path.join(dataDirectory, "agent-board.json");
const agentBoardHistoryDirectory = path.join(dataDirectory, "agent-board-history");
const maximumInstructionBytes = 256 * 1024;
const prismPort = 1235;
const prismRuntimeDirectory = path.join(installDirectory, "local-runtime", "prism");
const prismServerExecutable = path.join(prismRuntimeDirectory, process.platform === "win32" ? "llama-server.exe" : "llama-server");
const ternaryBonsaiWeights = path.join(os.homedir(), ".lmstudio", "models", "prism-ml", "Ternary-Bonsai-27B-gguf", "Ternary-Bonsai-27B-PQ2_0.gguf");
const wslHostAddress = process.env.SENESCHAL_WSL_HOST || localSettings.wslHostAddress || detectWslHostAddress();
let bonsaiRuntime = null;

function detectWslHostAddress() {
  const interfaces = os.networkInterfaces();
  for (const [name, addresses] of Object.entries(interfaces)) {
    if (!/wsl/i.test(name)) continue;
    const ipv4 = (addresses || []).find((address) => (address.family === "IPv4" || address.family === 4) && !address.internal);
    if (ipv4?.address) return ipv4.address;
  }
  return host;
}

fs.mkdirSync(instructionDataDirectory, { recursive: true });
fs.mkdirSync(instructionBackupDirectory, { recursive: true });
fs.mkdirSync(agentBoardHistoryDirectory, { recursive: true });

for (const role of ["build", "plan"]) {
  const destination = path.join(instructionDataDirectory, `${role}.md`);
  const seed = path.join(installDirectory, "config", `agent-${role}.md`);
  if (!fs.existsSync(destination) && fs.existsSync(seed)) fs.copyFileSync(seed, destination);
}

function localSecret(filename, bytes = 32) {
  const secretPath = path.join(dataDirectory, filename);
  if (fs.existsSync(secretPath)) return fs.readFileSync(secretPath, "utf8").trim();
  const value = crypto.randomBytes(bytes).toString("base64url");
  fs.writeFileSync(secretPath, value, { encoding: "utf8", mode: 0o600 });
  return value;
}

const workspaceToken = localSecret("workspace-token.txt");
const prismApiKey = localSecret("prism-api-key.txt", 24);
const upstreamPassword = localSecret("server-password.txt", 24);
const upstreamUsername = "opencode";
const upstreamAuthorization = `Basic ${Buffer.from(`${upstreamUsername}:${upstreamPassword}`).toString("base64")}`;

function refreshVsCodeConnection() {
  const localAppData = process.env.LOCALAPPDATA || path.join(os.homedir(), "AppData", "Local");
  const connectionDirectory = path.join(localAppData, "Seneschal");
  const connectionFile = path.join(connectionDirectory, "vscode-connection.json");
  fs.mkdirSync(connectionDirectory, { recursive: true });
  fs.writeFileSync(connectionFile, `${JSON.stringify({ baseUrl: `http://${host}:${publicPort}`, token: workspaceToken }, null, 2)}\n`, { encoding: "utf8", mode: 0o600 });
  return connectionFile;
}

const extensions = require('./scripts/extensions-manager.cjs').createExtensions({ directory: path.join(dataDirectory, 'extensions') });
const staticFiles = new Map([
  ['/workspace/workspace-controls.js', ['workspace-controls.js', 'application/javascript; charset=utf-8']],
  ['/workspace/workspace-controls.css', ['workspace-controls.css', 'text/css; charset=utf-8']],
  ['/workspace/appearance.js', ['appearance.js', 'application/javascript; charset=utf-8']],
  ['/workspace/extensions-schema.js', ['extensions-schema.js', 'application/javascript; charset=utf-8']],
  ['/workspace/workspace-layout.js', ['workspace-layout.js', 'application/javascript; charset=utf-8']],
  ['/workspace/workspace-layout.css', ['workspace-layout.css', 'text/css; charset=utf-8']],
  ['/workspace/guide.js', ['guide.js', 'application/javascript; charset=utf-8']],
  ['/workspace/creator.js', ['creator.js', 'application/javascript; charset=utf-8']],
  ['/workspace/creator.css', ['creator.css', 'text/css; charset=utf-8']],
  ['/workspace/memory.js', ['memory.js', 'application/javascript; charset=utf-8']],
  ['/workspace/memory.css', ['memory.css', 'text/css; charset=utf-8']],
  ['/workspace/approval-review.js', ['approval-review.js', 'application/javascript; charset=utf-8']],
  ['/workspace/approval-review.css', ['approval-review.css', 'text/css; charset=utf-8']],
  ['/workspace/unattended-documents.js', ['unattended-documents.js', 'application/javascript; charset=utf-8']],
  ['/workspace/unattended-documents.css', ['unattended-documents.css', 'text/css; charset=utf-8']],
  ['/workspace/task-reference-scope.js', ['task-reference-scope.js', 'application/javascript; charset=utf-8']],
  ['/workspace/task-reference-scope.css', ['task-reference-scope.css', 'text/css; charset=utf-8']],
  ["/", ["index.html", "text/html; charset=utf-8"]],
  ["/index.html", ["index.html", "text/html; charset=utf-8"]],
  ["/workspace/styles.css", ["styles.css", "text/css; charset=utf-8"]],
  ["/workspace/app.js", ["app.js", "application/javascript; charset=utf-8"]],
  ["/workspace/nvidia-speech.js", ["nvidia-speech.js", "application/javascript; charset=utf-8"]],
  ["/workspace/ares.js", ["ares.js", "application/javascript; charset=utf-8"]],
  ["/workspace/ares-scene.js", ["ares-scene.js", "application/javascript; charset=utf-8"]],
  ["/workspace/ares.css", ["ares.css", "text/css; charset=utf-8"]],
  ["/workspace/assets/ares/ares.glb", ["assets/ares/ares.glb", "model/gltf-binary"]],
  ["/workspace/assets/ares/ares-atelier.glb", ["assets/ares/ares-atelier.glb", "model/gltf-binary"]],
  ["/workspace/assets/ares/three.module.js", ["assets/ares/three.module.js", "application/javascript; charset=utf-8"]],
  ["/workspace/assets/ares/GLTFLoader.js", ["assets/ares/GLTFLoader.js", "application/javascript; charset=utf-8"]],
  ["/workspace/assets/ares/BufferGeometryUtils.js", ["assets/ares/BufferGeometryUtils.js", "application/javascript; charset=utf-8"]],
  ["/workspace/markdown.js", ["markdown.js", "application/javascript; charset=utf-8"]],
  ["/workspace/maintenance.js", ["maintenance.js", "application/javascript; charset=utf-8"]],
  ["/workspace/activity.js", ["activity.js", "application/javascript; charset=utf-8"]],
  ["/workspace/activity.css", ["activity.css", "text/css; charset=utf-8"]],
  ["/workspace/phone-access.js", ["phone-access.js", "application/javascript; charset=utf-8"]],
  ["/workspace/phone-access.css", ["phone-access.css", "text/css; charset=utf-8"]],
  ["/workspace/questions.js", ["questions.js", "application/javascript; charset=utf-8"]],
  ["/workspace/questions.css", ["questions.css", "text/css; charset=utf-8"]],
  ["/workspace/wallpapers.js", ["wallpapers.js", "application/javascript; charset=utf-8"]],
  ["/workspace/wallpapers.css", ["wallpapers.css", "text/css; charset=utf-8"]],
  ["/workspace/wallpapers/legacy-worlds.js", ["wallpapers/legacy-worlds.js", "application/javascript; charset=utf-8"]],
  ["/workspace/wallpapers/citylight-world.js", ["wallpapers/citylight-world.js", "application/javascript; charset=utf-8"]],
  ["/workspace/wallpapers/afterlight-worlds.js", ["wallpapers/afterlight-worlds.js", "application/javascript; charset=utf-8"]],
  ["/workspace/wallpapers/afterlight-engine.js", ["wallpapers/afterlight-engine.js", "application/javascript; charset=utf-8"]],
  ["/workspace/favicon.svg", ["favicon.svg", "image/svg+xml"]],
  ["/workspace/favicon.ico", ["favicon.ico", "image/x-icon"]],
  ["/workspace/favicon.png", ["favicon.png", "image/png"]],
  ["/workspace/favicon-32.png", ["favicon-32.png", "image/png"]],
  ["/workspace/icon-192.png", ["icon-192.png", "image/png"]]
]);

const securityHeaders = {
  "cache-control": "no-store",
  "x-content-type-options": "nosniff",
  "x-frame-options": "DENY",
  "referrer-policy": "no-referrer",
  "permissions-policy": "camera=(), geolocation=(), microphone=(self)",
  "content-security-policy": "default-src 'self'; connect-src 'self'; img-src 'self' data: blob:; media-src 'self' blob:; style-src 'self'; script-src 'self'; font-src 'self'; object-src 'none'; frame-src http://localhost:3030 http://127.0.0.1:3030; frame-ancestors 'none'; base-uri 'none'; form-action 'self'"
};

let upstream = null;
let proxy = null;
let classicProxy = null;
let serversStarting = false;
let shuttingDown = false;
const instanceLockFile = path.join(dataDirectory, "seneschal-instance.lock");
let ownsInstanceLock = false;

function processIsRunning(processId) {
  if (!Number.isInteger(processId) || processId <= 0) return false;
  try { process.kill(processId, 0); return true; } catch { return false; }
}

function lockPredatesCurrentBoot() {
  try {
    const bootTime = Date.now() - (os.uptime() * 1000);
    return fs.statSync(instanceLockFile).mtimeMs < bootTime - 5000;
  } catch {
    return false;
  }
}

function acquireInstanceLock() {
  for (let attempt = 0; attempt < 2; attempt += 1) {
    try {
      const descriptor = fs.openSync(instanceLockFile, "wx");
      fs.writeFileSync(descriptor, String(process.pid), "utf8");
      fs.closeSync(descriptor);
      ownsInstanceLock = true;
      return true;
    } catch (error) {
      if (error.code !== "EEXIST") throw error;
      if (lockPredatesCurrentBoot()) {
        try { fs.unlinkSync(instanceLockFile); } catch {}
        continue;
      }
      let existingProcessId = 0;
      try { existingProcessId = Number.parseInt(fs.readFileSync(instanceLockFile, "utf8").trim(), 10); } catch {}
      if (processIsRunning(existingProcessId)) return false;
      try { fs.unlinkSync(instanceLockFile); } catch {}
    }
  }
  return false;
}

function releaseInstanceLock() {
  if (!ownsInstanceLock) return;
  ownsInstanceLock = false;
  try { fs.unlinkSync(instanceLockFile); } catch {}
}

if (!acquireInstanceLock()) {
  console.log("Seneschal is already starting or running; opening the workspace.");
  openRunningWorkspace();
} else {
  process.on("exit", releaseInstanceLock);
}

function parseCookies(request) {
  return Object.fromEntries(String(request.headers.cookie || "").split(";").map((part) => part.trim().split("=")).filter((pair) => pair.length === 2));
}

function sameSecret(left, right) {
  const a = Buffer.from(String(left || ""));
  const b = Buffer.from(String(right || ""));
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}

function isAuthorized(request) {
  return sameSecret(parseCookies(request).atelier_session, workspaceToken);
}

function authorizeFromQuery(request, response) {
  const url = new URL(request.url, `http://${request.headers.host || `${host}:${publicPort}`}`);
  if (!sameSecret(url.searchParams.get("access"), workspaceToken)) return false;
  url.searchParams.delete("access");
  const redirectLocation = `${url.pathname || "/"}${url.search}`;
  response.writeHead(302, {
    ...securityHeaders,
    location: redirectLocation,
    "set-cookie": `atelier_session=${workspaceToken}; HttpOnly; SameSite=Strict; Path=/; Max-Age=2592000`
  });
  response.end();
  return true;
}

function rejectUnauthorized(response) {
  response.writeHead(401, { ...securityHeaders, "content-type": "text/html; charset=utf-8" });
  response.end("<!doctype html><meta charset=utf-8><title>Seneschal</title><style>body{font:16px system-ui;background:#171a18;color:#e8e7e0;display:grid;place-items:center;height:100vh;margin:0}main{max-width:34rem;padding:2rem;border:1px solid #3d4942;border-radius:18px;background:#202521}h1{font-size:1.25rem}p{color:#aab5ad;line-height:1.6}</style><main><h1>Seneschal is locked</h1><p>Open it from the desktop icon so the local secure session can be restored.</p></main>");
}

function checkUpstream(callback) {
  let settled = false;
  const finish = (ready) => { if (!settled) { settled = true; callback(ready); } };
  const request = http.get({ hostname: host, port: upstreamPort, path: "/global/health", timeout: 900, headers: { authorization: upstreamAuthorization } }, (response) => {
    response.resume();
    finish(response.statusCode === 200);
  });
  request.on("error", () => finish(false));
  request.on("timeout", () => { request.destroy(); finish(false); });
}

function moliExistingSettings() {
  // Read only the existing optional-tool name/policy; never print provider/auth data.
  const config = JSON.parse(fs.readFileSync(openCodeConfigFile, "utf8").replace(/^(?:\uFEFF|ï»¿)+/, ""));
  return { mcpNames: Object.keys(config.mcp || {}), permission: config.permission?.["seneschal_moli_*"],
    agentPermissions: Object.fromEntries(["plan", "build"].map(name => [name, config.agent?.[name]?.permission?.["seneschal_moli_*"]])) };
}

function startUpstream() {
  const inherited = process.env.WSLENV ? `${process.env.WSLENV}:` : "";
  // WSL's config is not always readable through the Windows UNC mount. Supply
  // model definitions to the engine itself, without changing OAuth or endpoints.
  let modelConfig;
  try {
    modelConfig = openCodeModelLaunchConfig(process.env.OPENCODE_CONFIG_CONTENT);
  }
  catch {
    console.error("Existing inline OpenCode configuration is invalid; it was not replaced.");
    return shutdown(1);
  }
  try {
    const runtime = moliLaunchRuntime();
    if (runtime) modelConfig = moliLaunchConfig(modelConfig, runtime, moliExistingSettings());
  } catch {
    console.warn("Optional Moli research was not loaded. Existing Brave browsing and model settings are unchanged.");
  }
  upstream = spawn(
    "wsl.exe",
    ["-d", wslDistribution, "--", "bash", "-ic", `mkdir -p ${quoteShell(launchDirectory)} && cd ${quoteShell(launchDirectory)} && exec ${openCode} serve --hostname ${host} --port ${upstreamPort}`],
    {
      stdio: "inherit",
      windowsHide: true,
      env: {
        ...process.env,
        OPENCODE_SERVER_USERNAME: upstreamUsername,
        OPENCODE_SERVER_PASSWORD: upstreamPassword,
        OPENCODE_CONFIG_CONTENT: modelConfig,
        WSLENV: `${inherited}OPENCODE_SERVER_USERNAME/u:OPENCODE_SERVER_PASSWORD/u:OPENCODE_CONFIG_CONTENT/u`
      }
    }
  );
  upstream.on("exit", (code) => {
    if (!shuttingDown && code) console.error(`OpenCode exited with code ${code}.`);
  });
  upstream.on("error", (error) => {
    console.error(`Could not launch OpenCode through WSL: ${error.message}`);
    shutdown(1);
  });
}

function openCodeModelLaunchConfig(content = "") {
    const config = content ? JSON.parse(content) : {};
    const object = value => value && typeof value === "object" && !Array.isArray(value);
    if (!object(config) || (config.provider !== undefined && !object(config.provider)) ||
        (config.provider?.openai !== undefined && !object(config.provider.openai)) ||
        (config.provider?.openai?.models !== undefined && !object(config.provider.openai.models))) {
      throw new Error("Invalid inline OpenCode provider configuration.");
    }
    config.provider = config.provider && typeof config.provider === "object" ? config.provider : {};

    const openai = config.provider.openai && typeof config.provider.openai === "object" ? config.provider.openai : {};
    openai.models = openai.models && typeof openai.models === "object" ? openai.models : {};
    const registerOpenAIModel = (id, name, efforts) => {
      openai.models[id] = {
        ...(openai.models[id] || {}),
        name,
        reasoning: true,
        tool_call: true,
        modalities: { input: ["text", "image"], output: ["text"] },
        limit: { context: 1050000, output: 128000 },
        variants: Object.fromEntries([
          ...efforts.map((reasoningEffort) => [reasoningEffort, { reasoningEffort }]),
          ...efforts.map((reasoningEffort) => [`fast-${reasoningEffort}`, { reasoningEffort, serviceTier: "priority" }])
        ])
      };
    };
    registerOpenAIModel("gpt-6-astra", "GPT-6 Astra", ["low", "medium", "high", "xhigh", "max"]);
    registerOpenAIModel("gpt-6.1-sol", "GPT-6.1 Sol", ["low", "medium", "high", "xhigh", "max"]);
    registerOpenAIModel("gpt-6-sol", "GPT-6 Sol", ["none", "low", "medium", "high", "xhigh", "max"]);
    registerOpenAIModel("gpt-6-luna", "GPT-6 Luna", ["none", "low", "medium", "high", "xhigh", "max"]);
    registerOpenAIModel("gpt-6.2-astra", "GPT-6.2 Astra", ["low", "medium", "high", "xhigh", "max"]);
    registerOpenAIModel("gpt-6.2-sol", "GPT-6.2 Sol", ["low", "medium", "high", "xhigh", "max"]);
    registerOpenAIModel("gpt-6.1-terra", "GPT-6.1 Terra", ["none", "low", "medium", "high", "xhigh", "max"]);
    // Registration cannot surface a model excluded by an existing provider allowlist.
    // Extend only an existing list; unrestricted configurations stay unrestricted.
    if (Array.isArray(openai.whitelist)) {
      openai.whitelist = [...new Set([
        ...openai.whitelist, "gpt-6-astra", "gpt-6.1-sol", "gpt-6-sol", "gpt-6-luna", "gpt-6.2-astra", "gpt-6.2-sol", "gpt-6.1-terra"
      ])];
    }
    config.provider.openai = openai;
    return JSON.stringify(config);
}

function ensureOpenCodeModelCatalog() {
  try {
    if (!fs.existsSync(openCodeConfigFile)) return;
    const original = fs.readFileSync(openCodeConfigFile, "utf8");
    const normalizedOriginal = original.replace(/^(?:\uFEFF|ï»¿)+/, "");
    const config = JSON.parse(openCodeModelLaunchConfig(normalizedOriginal));

    if (fs.existsSync(ternaryBonsaiWeights)) {
      const bonsai = config.provider.bonsai && typeof config.provider.bonsai === "object" ? config.provider.bonsai : {};
      bonsai.npm = "@ai-sdk/openai-compatible";
      bonsai.name = "PrismML (local)";
      bonsai.options = { ...(bonsai.options || {}), baseURL: `http://${wslHostAddress}:${prismPort}/v1`, apiKey: prismApiKey };
      bonsai.models = bonsai.models && typeof bonsai.models === "object" ? bonsai.models : {};
      bonsai.models["ternary-bonsai-27b"] = {
        ...(bonsai.models["ternary-bonsai-27b"] || {}),
        name: "Ternary Bonsai 27B (local)",
        limit: { context: 4096, output: 2048 }
      };
      config.provider.bonsai = bonsai;
    }

    const updated = `${JSON.stringify(config, null, 2)}\n`;
    if (updated === original) return;
    const backup = `${openCodeConfigFile}.before-seneschal-models`;
    if (!fs.existsSync(backup)) fs.copyFileSync(openCodeConfigFile, backup);
    const pending = `${openCodeConfigFile}.${process.pid}.tmp`;
    fs.writeFileSync(pending, updated, "utf8");
    fs.renameSync(pending, openCodeConfigFile);
  } catch (error) {
    console.warn(`Seneschal could not register current models in OpenCode: ${error.message}`);
  }
}

function waitForUpstream(attempt = 0) {
  if (shuttingDown) return;
  checkUpstream((ready) => {
    if (ready) return startServers();
    if (attempt > 120) {
      console.error("OpenCode did not start in time.");
      return shutdown(1);
    }
    setTimeout(() => waitForUpstream(attempt + 1), 250);
  });
}

function serveStatic(request, response) {
  const pathname = new URL(request.url, `http://${request.headers.host || `${host}:${publicPort}`}`).pathname;
  if (pathname.startsWith("/workspace/assets/") && !staticFiles.has(pathname)) {
    let relative;
    try { relative = decodeURIComponent(pathname.slice("/workspace/assets/".length)); }
    catch { return false; }
    const assetRoot = path.resolve(appDirectory, "assets");
    const filename = path.resolve(assetRoot, relative);
    if (!filename.startsWith(`${assetRoot}${path.sep}`)) return false;
    const types = { ".avif": "image/avif", ".gif": "image/gif", ".jpg": "image/jpeg", ".jpeg": "image/jpeg", ".png": "image/png", ".svg": "image/svg+xml", ".webp": "image/webp", ".mp4": "video/mp4", ".webm": "video/webm" };
    const contentType = types[path.extname(filename).toLowerCase()];
    if (!contentType) return false;
    fs.readFile(filename, (error, content) => {
      if (error) return json(response, 404, { error: "Asset not found." });
      response.writeHead(200, { ...securityHeaders, "content-type": contentType, "content-length": content.length });
      response.end(content);
    });
    return true;
  }
  const entry = staticFiles.get(pathname);
  if (!entry) return false;
  const [filename, contentType] = entry;
  fs.readFile(path.join(appDirectory, filename), (error, content) => {
    if (error) {
      response.writeHead(500, { ...securityHeaders, "content-type": "text/plain; charset=utf-8" });
      response.end("The Seneschal interface could not be loaded.");
      return;
    }
    response.writeHead(200, { ...securityHeaders, "content-type": contentType, "content-length": content.length });
    response.end(content);
  });
  return true;
}

function upstreamPath(requestUrl, stripApi) {
  const url = new URL(requestUrl, `http://${host}:${publicPort}`);
  if (!stripApi) return url.pathname + url.search;
  const pathname = url.pathname.startsWith("/api/") ? url.pathname.slice(4) : url.pathname === "/api" ? "/" : url.pathname;
  return pathname + url.search;
}

function upstreamHeaders(request) {
  const headers = { ...request.headers, host: `${host}:${upstreamPort}`, authorization: upstreamAuthorization, "accept-encoding": "identity" };
  delete headers.origin;
  delete headers.referer;
  delete headers.cookie;
  return headers;
}

function proxyRequest(request, response, stripApi = true) {
  // Reloading a browser closes its live event stream and any outstanding
  // reads. Those connections belong to this request, not the workspace host.
  // Clean up both sides and contain late stream errors instead of allowing an
  // interrupted proxy stream to terminate the Node process. Never retry a
  // request here: OpenCode may already have accepted a submitted operation.
  let upstreamResponse;
  let proxied;
  let cancelled = false;
  const cancel = () => {
    if (cancelled) return;
    cancelled = true;
    if (upstreamResponse && !upstreamResponse.destroyed) upstreamResponse.destroy();
    if (proxied && !proxied.destroyed) proxied.destroy();
  };
  const failed = (error) => {
    if (cancelled) return;
    if (response.destroyed || response.writableEnded) return cancel();
    cancel();
    if (response.headersSent) return response.destroy();
    response.writeHead(502, { ...securityHeaders, "content-type": "application/json; charset=utf-8" });
    response.end(JSON.stringify({ error: `OpenCode connection error: ${error.message}` }));
  };
  proxied = http.request(
    { hostname: host, port: upstreamPort, path: upstreamPath(request.url, stripApi), method: request.method, headers: upstreamHeaders(request) },
    (incoming) => {
      upstreamResponse = incoming;
      // pipe() forwards data, not source errors. Keep the error handler even
      // after cancellation because IncomingMessage may emit a late error.
      incoming.on("error", failed);
      incoming.once("aborted", () => failed(new Error("OpenCode response interrupted.")));
      if (cancelled || response.destroyed || response.writableEnded) {
        if (!incoming.destroyed) incoming.destroy();
        return cancel();
      }
      const outgoing = { ...incoming.headers, "cache-control": "no-store", "x-content-type-options": "nosniff" };
      delete outgoing["content-security-policy"];
      delete outgoing["www-authenticate"];
      response.writeHead(incoming.statusCode || 502, outgoing);
      incoming.pipe(response);
    }
  );
  proxied.on("error", failed);
  request.on("error", cancel);
  request.once("aborted", cancel);
  response.on("error", cancel);
  response.once("close", () => { if (!response.writableFinished) cancel(); });
  request.pipe(proxied);
}

function proxyUpgrade(request, socket, head, stripApi = true) {
  const targetPath = upstreamPath(request.url, stripApi);
  const upstreamSocket = net.connect(upstreamPort, host, () => {
    const lines = [`${request.method} ${targetPath} HTTP/${request.httpVersion}`];
    let hasAuthorization = false;
    for (let index = 0; index < request.rawHeaders.length; index += 2) {
      const name = request.rawHeaders[index];
      const lower = name.toLowerCase();
      if (["cookie", "origin", "referer"].includes(lower)) continue;
      if (lower === "authorization") { hasAuthorization = true; continue; }
      const value = lower === "host" ? `${host}:${upstreamPort}` : request.rawHeaders[index + 1];
      lines.push(`${name}: ${value}`);
    }
    if (!hasAuthorization) lines.push(`Authorization: ${upstreamAuthorization}`);
    else lines.push(`Authorization: ${upstreamAuthorization}`);
    upstreamSocket.write(`${lines.join("\r\n")}\r\n\r\n`);
    if (head.length) upstreamSocket.write(head);
    socket.pipe(upstreamSocket).pipe(socket);
  });
  upstreamSocket.on("error", () => socket.destroy());
}

function json(response, status, payload) {
  const body = JSON.stringify(payload);
  response.writeHead(status, { ...securityHeaders, "content-type": "application/json; charset=utf-8", "content-length": Buffer.byteLength(body) });
  response.end(body);
  return true;
}

function readJsonBody(request, callback) {
  let body = "";
  let size = 0;
  let settled = false;
  const finish = (error, value) => {
    if (settled) return;
    settled = true;
    callback(error, value);
  };
  request.on("data", (chunk) => {
    size += chunk.length;
    if (size > maximumInstructionBytes) {
      request.destroy();
      finish(new Error("The instruction is too large. Keep it below 256 KB."));
      return;
    }
    body += chunk;
  });
  request.on("end", () => {
    try { finish(null, body ? JSON.parse(body) : {}); }
    catch { finish(new Error("The request contains invalid JSON.")); }
  });
  request.on("error", finish);
}

function safeInstructionContent(value) {
  const content = String(value ?? "").replace(/\r\n/g, "\n");
  if (Buffer.byteLength(content, "utf8") > maximumInstructionBytes) throw new Error("Keep each instruction below 256 KB.");
  if (content.includes("\u0000")) throw new Error("Instructions cannot contain null characters.");
  return content.trimEnd() + (content.trim() ? "\n" : "");
}

function projectWindowsDirectory(directory) {
  const value = String(directory || "").replace(/\\/g, "/");
  if (!value.startsWith("/") || value.includes("\u0000") || value.split("/").includes("..")) throw new Error("Select a valid project first.");
  const mounted = value.match(/^\/mnt\/([a-zA-Z])(?:\/(.*))?$/);
  if (mounted) return path.win32.join(`${mounted[1].toUpperCase()}:\\`, ...(mounted[2] || "").split("/").filter(Boolean));
  return path.win32.join(`\\\\wsl.localhost\\${wslDistribution}`, ...value.split("/").filter(Boolean));
}

function projectInstructionFile(directory) {
  const projectDirectory = projectWindowsDirectory(directory);
  if (!fs.existsSync(projectDirectory) || !fs.statSync(projectDirectory).isDirectory()) throw new Error("The selected project folder is not available.");
  return path.win32.join(projectDirectory, "AGENTS.md");
}

function skillRoot(scope, directory) {
  if (scope === "global") return path.win32.join(openCodeConfigDirectory, "skills");
  if (scope === "project") {
    const projectDirectory = projectWindowsDirectory(directory);
    if (!fs.existsSync(projectDirectory) || !fs.statSync(projectDirectory).isDirectory()) throw new Error("The selected project folder is not available.");
    return path.win32.join(projectDirectory, ".opencode", "skills");
  }
  throw new Error("Choose global or project scope.");
}

function managedInstructionTarget(kind, directory) {
  if (kind === "persona") return personaFile;
  if (kind === "general") return generalInstructionsFile;
  if (kind === "project") return projectInstructionFile(directory);
  if (kind === "agent-build") return path.join(instructionDataDirectory, "build.md");
  if (kind === "agent-plan") return path.join(instructionDataDirectory, "plan.md");
  throw new Error("Unknown instruction type.");
}

function readText(filename, fallback = "") {
  try { return fs.readFileSync(filename, "utf8"); }
  catch (error) { if (error.code === "ENOENT") return fallback; throw error; }
}

function readInstructionJournal() {
  try {
    const journal = JSON.parse(fs.readFileSync(instructionJournalFile, "utf8"));
    return Array.isArray(journal) ? journal : [];
  } catch { return []; }
}

function backupManagedFile(kind, filename) {
  if (!fs.existsSync(filename)) return null;
  const id = `${Date.now()}-${crypto.randomBytes(4).toString("hex")}`;
  const backup = path.join(instructionBackupDirectory, `${id}.md`);
  fs.copyFileSync(filename, backup);
  const journal = readInstructionJournal();
  journal.unshift({ id, kind, target: filename, backup, created: new Date().toISOString() });
  fs.writeFileSync(instructionJournalFile, JSON.stringify(journal.slice(0, 120), null, 2), "utf8");
  return id;
}

function writeManagedFile(kind, filename, content, createBackup = true) {
  fs.mkdirSync(path.dirname(filename), { recursive: true });
  const backupID = createBackup ? backupManagedFile(kind, filename) : null;
  fs.writeFileSync(filename, safeInstructionContent(content), "utf8");
  return backupID;
}

function parseSkill(content, id, scope, filename) {
  const header = String(content).match(/^---\s*\n([\s\S]*?)\n---/);
  const field = (name) => header?.[1].match(new RegExp(`^${name}:\\s*["']?(.+?)["']?\\s*$`, "mi"))?.[1]?.trim() || "";
  return { id, scope, name: field("name") || id, description: field("description"), content, filename };
}

function listSkills(root, scope) {
  if (!fs.existsSync(root)) return [];
  return fs.readdirSync(root, { withFileTypes: true }).filter((entry) => entry.isDirectory() && /^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(entry.name)).flatMap((entry) => {
    const filename = path.win32.join(root, entry.name, "SKILL.md");
    if (!fs.existsSync(filename)) return [];
    return [parseSkill(readText(filename), entry.name, scope, filename)];
  });
}

function validateSkill(id, content) {
  if (!/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(id) || id.length > 64) throw new Error("Skill names use lowercase letters, numbers, and single hyphens only.");
  const parsed = parseSkill(content, id, "", "");
  if (!String(content).startsWith("---") || !parsed.name || !parsed.description) throw new Error("A skill needs YAML frontmatter with both name and description.");
}

function skillLinkTarget(value) {
  let source;
  try { source = new URL(String(value || "").trim()); }
  catch { throw new Error("Paste a valid https link to a SKILL.md file or GitHub skill folder."); }
  if (source.protocol !== "https:") throw new Error("Only secure https skill links can be inspected.");
  const hostname = source.hostname.toLowerCase();
  if (hostname === "raw.githubusercontent.com") {
    if (!/\/SKILL\.md$/i.test(source.pathname)) throw new Error("That raw GitHub link must point directly to SKILL.md.");
    return { source: source.toString(), fetch: source.toString() };
  }
  if (hostname !== "github.com" && hostname !== "www.github.com") throw new Error("For safety, direct install currently accepts GitHub skill links only.");
  const pieces = source.pathname.split("/").filter(Boolean).map(decodeURIComponent);
  const [owner, repository, view, ref, ...rest] = pieces;
  if (!/^[\w.-]+$/.test(owner || "") || !/^[\w.-]+$/.test(repository || "")) {
    throw new Error("Use a valid GitHub repository, SKILL.md file, or skill-folder link.");
  }
  if (!view) return { source: source.toString(), repository: { owner, name: repository.replace(/\.git$/i, "") } };
  if (!["blob", "tree"].includes(view) || !/^[\w.-]+$/.test(ref || "")) {
    throw new Error("Use a GitHub repository, SKILL.md file, or skill-folder link.");
  }
  const relative = view === "blob" ? rest : [...rest, "SKILL.md"];
  if (!relative.length || relative.some((part) => !part || part === "." || part === "..") || !/^SKILL\.md$/i.test(relative.at(-1))) {
    throw new Error("The GitHub link must point to SKILL.md or to its containing folder.");
  }
  const safePath = relative.map(encodeURIComponent).join("/");
  return { source: source.toString(), fetch: `https://raw.githubusercontent.com/${owner}/${repository}/${ref}/${safePath}` };
}

function githubText(url, maximumBytes, accept, callback) {
  let settled = false;
  const finish = (error, value) => { if (!settled) { settled = true; callback(error, value); } };
  const request = https.get(url, { headers: { "user-agent": "Seneschal-Skill-Installer/1.1", accept }, timeout: 10000 }, (response) => {
    let bytes = 0;
    let content = "";
    if (response.statusCode !== 200) { response.resume(); finish(new Error(`GitHub returned ${response.statusCode || "an unknown error"} while inspecting this repository.`)); return; }
    response.setEncoding("utf8");
    response.on("data", (chunk) => {
      bytes += Buffer.byteLength(chunk, "utf8");
      if (bytes > maximumBytes) { request.destroy(new Error("The GitHub response is too large to inspect safely.")); return; }
      content += chunk;
    });
    response.on("end", () => finish(null, { content, bytes }));
  });
  request.on("timeout", () => request.destroy(new Error("The skill link took too long to respond.")));
  request.on("error", (error) => finish(error));
}

function resolveRepositorySkill(target, callback) {
  const { owner, name } = target.repository;
  githubText(`https://api.github.com/repos/${encodeURIComponent(owner)}/${encodeURIComponent(name)}`, 512 * 1024, "application/vnd.github+json", (repoError, repoResult) => {
    if (repoError) return callback(repoError);
    let branch;
    try { branch = JSON.parse(repoResult.content).default_branch; } catch { return callback(new Error("GitHub returned invalid repository information.")); }
    if (!/^[\w./-]+$/.test(branch || "")) return callback(new Error("This repository has no readable default branch."));
    githubText(`https://api.github.com/repos/${encodeURIComponent(owner)}/${encodeURIComponent(name)}/git/trees/${encodeURIComponent(branch)}?recursive=1`, 4 * 1024 * 1024, "application/vnd.github+json", (treeError, treeResult) => {
      if (treeError) return callback(treeError);
      let files;
      try { files = JSON.parse(treeResult.content).tree.filter((item) => item.type === "blob" && /(^|\/)SKILL\.md$/i.test(item.path)).map((item) => item.path); }
      catch { return callback(new Error("GitHub returned an unreadable file list.")); }
      if (!files.length) return callback(new Error("No SKILL.md file was found in this repository."));
      const expected = name.replace(/-skill$/i, "").toLowerCase();
      const ranked = files.map((file) => ({ file, folder: file.split("/").at(-2)?.toLowerCase() || "" }));
      const exact = ranked.filter((item) => item.file.toLowerCase() === "skill.md" || item.folder === expected);
      const choices = (exact.length ? exact : ranked).sort((a, b) => a.file.length - b.file.length);
      if (!exact.length && choices.length > 1) return callback(new Error(`This repository contains ${choices.length} skills. Paste the GitHub folder link for the one you want.`));
      const file = choices[0].file;
      const safePath = file.split("/").map(encodeURIComponent).join("/");
      callback(null, { ...target, resolvedPath: file, fetch: `https://raw.githubusercontent.com/${owner}/${name}/${encodeURIComponent(branch)}/${safePath}` });
    });
  });
}

function readTrustedSkillLink(value, callback) {
  let initial;
  try { initial = skillLinkTarget(value); }
  catch (error) { callback(error); return; }
  const read = (target) => githubText(target.fetch, maximumInstructionBytes, "text/plain,text/markdown;q=0.9,*/*;q=0.1", (readError, result) => {
    if (readError) return callback(readError);
    try {
      const content = safeInstructionContent(result.content);
      const parsed = parseSkill(content, "remote-skill", "global", "");
      const id = String(parsed.name || "").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 64);
      validateSkill(id, content);
      callback(null, { source: target.source, fetch: target.fetch, resolvedPath: target.resolvedPath || "", id, name: parsed.name, description: parsed.description, content, bytes: result.bytes });
    } catch (error) { callback(error); }
  });
  if (initial.repository) return resolveRepositorySkill(initial, (error, target) => error ? callback(error) : read(target));
  read(initial);
}

function instructionSnapshot(directory = "") {
  let project = "";
  let projectPath = "";
  if (directory) {
    projectPath = projectInstructionFile(directory);
    project = readText(projectPath);
  }
  const globalSkillsRoot = skillRoot("global", directory);
  const projectSkillsRoot = directory ? skillRoot("project", directory) : "";
  return {
    persona: { content: readText(personaFile), path: personaFile },
    general: { content: readText(generalInstructionsFile), path: generalInstructionsFile },
    project: { content: project, path: projectPath, available: Boolean(directory) },
    roles: {
      build: readText(path.join(instructionDataDirectory, "build.md")),
      plan: readText(path.join(instructionDataDirectory, "plan.md"))
    },
    skills: [...listSkills(globalSkillsRoot, "global"), ...(projectSkillsRoot ? listSkills(projectSkillsRoot, "project") : [])].map(({ filename, ...skill }) => skill),
    backupCount: readInstructionJournal().length
  };
}

function archiveSkill(scope, id, directory) {
  if (!/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(id)) throw new Error("Invalid skill name.");
  const root = skillRoot(scope, directory);
  const source = path.win32.join(root, id);
  if (!fs.existsSync(source)) throw new Error("That skill no longer exists.");
  if (fs.lstatSync(source).isSymbolicLink()) throw new Error("Linked skill folders cannot be archived here.");
  const disabledRoot = scope === "global"
    ? path.win32.join(openCodeConfigDirectory, "disabled-skills")
    : path.win32.join(projectWindowsDirectory(directory), ".opencode", "disabled-skills");
  fs.mkdirSync(disabledRoot, { recursive: true });
  const destination = path.win32.join(disabledRoot, `${id}-${new Date().toISOString().replace(/[:.]/g, "-")}`);
  fs.renameSync(source, destination);
  return destination;
}

function endpointError(response, error) {
  return json(response, 400, { error: error?.message || "The instruction change could not be completed." });
}

function blenderHealth(callback) {
  const socket = net.connect({ host, port: blenderPort });
  let settled = false;
  const finish = (online) => {
    if (settled) return;
    settled = true;
    socket.destroy();
    callback({ installed: fs.existsSync(blenderExecutable), bridge: online, port: blenderPort });
  };
  socket.setTimeout(700);
  socket.once("connect", () => finish(true));
  socket.once("timeout", () => finish(false));
  socket.once("error", () => finish(false));
}

function runCommand(command, args, callback, options = {}) {
  const child = spawn(command, args, { windowsHide: true, ...options });
  let stdout = "";
  let stderr = "";
  child.stdout?.on("data", (chunk) => { stdout += chunk; });
  child.stderr?.on("data", (chunk) => { stderr += chunk; });
  child.on("error", (error) => callback(error));
  child.on("close", (code) => callback(code === 0 ? null : new Error(stderr || `${command} exited with ${code}`), stdout));
}

function localPortReady(port, callback, connectionHost = host) {
  const socket = net.connect({ host: connectionHost, port });
  let settled = false;
  const finish = (ready) => {
    if (settled) return;
    settled = true;
    socket.destroy();
    callback(ready);
  };
  socket.setTimeout(600);
  socket.once("connect", () => finish(true));
  socket.once("timeout", () => finish(false));
  socket.once("error", () => finish(false));
}

function waitForLocalBonsai(callback, attempt = 0) {
  localPortReady(prismPort, (ready) => {
    if (ready) return callback(null, { ready: true, provider: "bonsai", model: "ternary-bonsai-27b", host: wslHostAddress, sleepsAfterIdleSeconds: 600 });
    if (attempt >= 180) return callback(new Error("Ternary Bonsai took too long to start. See data/bonsai-runtime.log."));
    setTimeout(() => waitForLocalBonsai(callback, attempt + 1), 500);
  }, wslHostAddress);
}

let bonsaiPreparation = null;
function prepareLocalBonsai(callback) {
  if (!bonsaiPreparation) {
    bonsaiPreparation = new Promise((resolve, reject) => {
      startLocalBonsai((error, result) => error ? reject(error) : resolve(result));
    }).finally(() => { bonsaiPreparation = null; });
  }
  bonsaiPreparation.then((result) => callback(null, result), (error) => callback(error));
}

function startLocalBonsai(callback) {
  if (!fs.existsSync(ternaryBonsaiWeights)) return callback(new Error("The Ternary Bonsai 27B PQ2_0 model was not found in Bionic's model folder."));
  if (!fs.existsSync(prismServerExecutable)) return callback(new Error("The PrismML runtime for Ternary Bonsai is not installed in Seneschal."));
  localPortReady(prismPort, (ready) => {
    if (ready) return waitForLocalBonsai(callback);
    let completed = false;
    const done = (error, status) => {
      if (completed) return;
      completed = true;
      callback(error, status);
    };
    const logFile = path.join(dataDirectory, "bonsai-runtime.log");
    const log = fs.openSync(logFile, "a");
    bonsaiRuntime = spawn(prismServerExecutable, [
      "-m", ternaryBonsaiWeights,
      "-c", "4096",
      "-np", "1",
      "-ngl", "auto",
      "-a", "ternary-bonsai-27b",
      "--host", wslHostAddress,
      "--port", String(prismPort),
      "--api-key", prismApiKey,
      "--reasoning", "off",
      "--reasoning-budget", "0",
      "--sleep-idle-seconds", "600"
    ], { cwd: prismRuntimeDirectory, windowsHide: true, stdio: ["ignore", log, log] });
    fs.closeSync(log);
    bonsaiRuntime.once("error", (error) => done(error));
    bonsaiRuntime.once("exit", (code) => {
      bonsaiRuntime = null;
      done(new Error(`Ternary Bonsai stopped before becoming ready (exit ${code}). See data/bonsai-runtime.log.`));
      if (code && code !== 0) console.warn(`Ternary Bonsai runtime exited with code ${code}.`);
    });
    waitForLocalBonsai(done);
  }, wslHostAddress);
}

function readAgentBoard() {
  try {
    const board = JSON.parse(fs.readFileSync(agentBoardFile, "utf8"));
    return board && typeof board === "object" ? board : {};
  } catch { return {}; }
}

function writeAgentBoard(board) {
  const now = Date.now();
  const safe = board && typeof board === "object" ? { ...board } : {};
  safe.id = /^board-[a-z0-9-]+$/i.test(String(safe.id || "")) ? String(safe.id) : `board-${crypto.randomUUID()}`;
  safe.createdAt = Number(safe.createdAt) || now;
  safe.updatedAt = now;
  const encoded = JSON.stringify(safe, null, 2);
  if (Buffer.byteLength(encoded, "utf8") > 1024 * 1024) throw new Error("The Agent Board is too large to save.");
  const temporary = `${agentBoardFile}.${process.pid}.tmp`;
  fs.writeFileSync(temporary, `${encoded}\n`, "utf8");
  fs.copyFileSync(temporary, agentBoardFile);
  fs.unlinkSync(temporary);
  const historyFile = path.join(agentBoardHistoryDirectory, `${safe.id}.json`);
  fs.writeFileSync(historyFile, `${encoded}\n`, "utf8");
  return safe;
}

function readAgentBoardHistory() {
  return fs.readdirSync(agentBoardHistoryDirectory, { withFileTypes: true })
    .filter((entry) => entry.isFile() && /^board-[a-z0-9-]+\.json$/i.test(entry.name))
    .map((entry) => {
      try {
        const board = JSON.parse(fs.readFileSync(path.join(agentBoardHistoryDirectory, entry.name), "utf8"));
        return {
          id: String(board.id || entry.name.replace(/\.json$/i, "")), title: String(board.title || board.objective || "Untitled board").slice(0, 120),
          objective: String(board.objective || "").slice(0, 300), directory: String(board.directory || ""), agentCount: Array.isArray(board.agents) ? board.agents.length : 0,
          createdAt: Number(board.createdAt || 0), updatedAt: Number(board.updatedAt || 0), active: Boolean(board.active)
        };
      } catch { return null; }
    }).filter(Boolean).sort((a, b) => b.updatedAt - a.updatedAt).slice(0, 100);
}

function readAgentBoardFromHistory(id) {
  if (!/^board-[a-z0-9-]+$/i.test(String(id || ""))) throw new Error("Choose a valid saved board.");
  const filename = path.join(agentBoardHistoryDirectory, `${id}.json`);
  const board = JSON.parse(fs.readFileSync(filename, "utf8"));
  return board && typeof board === "object" ? board : {};
}

function deleteAgentBoardFromHistory(id) {
  if (!/^board-[a-z0-9-]+$/i.test(String(id || ""))) throw new Error("Choose a valid saved board.");
  const filename = path.join(agentBoardHistoryDirectory, `${id}.json`);
  if (fs.existsSync(filename)) fs.unlinkSync(filename);
  return { deleted: true, id };
}

function findVsCodeExecutable() {
  const candidates = [
    process.env.SENESCHAL_VSCODE,
    path.join(process.env.LOCALAPPDATA || "", "Programs", "Microsoft VS Code", "Code.exe"),
    path.join(process.env.ProgramFiles || "C:\\Program Files", "Microsoft VS Code", "Code.exe"),
    path.join(process.env["ProgramFiles(x86)"] || "C:\\Program Files (x86)", "Microsoft VS Code", "Code.exe")
  ].filter(Boolean);
  return candidates.find((candidate) => fs.existsSync(candidate)) || "";
}

function vsCodeRuntimeInfo() {
  const executable = findVsCodeExecutable();
  const companion = path.join(installDirectory, "extensions", "seneschal-vscode", "seneschal-vscode.vsix");
  return { available: Boolean(executable), executable, remote: `wsl+${wslDistribution}`, companion, companionAvailable: fs.existsSync(companion) };
}

function installVsCodeCompanion() {
  const runtime = vsCodeRuntimeInfo();
  if (!runtime.available) throw new Error("Visual Studio Code was not found.");
  if (!runtime.companionAvailable) throw new Error("The Seneschal VS Code companion package is missing from this installation.");
  const connectionFile = refreshVsCodeConnection();
  const child = spawn(runtime.executable, ["--install-extension", runtime.companion, "--force"], { detached: true, stdio: "ignore", windowsHide: true });
  child.unref();
  return { installing: true, connectionFile };
}

function openInVsCode(body = {}) {
  const runtime = vsCodeRuntimeInfo();
  if (!runtime.available) throw new Error("Visual Studio Code was not found. Install it or set SENESCHAL_VSCODE to Code.exe.");
  const directory = String(body.directory || launchDirectory).trim();
  const resource = String(body.resource || "").trim();
  const line = Math.max(1, Number.parseInt(body.line, 10) || 1);
  const column = Math.max(1, Number.parseInt(body.column, 10) || 1);
  const target = resource || directory;
  if (!target || /[\r\n\0]/.test(target)) throw new Error("Choose a valid project or file path.");
  const args = [];
  const isWslPath = /^\//.test(target);
  if (isWslPath) args.push("--remote", runtime.remote);
  if (body.newWindow !== false) args.push("--new-window");
  if (resource) args.push("--goto", `${target}:${line}:${column}`);
  else args.push(target);
  const child = spawn(runtime.executable, args, { detached: true, stdio: "ignore", windowsHide: false });
  child.unref();
  return { opening: true, target, remote: isWslPath ? runtime.remote : "local" };
}

function usageEstimate(callback) {
  runCommand("wsl.exe", ["-d", wslDistribution, "--", "bash", "-ic", `${openCode} stats --days 30`], (error, stdout = "") => {
    if (error) return callback({ budget: 10, cost: null, percent: null, note: "Usage estimate is temporarily unavailable." });
    const clean = stdout.replace(/\x1b\[[0-9;]*m/g, "");
    const match = clean.match(/Total Cost\s+\$([0-9]+(?:\.[0-9]+)?)/i) || clean.match(/\$([0-9]+(?:\.[0-9]+)?)/);
    const cost = match ? Number(match[1]) : 0;
    callback({ budget: 10, cost, percent: Math.min(100, Math.round(cost * 10)), periodDays: 30, hardCap: false, note: "Local catalog estimate; provider limits remain the hard safety control." });
  });
}

function browserRuntimeInfo() {
  const localAppData = process.env.LOCALAPPDATA || path.join(os.homedir(), "AppData", "Local");
  let configuredLauncher = "";
  try {
    const config = JSON.parse(fs.readFileSync(openCodeConfigFile, "utf8"));
    const command = config.mcp?.playwright?.command;
    const configured = Array.isArray(command) ? command.findLast((item) => /start-playwright-mcp\.cmd$/i.test(String(item))) : "";
    if (configured) configuredLauncher = String(configured).replace(/^\/mnt\/([a-z])\//i, (_, drive) => `${drive.toUpperCase()}:\\`).replaceAll("/", "\\");
  } catch { configuredLauncher = ""; }
  const launchers = [
    configuredLauncher,
    path.join(localAppData, "Seneschal", "browser-runtime", "start-playwright-mcp.cmd"),
    path.join(installDirectory, "browser-runtime", "start-playwright-mcp.cmd"),
    path.join(localAppData, "OpenCodeAtelier", "browser-runtime", "start-playwright-mcp.cmd")
  ].filter(Boolean);
  const launcher = launchers.find((candidate) => fs.existsSync(candidate) && fs.existsSync(path.join(path.dirname(candidate), "node_modules", ".bin", "playwright-mcp.cmd"))) || "";
  const runtimeRoot = launcher ? path.dirname(path.dirname(launcher)) : installDirectory;
  const flag = path.join(runtimeRoot, "data", "playwright-visible.flag");
  let visibilityAware = false;
  try { visibilityAware = /playwright-visible\.flag/i.test(fs.readFileSync(launcher, "utf8")); } catch {}
  return { available: Boolean(launcher), visible: fs.existsSync(flag), launcher, flag, visibilityAware };
}

function ensureVisibilityAwareBrowserLauncher(runtime) {
  if (!runtime?.launcher || runtime.visibilityAware) return runtime;
  const currentLauncher = path.join(installDirectory, "scripts", "start-playwright-mcp.cmd");
  if (!fs.existsSync(currentLauncher)) throw new Error("The current visibility-aware Playwright launcher is missing. Reinstall Seneschal.");
  const source = fs.readFileSync(currentLauncher, "utf8");
  if (!/playwright-visible\.flag/i.test(source)) throw new Error("The bundled Playwright launcher does not support visible mode.");
  const backup = `${runtime.launcher}.legacy-headless-backup`;
  if (!fs.existsSync(backup)) fs.copyFileSync(runtime.launcher, backup);
  fs.copyFileSync(currentLauncher, runtime.launcher);
  return browserRuntimeInfo();
}

function repairBrowserRuntime() {
  try {
    const runtime = browserRuntimeInfo();
    return runtime.available && !runtime.visibilityAware ? ensureVisibilityAwareBrowserLauncher(runtime) : runtime;
  } catch (error) {
    console.warn(`Playwright visibility launcher could not be repaired: ${error.message}`);
    return browserRuntimeInfo();
  }
}

function focusVisibleBrowser(callback) {
  const script = [
    "$code='using System; using System.Runtime.InteropServices; public static class SeneschalWindow { [DllImport(\"user32.dll\")] public static extern bool ShowWindowAsync(IntPtr hWnd,int nCmdShow); [DllImport(\"user32.dll\")] public static extern bool SetForegroundWindow(IntPtr hWnd); }'",
    "Add-Type -TypeDefinition $code -ErrorAction SilentlyContinue",
    "$p=Get-Process brave,chrome,msedge -ErrorAction SilentlyContinue | Where-Object {$_.MainWindowHandle -ne 0} | Sort-Object StartTime -Descending | Select-Object -First 1",
    "if(-not $p){exit 2}",
    "[SeneschalWindow]::ShowWindowAsync($p.MainWindowHandle,9) | Out-Null",
    "[SeneschalWindow]::SetForegroundWindow($p.MainWindowHandle) | Out-Null"
  ].join("; ");
  runCommand("powershell.exe", ["-NoProfile", "-NonInteractive", "-ExecutionPolicy", "Bypass", "-Command", script], (error) => callback(error));
}

function restartPlaywrightBridge(directory, callback) {
  const query = new URLSearchParams({ directory: directory || launchDirectory }).toString();
  const changeConnection = (action, done) => {
    const request = http.request({
      hostname: host,
      port: upstreamPort,
      path: `/mcp/playwright/${action}?${query}`,
      method: "POST",
      timeout: 10000,
      headers: { authorization: upstreamAuthorization, accept: "application/json" }
    }, (response) => {
      let payload = "";
      response.on("data", (chunk) => { payload += chunk; });
      response.on("end", () => {
        if (response.statusCode >= 200 && response.statusCode < 300) return done(null);
        done(new Error(payload || `OpenCode could not ${action} the Playwright bridge (${response.statusCode}).`));
      });
    });
    request.once("timeout", () => request.destroy(new Error(`OpenCode took too long to ${action} the Playwright bridge.`)));
    request.once("error", done);
    request.end();
  };
  changeConnection("disconnect", (disconnectError) => {
    if (disconnectError) return callback(disconnectError);
    changeConnection("connect", (connectError) => callback(connectError, !connectError));
  });
}

const activity = require('./scripts/activity-server').createActivity({ root: installDirectory, distribution: wslDistribution, linuxHome: wslLinuxHome });
const { createActivityStartup, localPreferenceBoundary } = require('./scripts/activity-server');
const writeProjectDeskFeed = require('./scripts/project-desk-feed.cjs').createDeskFeed(dataDirectory);
const projectDeskUsage = require('./scripts/project-desk-usage.cjs').createDeskUsage(dataDirectory,activity);
const agenttrailMap = require('./scripts/agenttrail-map-bridge.cjs').createAgenttrailMap({root:installDirectory,dataDirectory});
let projectDeskUsageTimer;
const activityStartup = createActivityStartup({ root: installDirectory, start: options => activity.start(options) });
const maintenance = require('./scripts/maintenance-server').createMaintenance({ root: installDirectory, distribution: wslDistribution, linuxHome: wslLinuxHome, openCodeExecutable, shutdown, activity });
const phoneAccess = require('./scripts/phone-access-control.cjs').createPhoneAccessControl({ port: publicPort });
const desktopCompanion = require('./scripts/desktop-companion.cjs').createDesktopCompanion({ root: installDirectory, dataDirectory, openWorkspace: intent => launchWorkspaceBrowser(intent, { companion: true }), directTalk: ownsInstanceLock });
const nvidiaSpeech = require('./scripts/nvidia-speech.cjs').createNvidiaSpeech({ authFile: path.win32.join(wslHome, '.local', 'share', 'opencode', 'auth.json') });

// The host owns scoped memory retrieval. The existing loopback engine and
// permission preflight stay authoritative; this sends only one ordinary prompt.
function memoryEngineRequest({method, url, body, limit = 1024 * 1024}) {
  return new Promise((resolve, reject) => {
    if (!['GET','POST'].includes(method) || !/^\/session\/ses[A-Za-z0-9_-]+(?:\/message|\/prompt_async)?(?:\?|$)/.test(url)) return reject(new Error('Invalid memory conversation route.'));
    const payload = body === undefined ? null : Buffer.from(JSON.stringify(body));
    const headers = {authorization:upstreamAuthorization,accept:'application/json','accept-encoding':'identity'};
    if(payload) Object.assign(headers,{'content-type':'application/json','content-length':payload.length});
    const engine = http.request({hostname:host,port:upstreamPort,path:url,method,headers,timeout:method==='GET'?4500:12000}, reply=>{
      const chunks=[]; let total=0;
      reply.on('data',chunk=>{total+=chunk.length;if(total>limit) reply.destroy(new Error('Conversation response exceeds memory review limit.')); else chunks.push(chunk);});
      reply.on('error',reject);
      reply.on('end',()=>{
        let data=null;
        if(chunks.length) { try { data=JSON.parse(Buffer.concat(chunks).toString('utf8')); } catch {} }
        resolve({status:reply.statusCode,data});
      });
    });
    engine.on('timeout',()=>engine.destroy(new Error('OpenCode did not confirm this request.')));
    engine.on('error',reject); engine.end(payload || undefined);
  });
}

// Document-only unattended work never uses the normal project's working
// directory. Its separate, empty workspace belongs to the installation.
// Unsupported or redirected installation paths disable this feature only.
function unattendedEngineDirectory(directory) {
  if (process.platform !== 'win32' || typeof directory !== 'string' || !/^[A-Za-z]:\\/.test(directory)) return null;
  try {
    const absolute = path.win32.normalize(directory);
    if (absolute.toLowerCase() !== directory.toLowerCase() || fs.realpathSync.native(directory).toLowerCase() !== absolute.toLowerCase()) return null;
    const staging = path.win32.join(absolute, 'unattended-documents', 'workspace');
    const parts = staging.slice(3).split('\\');
    if (parts.some(part => !part || /[\x00-\x1f\x7f<>:"|?*\/]/.test(part) || /[. ]$/.test(part) || /^(?:con|prn|aux|nul|com[1-9]|lpt[1-9])(?:\.|$)/i.test(part))) return null;
    return `/mnt/${staging[0].toLowerCase()}/${parts.join('/')}`;
  } catch { return null; }
}

// This adapter is intentionally not an OpenCode proxy. The controller builds
// every request; callers cannot supply a method, URL, command or permission
// reply. Reinforce the exact no-tool session and prompt shapes at transport.
function unattendedEngineTarget(method, url, body, directory) {
  const record = value => Boolean(value && typeof value === 'object' && !Array.isArray(value));
  const exactKeys = (value, names) => record(value) && Object.keys(value).length === names.length && names.every(key => Object.hasOwn(value, key));
  const text = (value, max) => typeof value === 'string' && value.length > 0 && value.length <= max;
  const identifier = value => text(value, 256) && /^[A-Za-z0-9][A-Za-z0-9._:/-]*$/.test(value);
  const canonicalDirectory = value => text(value, 2048) && value.startsWith('/') && value !== '/' && !/[\\\x00-\x1f\x7f]/.test(value) && path.posix.normalize(value) === value && !value.endsWith('/');
  if (!canonicalDirectory(directory) || typeof url !== 'string' || url.length > 8192 || /[\x00-\x20\x7f#]/.test(url)) return null;
  if (method === 'GET' && url === '/global/health' && body === undefined) return url;
  const split = url.indexOf('?');
  if (split < 0 || url.indexOf('?', split + 1) !== -1) return null;
  const route = url.slice(0, split), query = new URLSearchParams(url.slice(split + 1));
  const selected = query.get('directory');
  if ([...query].length !== 1 || !canonicalDirectory(selected)) return null;
  const session = /^\/session\/ses[A-Za-z0-9_-]{1,253}$/;
  const endpoint = /^\/session\/ses[A-Za-z0-9_-]{1,253}\/(prompt_async|message|abort)$/;
  // Only a parent/session GET may inspect the chosen working directory. Every
  // other operation stays in the installation's own empty workspace.
  if (method === 'GET' && session.test(route) && body === undefined) return `${route}?${new URLSearchParams({ directory: selected })}`;
  if (selected !== directory) return null;
  if (route === '/session' && method === 'POST') {
    if (!exactKeys(body, ['title', 'permission']) || typeof body.title !== 'string' || !/^\[Unattended docs\] doc_[a-f0-9]{32}$/.test(body.title) || !Array.isArray(body.permission) || body.permission.length !== 1) return null;
    const rule = body.permission[0];
    if (!exactKeys(rule, ['permission', 'pattern', 'action']) || rule.permission !== '*' || rule.pattern !== '*' || rule.action !== 'deny') return null;
  } else {
    const match = route.match(endpoint);
    if (!match) return null;
    if (match[1] === 'message') { if (method !== 'GET' || body !== undefined) return null; }
    else if (match[1] === 'abort') { if (method !== 'POST' || body !== undefined) return null; }
    else {
      if (method !== 'POST' || !exactKeys(body, ['messageID', 'agent', 'tools', 'model', 'system', 'parts']) || typeof body.messageID !== 'string' || !/^msg_[a-f0-9]{12}[A-Za-z0-9]{14}$/.test(body.messageID) || body.agent !== 'plan' || !exactKeys(body.tools, ['*']) || body.tools['*'] !== false ||
          !exactKeys(body.model, ['providerID','modelID']) || !identifier(body.model.providerID) || !identifier(body.model.modelID) || !text(body.system, 8192) || !Array.isArray(body.parts) || body.parts.length !== 1 || !exactKeys(body.parts[0], ['type','text']) || body.parts[0].type !== 'text' || !text(body.parts[0].text, 512 * 1024)) return null;
    }
  }
  return `${route}?${new URLSearchParams({ directory: selected })}`;
}

const unattendedDirectory = unattendedEngineDirectory(dataDirectory);
function unattendedEngineRequest({method, url, body, limit = 1024 * 1024}) {
  return new Promise((resolve, reject) => {
    const target = unattendedEngineTarget(method, url, body, unattendedDirectory);
    if (!target || !Number.isSafeInteger(limit) || limit < 1 || limit > 1024 * 1024) return reject(new Error('Invalid document task engine request.'));
    const payload = body === undefined ? null : Buffer.from(JSON.stringify(body));
    if (payload && payload.length > 512 * 1024) return reject(new Error('Document task engine request is too large.'));
    const headers = { authorization: upstreamAuthorization, accept: 'application/json', 'accept-encoding': 'identity' };
    if (payload) Object.assign(headers, { 'content-type': 'application/json', 'content-length': payload.length });
    let reply, settled = false, deadline;
    const finish = (error, value) => {
      if (settled) return;
      settled = true; clearTimeout(deadline);
      if (error) { reject(error); } else resolve(value);
    };
    const failure = () => new Error('OpenCode did not confirm the document task request.');
    const engine = http.request({ hostname: host, port: upstreamPort, path: target, method, headers, timeout: method === 'GET' ? 4500 : 12000 }, incoming => {
      reply = incoming;
      const chunks = []; let total = 0;
      if (incoming.headers['content-encoding'] && incoming.headers['content-encoding'] !== 'identity') { finish(failure()); incoming.destroy(); return; }
      incoming.on('data', chunk => {
        total += chunk.length;
        if (total > limit) { finish(failure()); incoming.destroy(); } else if (!settled) chunks.push(chunk);
      });
      incoming.on('error', () => finish(failure()));
      incoming.on('aborted', () => finish(failure()));
      incoming.on('end', () => {
        if (settled) return;
        let data = null;
        if (total) { try { data = JSON.parse(Buffer.concat(chunks).toString('utf8')); } catch { finish(failure()); return; } }
        finish(null, { status: incoming.statusCode, data });
      });
    });
    const timeout = () => { finish(failure()); reply?.destroy(); engine.destroy(); };
    deadline = setTimeout(timeout, method === 'GET' ? 5500 : 13000);
    engine.on('timeout', timeout);
    engine.on('error', () => finish(failure()));
    engine.end(payload || undefined);
  });
}
let unattendedDocuments = null;
if (ownsInstanceLock && unattendedDirectory) {
  try { unattendedDocuments = require('./scripts/unattended-documents.cjs').createUnattendedDocuments({ dataDirectory, engineDirectory: unattendedDirectory, engineRequest: unattendedEngineRequest }); }
  catch { console.warn('Unattended document tasks are unavailable for this installation.'); }
}
const memoryDirectory = path.join(dataDirectory,'memory');
const memoryStore = require('./scripts/memory-store.cjs').createMemoryStore({directory:memoryDirectory});
let memoryProtection;
async function ensureMemoryProtection(create = false) {
  if(!fs.existsSync(memoryDirectory) && !create) return true; // Off and untouched creates no data.
  if(!memoryProtection) {
    const work=(async()=>{
      try {
        if(!fs.existsSync(memoryDirectory)) fs.mkdirSync(memoryDirectory,{mode:0o700});
        const item=fs.lstatSync(memoryDirectory);
        if(!item.isDirectory() || item.isSymbolicLink()) throw Error('Invalid memory location.');
        await require('./scripts/backup-manager.cjs').protect(memoryDirectory);
        return true;
      } catch {return false;}
    })();
    memoryProtection=work;
    work.then(ok=>{if(!ok&&memoryProtection===work)memoryProtection=null;});
  }
  return memoryProtection;
}
const {createMemoryIntegration,canonicalProject} = require('./scripts/memory-integration.cjs');
function isInternalMemorySession(session) {
  const board=readAgentBoard();
  return board?.architectSessionID===session.id || !!board?.agents?.some(agent=>!agent.imported && agent.sessionID===session.id) ||
    /^\[Unattended docs\]/i.test(String(session.title||'')) || String(session.directory||'').endsWith('/unattended-documents/workspace');
}
async function resolveTaskReferenceSession(id,directory) {
  const invalid = () => Object.assign(new Error('Select the exact ordinary conversation and working directory. No task references were enabled.'),{statusCode:409});
  if (typeof id !== 'string' || !/^ses[A-Za-z0-9_-]{1,253}$/.test(id) || typeof directory !== 'string' || !canonicalProject(directory,wslDistribution)) throw invalid();
  const reply=await memoryEngineRequest({method:'GET',url:'/session/'+encodeURIComponent(id)+'?'+new URLSearchParams({directory}),limit:512*1024});
  const session=reply?.data;
  if (reply?.status!==200 || !session || session.id!==id || session.directory!==directory || session.parentID!=null || isInternalMemorySession(session) || /^(?:Creator\s*[·:]|\[(?:Board|Board Architect|Unattended docs)\])/i.test(String(session.title||''))) throw invalid();
  return session;
}
// Volatile selected text copies; no filesystem paths are opened or tool
// approvals sent. The existing managed prompt route owns the single send.
const taskReferenceScope = ownsInstanceLock ? require('./scripts/task-reference-scope.cjs').createTaskReferenceScope({resolveSession:resolveTaskReferenceSession}) : null;
const memory = createMemoryIntegration({
  store:memoryStore,distribution:wslDistribution,engineRequest:memoryEngineRequest,referenceScope:taskReferenceScope,
  localModel(model) {
    // Only the app-managed local Bonsai model is treated as verified local.
    if(model.providerID!=='bonsai' || model.modelID!=='ternary-bonsai-27b') return false;
    try {const config=JSON.parse(fs.readFileSync(openCodeConfigFile,'utf8').replace(/^\uFEFF/,''));return config.provider?.bonsai?.options?.baseURL===`http://${wslHostAddress}:${prismPort}/v1`;} catch {return false;}
  },
  isInternalSession: isInternalMemorySession
});
const memoryRoutes = new Set(['/workspace/memory/state','/workspace/memory/mutate','/workspace/memory/session','/workspace/memory/send','/workspace/memory/history']);
function readMemoryJson(request, limit) {
  return new Promise((resolve,reject)=>{
    const chunks=[]; let total=0, exceeded=false;
    request.on('data',chunk=>{total+=chunk.length;if(total>limit){exceeded=true;chunks.length=0;}else if(!exceeded)chunks.push(chunk);});
    request.on('end',()=>{
      if(exceeded) return reject(Object.assign(new Error('Memory request is too large. Reduce attachments and retry.'),{statusCode:413,notSent:true}));
      try {resolve(JSON.parse(Buffer.concat(chunks).toString('utf8')));} catch {reject(Object.assign(new Error('Invalid JSON request.'),{statusCode:400,notSent:true}));}
    });
    request.on('error',reject);
  });
}
async function handleMemory(request,response,pathname) {
  const remote=request.headers['x-seneschal-phone-memory']==='1' && request.headers.origin===undefined &&
    request.headers.host===`127.0.0.1:${publicPort}` && ['127.0.0.1','::ffff:127.0.0.1'].includes(request.socket.remoteAddress);
  try {
    const phoneAllowed=pathname==='/workspace/memory/session'||pathname==='/workspace/memory/send';
    if(remote && (!phoneAllowed || (request.method==='POST' && request.headers['content-type']!=='application/json'))) return json(response,403,{error:'Manage personal memory on this PC.',notSent:true});
    if(!remote) {
      try {localPreferenceBoundary(request,publicPort);} catch {return json(response,403,{error:'Memory settings require a local same-origin Seneschal session.',notSent:true});}
    }
    if(pathname==='/workspace/memory/state' && request.method==='GET'){
      if(!await ensureMemoryProtection())return json(response,503,{error:'The local memory folder could not be privately protected. Memory remains unavailable; ordinary conversations still work.'});
      return json(response,200,memory.snapshot());
    }
    if(pathname==='/workspace/memory/session' && request.method==='GET'){
      const query=new URL(request.url,`http://127.0.0.1:${publicPort}`).searchParams;
      if(!await ensureMemoryProtection())return json(response,200,{available:false,settings:{mode:'off',use:false,learn:false,allowPhone:false},noMemory:true,lastUsed:null,projectKey:null});
      return json(response,200,await memory.sessionInfo({sessionId:query.get('sessionId')||undefined,directory:query.get('directory')||undefined,remote}));
    }
    if(request.method!=='POST')return json(response,405,{error:'Method not allowed.',notSent:true});
    const body=await readMemoryJson(request,pathname==='/workspace/memory/send'?(remote?8*1024*1024:64*1024*1024):pathname==='/workspace/memory/mutate'?4*1024*1024:256*1024);
    if(!body || typeof body!=='object' || Array.isArray(body))return json(response,400,{error:'Invalid memory request.',notSent:true});
    if(pathname==='/workspace/memory/send'){
      if (Object.hasOwn(body,'referenceScopeId') && (remote || request.headers['x-seneschal-phone-memory'] !== undefined || shuttingDown)) return json(response,403,{error:'Use preapproved task references from Seneschal on your PC.',notSent:true});
      let timer;
      const protectedStore=await Promise.race([ensureMemoryProtection(),new Promise(resolve=>{timer=setTimeout(()=>resolve(false),2000);})]);
      clearTimeout(timer);
      return json(response,200,await memory.send({...body,remote,memoryUnavailable:!protectedStore}));
    }
    if(!await ensureMemoryProtection(true))return json(response,503,{error:'The local memory folder could not be privately protected. No memory change was made.',notSent:true});
    if(pathname==='/workspace/memory/session')return json(response,200,await memory.setSession({...body,remote}));
    if(pathname==='/workspace/memory/mutate' && !remote)return json(response,200,await memory.mutate(body));
    if(pathname==='/workspace/memory/history' && !remote)return json(response,200,await memory.reviewHistory(body));
    return json(response,405,{error:'Action not available.',notSent:true});
  } catch(error) {
    const status=error.statusCode>=400&&error.statusCode<=599?error.statusCode:503;
    return json(response,status,{error:error.statusCode?error.message:pathname==='/workspace/memory/send'?'OpenCode did not confirm message delivery. Check this conversation before sending again.':'Memory service could not complete this request.',notSent:error.notSent===true||pathname!=='/workspace/memory/send'});
  }
}

function handleWorkspaceEndpoint(request, response, pathname) {
  if (pathname.startsWith('/workspace/memory/') && memoryRoutes.has(pathname)) { void handleMemory(request,response,pathname); return true; }
  if (pathname === '/workspace/task-reference-scope') {
    // This local route cannot issue permission replies or access the host
    // filesystem. The phone gateway does not authorize or forward it.
    if (request.method !== 'POST') return json(response, 405, { error: 'Method not allowed.' });
    try { localPreferenceBoundary(request, publicPort); if (request.headers['x-seneschal-phone-memory'] !== undefined) throw Error('PC-only'); }
    catch { return json(response, 403, { error: 'Manage preapproved task references from Seneschal on this PC.' }); }
    if (!taskReferenceScope || shuttingDown) return json(response, 503, { error: 'Preapproved task references are not available.' });
    void readMemoryJson(request, 512 * 1024).then(body => taskReferenceScope.act(body)).then(
      result => json(response, 200, result),
      error => {
        const status = [400, 403, 404, 409, 413, 429, 503].includes(error?.statusCode) ? error.statusCode : 503;
        const detail = status === 413 ? 'Selected task reference copies are too large.' :
          error?.statusCode === status && typeof error.message === 'string' && error.message.length <= 240 && !/[\x00-\x1f\x7f]/.test(error.message) ? error.message : 'Preapproved task references could not be updated.';
        return json(response, status, { error: detail });
      }
    );
    return true;
  }
  if (pathname === '/workspace/unattended-document') {
    // The local workspace has already authenticated this caller. The private
    // phone gateway cannot forward this route, and it has its own PC-only check.
    if (request.method !== 'POST') return json(response, 405, { error: 'Method not allowed.' });
    try { localPreferenceBoundary(request, publicPort); }
    catch { return json(response, 403, { error: 'Manage unattended document tasks from Seneschal on this PC.' }); }
    if (!unattendedDocuments || shuttingDown) return json(response, 503, { error: 'Unattended document tasks are unavailable for this installation.' });
    void readMemoryJson(request, 512 * 1024).then(body => unattendedDocuments.act(body)).then(
      result => json(response, 200, result),
      error => {
        const status = [400, 403, 404, 409, 413, 429, 503].includes(error?.statusCode) ? error.statusCode : 503;
        // Only the controller's bounded, fixed validation details are exposed.
        // An unknown transport or filesystem exception never reaches the UI.
        const detail = status === 413 ? 'Document task request is too large.' :
          error?.statusCode === status && typeof error.message === 'string' && error.message.length <= 240 && !/[\x00-\x1f\x7f]/.test(error.message) ? error.message : 'Unattended document task could not be completed.';
        return json(response, status, { error: detail });
      }
    );
    return true;
  }
  if (pathname === '/workspace/desktop-companion') {
    // The existing authorized router also requires the exact PC origin. The
    // private phone gateway does not authorize or forward this native action.
    if (request.method !== 'POST') return json(response, 405, { error: 'Method not allowed.' });
    try { localPreferenceBoundary(request, publicPort); }
    catch { return json(response, 403, { error: 'Desktop companion controls are available on this PC only.' }); }
    void readMemoryJson(request, 2048).then(body => desktopCompanion.act(body)).then(
      result => json(response, 200, result),
      error => json(response, error.statusCode || 503, { error: error.statusCode === 413 ? 'Desktop companion request is too large.' : error.statusCode ? error.message : 'Desktop companion is unavailable.' })
    );
    return true;
  }
  if (pathname === '/workspace/desktop-talk') {
    // This authenticated PC-only bridge carries one expressly initiated voice
    // turn to the existing tab. The paired phone cannot claim or publish it.
    if (request.method !== 'POST') return json(response,405,{error:'Method not allowed.'});
    try { localPreferenceBoundary(request,publicPort); if(request.headers['x-seneschal-phone-memory'] !== undefined) throw Error('PC-only'); }
    catch { return json(response,403,{error:'Desktop Talk is available on this PC only.'}); }
    if(shuttingDown) return json(response,503,{error:'Desktop Talk is unavailable.'});
    void readMemoryJson(request,12*1024*1024).then(body=>desktopCompanion.talkAct(body)).then(
      result=>json(response,200,result),
      error=>json(response,[400,403,413,503].includes(error?.statusCode)?error.statusCode:503,{error:error?.statusCode===413?'Desktop Talk request is too large.':error?.statusCode===400?'Invalid desktop Talk request.':'Desktop Talk is unavailable.'})
    );
    return true;
  }
  // Remains behind the existing authenticated workspace router. In addition,
  // require the same PC-local, same-origin JSON boundary as Activity settings.
  if (pathname === '/workspace/project-desk/agenttrail') {
    try { localPreferenceBoundary(request, publicPort); }
    catch(error){ return json(response,error.statusCode||403,{error:'PC-local map only.'}); }
    if(request.method!=='GET')return json(response,405,{error:'Method not allowed.'});
    void agenttrailMap.status().then(result=>json(response,200,result),()=>json(response,503,{error:'Map unavailable.'}));
    return true;
  }
  if (pathname === '/workspace/project-desk/summary') {
    try { localPreferenceBoundary(request, publicPort); }
    catch (error) { json(response, error.statusCode || 403, { error: 'PC-local Activity summary only.' }); return true; }
    if (request.method !== 'POST') return json(response, 405, { error: 'Method not allowed.' });
    readJsonBody(request, (error, body) => {
      if (error || !body || typeof body!=='object' || Array.isArray(body)) return json(response,400,{error:'Invalid activity summary.'});
      try { const result=writeProjectDeskFeed(body); agenttrailMap.submit(body); return json(response,200,result); }
      catch { return json(response,503,{error:'Local activity summary could not be saved.'}); }
    });
    return true;
  }
  if (extensions.handle(request, response, pathname, json)) return true;
  if (nvidiaSpeech.handle(request, response, pathname, json)) return true;
  if (pathname === '/workspace/phone-access' || pathname.startsWith('/workspace/phone-access/')) {
    phoneAccess.handle(request, (status, result) => json(response, status, result));
    return true;
  }
  if (pathname === '/workspace/activity/preferences') {
    try { localPreferenceBoundary(request, publicPort); }
    catch (error) { json(response, error.statusCode || 403, { error: error.message }); return true; }
    if (request.method === 'GET') {
      try { json(response, 200, activityStartup.get()); } catch (error) { json(response, error.statusCode || 409, { error: error.message }); }
    } else readJsonBody(request, (error, body) => {
      if (error) return json(response, 400, { error: 'Invalid Activity startup preference.' });
      try { json(response, 200, activityStartup.set(body)); } catch (failure) { json(response, failure.statusCode || 409, { error: failure.message }); }
    });
    return true;
  }
  if (pathname === '/workspace/activity' || pathname.startsWith('/workspace/activity/')) {
    const query = new URL(request.url, `http://${host}:${publicPort}`).searchParams;
    activity.handle(request, pathname, query).then(result => json(response, 200, result)).catch(error => json(response, error.statusCode || 503, { error: error.message }));
    return true;
  }
  const maintenanceActions = { '/workspace/updates/check': ['GET', 'check'], '/workspace/updates/install': ['POST', 'update'], '/workspace/updates/status': ['GET', 'status'], '/workspace/engine-updates/check': ['GET', 'engineCheck'], '/workspace/engine-updates/install': ['POST', 'engineUpdate'], '/workspace/agent-trail/start': ['POST', 'startTrail'] };
  if (maintenanceActions[pathname]) {
    const [method, action] = maintenanceActions[pathname];
    if (request.method !== method) { json(response, 405, { error: 'Method not allowed' }); return true; }
    maintenance[action]().then(result => json(response, 200, result)).catch(error => endpointError(response, error));
    return true;
  }
  const requestUrl = new URL(request.url, `http://${request.headers.host || `${host}:${publicPort}`}`);
  if (pathname === "/workspace/session-projects") {
    const filename = path.join(dataDirectory, "session-projects.json");
    const readAssignments = () => fs.existsSync(filename) ? JSON.parse(fs.readFileSync(filename, "utf8")) : {};
    if (request.method === "GET") {
      try { return json(response, 200, readAssignments()); } catch (error) { return endpointError(response, error); }
    }
    if (request.method === "POST") {
      readJsonBody(request, (error, body) => {
        if (error) return endpointError(response, error);
        try {
          if (typeof body.sessionID !== "string" || !/^ses[a-zA-Z0-9_-]+$/.test(body.sessionID) || body.sessionID.length > 256) throw new Error("Invalid session ID. Reload Seneschal and select the session again.");
          // This is an organizational identifier stored as JSON, not a filesystem destination.
          // Existing project entries may be relative names or Windows paths as well as WSL paths.
          if (typeof body.directory !== "string" || !body.directory.trim() || body.directory.length > 4096 || /[\x00-\x1f\x7f]/.test(body.directory)) throw new Error("Invalid destination project. Choose a non-empty project without control characters.");
          const assignments = readAssignments(); assignments[body.sessionID] = body.directory;
          const pending = `${filename}.tmp`;
          fs.writeFileSync(pending, JSON.stringify(assignments, null, 2), "utf8");
          fs.renameSync(pending, filename);
          return json(response, 200, assignments);
        } catch (failure) { return endpointError(response, failure); }
      });
      return true;
    }
  }
  if (pathname === "/workspace/approval-policy" && request.method === "GET") {
    try {
      const config = JSON.parse(fs.readFileSync(openCodeConfigFile, "utf8"));
      const build = config.agent?.build?.permission || {};
      const profile = build.edit === "allow" && build.bash === "allow" ? "trusted" : config.permission?.read === "ask" ? "strict" : "recommended";
      return json(response, 200, { profile });
    } catch (error) { return endpointError(response, error); }
  }
  if (pathname === "/workspace/approval-policy" && request.method === "POST") {
    readJsonBody(request, (error, body) => {
      if (error) return endpointError(response, error);
      try {
        if (!["strict", "recommended", "trusted"].includes(body.profile)) throw new Error("Unknown approval profile.");
        const config = JSON.parse(fs.readFileSync(openCodeConfigFile, "utf8"));
        const sensitive = ["edit", "bash", "task", "external_directory", "webfetch", "websearch", "playwright_*", "seneschal_moli_*", "blender_*"];
        config.permission ||= {};
        sensitive.forEach((key) => { config.permission[key] = "ask"; });
        config.permission.read = body.profile === "strict" ? "ask" : { "*": "allow", "*.env": "ask", "*.env.*": "ask", "*.env.example": "allow" };
        config.agent ||= {}; config.agent.plan ||= {}; config.agent.plan.permission ||= {};
        Object.assign(config.agent.plan.permission, { edit: "deny", bash: "deny", "blender_*": "deny", "playwright_*": "ask" });
        config.agent.build ||= {}; config.agent.build.permission ||= {};
        const buildAction = body.profile === "trusted" ? "allow" : "ask";
        Object.assign(config.agent.build.permission, { edit: buildAction, bash: buildAction, "blender_*": "ask", "playwright_*": "ask" });
        fs.copyFileSync(openCodeConfigFile, `${openCodeConfigFile}.approval-backup`);
        fs.writeFileSync(openCodeConfigFile, `${JSON.stringify(config, null, 2)}\n`, "utf8");
        return json(response, 200, { saved: true, profile: body.profile, restartRequired: true });
      } catch (saveError) { return endpointError(response, saveError); }
    });
    return true;
  }
  if (pathname === "/workspace/instructions" && request.method === "GET") {
    try { return json(response, 200, instructionSnapshot(requestUrl.searchParams.get("directory") || "")); }
    catch (error) { return endpointError(response, error); }
  }
  if (pathname === "/workspace/instructions/save" && request.method === "POST") {
    readJsonBody(request, (error, body) => {
      if (error) return endpointError(response, error);
      try {
        const target = managedInstructionTarget(body.kind, body.directory || "");
        const backupID = writeManagedFile(body.kind, target, body.content);
        return json(response, 200, { saved: true, backupID, snapshot: instructionSnapshot(body.directory || "") });
      } catch (saveError) { return endpointError(response, saveError); }
    });
    return true;
  }
  if (pathname === "/workspace/instructions/undo" && request.method === "POST") {
    readJsonBody(request, (error, body) => {
      if (error) return endpointError(response, error);
      try {
        const target = managedInstructionTarget(body.kind, body.directory || "");
        const entry = readInstructionJournal().find((item) => item.kind === body.kind && item.target === target && fs.existsSync(item.backup));
        if (!entry) throw new Error("There is no earlier saved version for this instruction yet.");
        backupManagedFile(`${body.kind}-before-undo`, target);
        fs.mkdirSync(path.dirname(target), { recursive: true });
        fs.copyFileSync(entry.backup, target);
        return json(response, 200, { restored: true, snapshot: instructionSnapshot(body.directory || "") });
      } catch (restoreError) { return endpointError(response, restoreError); }
    });
    return true;
  }
  if (pathname === "/workspace/skills/save" && request.method === "POST") {
    readJsonBody(request, (error, body) => {
      if (error) return endpointError(response, error);
      try {
        const content = safeInstructionContent(body.content);
        validateSkill(String(body.id || ""), content);
        const root = skillRoot(body.scope, body.directory || "");
        const folder = path.win32.join(root, body.id);
        if (fs.existsSync(folder) && fs.lstatSync(folder).isSymbolicLink()) throw new Error("Linked skill folders cannot be edited here.");
        const filename = path.win32.join(folder, "SKILL.md");
        const backupID = writeManagedFile(`skill-${body.scope}-${body.id}`, filename, content);
        return json(response, 200, { saved: true, backupID, snapshot: instructionSnapshot(body.directory || "") });
      } catch (saveError) { return endpointError(response, saveError); }
    });
    return true;
  }
  if (pathname === "/workspace/skills/inspect-link" && request.method === "POST") {
    readJsonBody(request, (error, body) => {
      if (error) return endpointError(response, error);
      readTrustedSkillLink(body.url, (readError, skill) => {
        if (readError) return endpointError(response, readError);
        return json(response, 200, { inspected: true, skill });
      });
    });
    return true;
  }
  if (pathname === "/workspace/skills/archive" && request.method === "POST") {
    readJsonBody(request, (error, body) => {
      if (error) return endpointError(response, error);
      try {
        const destination = archiveSkill(body.scope, String(body.id || ""), body.directory || "");
        return json(response, 200, { archived: true, recoverable: true, destination, snapshot: instructionSnapshot(body.directory || "") });
      } catch (archiveError) { return endpointError(response, archiveError); }
    });
    return true;
  }
  if (pathname === "/workspace/blender-health" && request.method === "GET") {
    blenderHealth((status) => json(response, 200, status));
    return true;
  }
  if (pathname === "/workspace/local-model/prepare" && request.method === "POST") {
    prepareLocalBonsai((error, status) => error ? endpointError(response, error) : json(response, 200, status));
    return true;
  }
  if (pathname === "/workspace/agent-board" && request.method === "GET") {
    return json(response, 200, readAgentBoard());
  }
  if (pathname === "/workspace/agent-board" && request.method === "POST") {
    readJsonBody(request, (error, body) => {
      if (error) return endpointError(response, error);
      try { return json(response, 200, writeAgentBoard(body)); }
      catch (saveError) { return endpointError(response, saveError); }
    });
    return true;
  }
  if (pathname === "/workspace/agent-board/history" && request.method === "GET") {
    try { return json(response, 200, { boards: readAgentBoardHistory() }); }
    catch (historyError) { return endpointError(response, historyError); }
  }
  if (pathname === "/workspace/agent-board/history/restore" && request.method === "POST") {
    readJsonBody(request, (error, body) => {
      if (error) return endpointError(response, error);
      try { return json(response, 200, writeAgentBoard(readAgentBoardFromHistory(body.id))); }
      catch (restoreError) { return endpointError(response, restoreError); }
    });
    return true;
  }
  if (pathname === "/workspace/agent-board/history" && request.method === "DELETE") {
    try { return json(response, 200, deleteAgentBoardFromHistory(requestUrl.searchParams.get("id"))); }
    catch (deleteError) { return endpointError(response, deleteError); }
  }
  if (pathname === "/workspace/vscode" && request.method === "GET") {
    const runtime = vsCodeRuntimeInfo();
    return json(response, 200, { available: runtime.available, remote: runtime.remote, companionAvailable: runtime.companionAvailable });
  }
  if (pathname === "/workspace/vscode/open" && request.method === "POST") {
    readJsonBody(request, (error, body) => {
      if (error) return endpointError(response, error);
      try { return json(response, 202, openInVsCode(body)); }
      catch (openError) { return endpointError(response, openError); }
    });
    return true;
  }
  if (pathname === "/workspace/vscode/install-companion" && request.method === "POST") {
    try { return json(response, 202, installVsCodeCompanion()); }
    catch (installError) { return endpointError(response, installError); }
  }
  if (pathname === "/workspace/browser-mode" && request.method === "GET") {
    const runtime = browserRuntimeInfo();
    return json(response, 200, { available: runtime.available, visible: runtime.visible, visibilityAware: runtime.visibilityAware, repairing: runtime.available && !runtime.visibilityAware, restarting: false });
  }
  if (pathname === "/workspace/browser-mode" && request.method === "POST") {
    readJsonBody(request, (error, body) => {
      if (error) return endpointError(response, error);
      try {
        let runtime = browserRuntimeInfo();
        if (!runtime.available) return json(response, 404, { error: "The Playwright Brave bridge is not installed yet. Run the Seneschal installer first." });
        if (typeof body.visible !== "boolean") throw new Error("Browser visibility must be true or false.");
        runtime = ensureVisibilityAwareBrowserLauncher(runtime);
        fs.mkdirSync(path.dirname(runtime.flag), { recursive: true });
        if (body.visible) fs.writeFileSync(runtime.flag, "visible\n", "utf8");
        else if (fs.existsSync(runtime.flag)) fs.unlinkSync(runtime.flag);
        restartPlaywrightBridge(body.directory || launchDirectory, (restartError, restarted = false) => {
          if (restartError) return endpointError(response, restartError);
          return json(response, 200, { available: true, visible: body.visible, visibilityAware: true, repairing: false, restarting: false, restarted, takesEffect: "next-browser-action" });
        });
      } catch (modeError) { return endpointError(response, modeError); }
    });
    return true;
  }
  if (pathname === "/workspace/browser-focus" && request.method === "POST") {
    const runtime = browserRuntimeInfo();
    if (!runtime.available || !runtime.visible) return json(response, 409, { error: "Visible browser mode is not enabled." });
    focusVisibleBrowser((error) => {
      if (error) return json(response, 404, { error: "The Playwright browser window has not appeared yet." });
      return json(response, 200, { focused: true });
    });
    return true;
  }
  if (pathname === "/workspace/blender/open" && request.method === "POST") {
    if (!blenderExecutable || !fs.existsSync(blenderExecutable)) return json(response, 404, { error: "Blender was not found. Set its path in data/settings.json." });
    const child = spawn(blenderExecutable, [], { detached: true, stdio: "ignore", windowsHide: false });
    child.unref();
    return json(response, 202, { opening: true, bridgePort: blenderPort });
  }
  if (pathname === "/workspace/usage" && request.method === "GET") {
    usageEstimate((usage) => json(response, 200, usage));
    return true;
  }
  if (pathname === "/workspace/backup" || pathname === "/workspace/backup/status") {
    try {
      localPreferenceBoundary(request, publicPort);
      if (pathname === "/workspace/backup/status" && request.method === "GET") return json(response, 200, backups.status());
      if (pathname === "/workspace/backup" && request.method === "POST") {
        void backups.start().catch(() => {});
        return json(response, 202, { phase: 'running', message: 'Creating and verifying a private history backup…' });
      }
      return json(response, 405, { error: 'Unsupported backup operation.' });
    } catch { return json(response, 409, { error: 'Manage backups from Seneschal on this PC. Backup status could not be read safely.' }); }
  }
  return false;
}

function scheduleWeeklyBackup() {
  void backups.weekly().catch(() => console.warn('Automatic backup did not complete. Check Backup status in Settings.'));
}

function listenWithRetry(server, port, label) {
  let retries = 0;
  server.on("error", (error) => {
    if (error.code === "EADDRINUSE" && retries < 40 && !shuttingDown) {
      retries += 1;
      console.log(`${label} port ${port} is busy; retrying (${retries}/40).`);
      setTimeout(() => server.listen(port, host), 250);
      return;
    }
    console.error(error.code === "EADDRINUSE" ? `${label} port ${port} remained busy.` : error.message);
    shutdown(1);
  });
  server.listen(port, host);
}

function startCustomProxy() {
  proxy = http.createServer((request, response) => {
    const pathname = new URL(request.url, `http://${request.headers.host || `${host}:${publicPort}`}`).pathname;
    if (pathname === "/workspace-health") {
      const probe = net.createConnection({ host, port: upstreamPort });
      let settled = false;
      const finish = (engine) => {
        if (settled) return;
        settled = true;
        probe.destroy();
        return json(response, engine ? 200 : 503, { healthy: engine, interface: "atelier", engine, upstream: upstreamPort, classic: classicPort, testedOpenCodeVersion });
      };
      probe.setTimeout(1200);
      probe.once("connect", () => finish(true));
      probe.once("timeout", () => finish(false));
      probe.once("error", () => finish(false));
      return;
    }
    if (authorizeFromQuery(request, response)) return;
    if (!isAuthorized(request)) return rejectUnauthorized(response);
    if (pathname === "/classic") {
      response.writeHead(302, { ...securityHeaders, location: `http://${host}:${classicPort}/?access=${workspaceToken}` });
      return response.end();
    }
    if (handleWorkspaceEndpoint(request, response, pathname)) return;
    if (pathname.startsWith("/api")) return proxyRequest(request, response, true);
    if (serveStatic(request, response)) return;
    response.writeHead(404, { ...securityHeaders, "content-type": "text/plain; charset=utf-8" });
    response.end("Not found");
  });
  proxy.on("upgrade", (request, socket, head) => {
    if (!isAuthorized(request)) return socket.destroy();
    proxyUpgrade(request, socket, head, true);
  });
  proxy.once("listening", () => {
    void agenttrailMap.start();
    void (async()=>{
      await activityStartup.run();
      // One-time user-approved start of an already-installed local history
      // service. No package download and no change to the startup preference.
      const requestFile=path.join(dataDirectory,'project-desk-start-history-once.txt');
      try{if(fs.existsSync(requestFile)&&fs.readFileSync(requestFile,'utf8').trim()==='start-existing-local-history'){
        fs.renameSync(requestFile,requestFile+'.used');
        await activity.start({allowInstall:false});
      }}catch{}
      await projectDeskUsage.refresh();
    })();
    projectDeskUsageTimer=setInterval(()=>void projectDeskUsage.refresh(),120000);
    startClassicProxy();
    openWorkspace();
  });
  listenWithRetry(proxy, publicPort, "Workspace");
}

function startClassicProxy() {
  classicProxy = http.createServer((request, response) => {
    if (authorizeFromQuery(request, response)) return;
    if (!isAuthorized(request)) return rejectUnauthorized(response);
    proxyRequest(request, response, false);
  });
  classicProxy.on("upgrade", (request, socket, head) => {
    if (!isAuthorized(request)) return socket.destroy();
    proxyUpgrade(request, socket, head, false);
  });
  listenWithRetry(classicProxy, classicPort, "Classic OpenCode");
}

function focusWorkspaceWindow() {
  if (process.platform !== 'win32') return Promise.resolve(false);
  const helper = path.join(installDirectory, 'scripts', 'focus-workspace-window.ps1');
  if (!fs.existsSync(helper)) return Promise.resolve(false);
  return new Promise(resolve => {
    let child, timer;
    const finish = focused => { clearTimeout(timer); resolve(focused); };
    try {
      const powershell = path.join(process.env.SystemRoot || 'C:\\Windows', 'System32', 'WindowsPowerShell', 'v1.0', 'powershell.exe');
      child = spawn(powershell, ['-NoProfile', '-NonInteractive', '-STA', '-ExecutionPolicy', 'Bypass', '-File', helper, '-Port', String(publicPort)], { windowsHide: true, stdio: 'ignore' });
      child.once('error', () => finish(false));
      child.once('exit', code => finish(code === 0));
      timer = setTimeout(() => {
        try { child.kill(); } catch { /* The helper may already have exited. */ }
        finish(false);
      }, 5500);
      timer.unref();
    } catch { finish(false); }
  });
}

function launchWorkspaceBrowser(intent = 'workspace', { companion = false, reuse = true } = {}) {
  // Only fixed navigation destinations; the existing local authorization
  // redirect preserves the fragment for the browser to consume. No native
  // data is placed in the URL, nor is there any automatic decision or Talk.
  const fragment = intent === 'voice' ? '#companion=voice' : intent === 'approvals' ? '#companion=approvals' : '';
  if (!fragment && intent !== 'workspace') return Promise.resolve(false);
  if (companion && intent === 'workspace' && reuse) {
    return focusWorkspaceWindow().then(focused => focused || launchWorkspaceBrowser(intent, { companion, reuse: false }));
  }
  const url = `http://${host}:${publicPort}/?access=${workspaceToken}${fragment}`;
  const braveCandidates = [
    "C:\\Program Files\\BraveSoftware\\Brave-Browser\\Application\\brave.exe",
    "C:\\Program Files (x86)\\BraveSoftware\\Brave-Browser\\Application\\brave.exe",
    path.join(process.env.LOCALAPPDATA || "", "BraveSoftware", "Brave-Browser", "Application", "brave.exe")
  ];
  const brave = braveCandidates.find((candidate) => candidate && fs.existsSync(candidate));
  return new Promise(resolve => {
    let timer, settled = false;
    const complete = dispatched => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      if (!dispatched) console.warn('Could not dispatch the Seneschal workspace launch.');
      resolve(dispatched);
    };
    try {
      // When no existing workspace was found, open a visible browser window.
      // Voice and review shortcuts also use this path to deliver their fragment.
      const opener = brave
        ? spawn(brave, companion ? ['--new-window', url] : [url], { detached: true, stdio: "ignore", windowsHide: !companion })
        : spawn("cmd.exe", ["/d", "/s", "/c", "start", "", url], { detached: true, stdio: "ignore", windowsHide: true });
      opener.once('error', () => complete(false));
      // A child spawn confirms only that the launch request was dispatched;
      // it cannot establish that the workspace has focus or finished loading.
      // For a companion request through the shell, also require `start` to
      // report success; merely starting the intermediary cmd is not enough.
      if (companion && !brave) opener.once('exit', code => complete(code === 0));
      else opener.once('spawn', () => complete(true));
      timer = setTimeout(() => complete(false), 3000);
      timer.unref();
      opener.unref();
    } catch { complete(false); }
  });
}

function openRunningWorkspace(attempt = 0) {
  const request = http.get({ hostname: host, port: publicPort, path: "/", timeout: 700 }, (response) => {
    response.resume();
    launchWorkspaceBrowser();
    setTimeout(() => process.exit(0), 80);
  });
  request.on("error", () => {
    if (attempt >= 120) {
      console.error("The existing Seneschal process did not become ready in time.");
      return process.exit(1);
    }
    setTimeout(() => openRunningWorkspace(attempt + 1), 250);
  });
  request.on("timeout", () => request.destroy());
}

function openWorkspace() {
  console.log(`Seneschal: http://${host}:${publicPort}/`);
  try { refreshVsCodeConnection(); }
  catch (error) { console.warn(`VS Code connection could not be refreshed: ${error.message}`); }
  scheduleWeeklyBackup();
  launchWorkspaceBrowser();
}

function startServers() {
  if (proxy || serversStarting) return;
  serversStarting = true;
  repairBrowserRuntime();
  startCustomProxy();
}

function shutdown(code = 0) {
  if (shuttingDown) return;
  shuttingDown = true;
  clearInterval(projectDeskUsageTimer);
  taskReferenceScope?.dispose?.();
  unattendedDocuments?.dispose();
  agenttrailMap.dispose();
  desktopCompanion.dispose();
  phoneAccess.dispose();
  proxy?.close();
  classicProxy?.close();
  if (upstream && !upstream.killed) upstream.kill();
  if (bonsaiRuntime && !bonsaiRuntime.killed) bonsaiRuntime.kill();
  const deadline = setTimeout(() => process.exit(code), 6500);
  activity.dispose().finally(() => { clearTimeout(deadline); process.exit(code); });
}

process.on("SIGINT", () => shutdown(0));
process.on("SIGTERM", () => shutdown(0));

if (ownsInstanceLock) {
  ensureOpenCodeModelCatalog();
  checkUpstream((ready) => {
    if (ready) return startServers();
    startUpstream();
    waitForUpstream();
  });
}
