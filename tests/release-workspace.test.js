"use strict";
const { test } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const root = path.resolve(__dirname, "..");

test("release contains the current workspace, Creator, guide and setup together", () => {
  const html = fs.readFileSync(path.join(root, "app/index.html"), "utf8");
  const server = fs.readFileSync(path.join(root, "server.js"), "utf8");
  for (const file of ["creator.js", "creator.css", "extensions-schema.js", "workspace-layout.js", "workspace-layout.css", "workspace-controls.js", "workspace-controls.css", "appearance.js", "guide.js"]) {
    assert.ok(fs.statSync(path.join(root, "app", file)).size > 0, file);
    assert.ok(html.includes("/workspace/" + file), "HTML loads " + file);
    assert.ok(server.includes("/workspace/" + file), "Server serves " + file);
  }
  for (const id of ["creatorOpen", "homeCreator", "homeMemory", "homeMemoryStatus", "homeManageAccess", "workspaceCreator", "creatorDialog", "creatorManage", "settingsUpdatesButton"]) assert.ok(html.includes('id="' + id + '"'), id);
  const home = html.match(/<section class="home-workbench"[^>]*>[\s\S]*?<\/section>/)?.[0];
  assert.ok(home, 'homepage actions present');
  assert.equal((home.match(/<button\b/g) || []).length, 3, 'homepage has exactly three distinct destinations');
  for (const id of ['homeCreateFeature','homeManageFeatures','workspaceCreateFeature','workspaceManageFeatures']) assert.ok(!html.includes('id="' + id + '"'), 'retired duplicate action '+id);
  for (const file of ["scripts/extensions-manager.cjs", "scripts/opencode-location.cjs", "scripts/setup-prerequisites.ps1", "scripts/local-settings.cjs", "install.cmd", "install.ps1"]) assert.ok(fs.existsSync(path.join(root, file)), file);
});
