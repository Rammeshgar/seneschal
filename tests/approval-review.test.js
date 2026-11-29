"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const review = require("../app/approval-review.js");
const session = { id: "ses_fixture", directory: "/fixture/working", projectDirectory: "/fixture/group", title: "Example project chat" };
const options = { session, project: "Example project", engineHealth: { healthy: true, version: "1.19.0" }, currentSessionID: "ses_fixture" };
const request = { id: "per_fixture", sessionID: "ses_fixture", permission: "edit", patterns: ["/fixture/working/README.md"], always: ["/fixture/working/README.md"], metadata: { description: "Document features" } };
test("known permission categories use only the reported permission type, never guessed command consequences", () => {
  for (const [permission, kind, title] of [
    ["read","read","Read files"], ["grep","read","Search file contents"], ["edit","change","Modify files"],
    ["apply_patch","change","Apply file changes"], ["bash","command","Run a command"],
    ["shell","command","Run a command"], ["webfetch","network","Access a web address"],
    ["playwright_browser_click","external","Use the browser"], ["blender_render","change","Use Blender"],
    ["delete","delete","Delete data"], ["custom","unknown","Other tool action"]
  ]) {
    const described = review.describe({ ...request, permission }, options);
    assert.equal(described.kind, kind); assert.equal(described.title.en, title);
  }
  assert.equal(review.describe({ ...request, permission: "bash", metadata: { command: "printf fixture" } }, options).kind, "command");
  assert.equal(review.describe({ title: "Delete" }, options).kind, "unknown", "engine title is not verified type");
});
test("technical data, project and stated purpose are safely represented rather than invented", () => {
  const permission = { ...request, patterns: ["<fixture>", "/fixture/second"], metadata: { description: "Example <claimed> purpose" } };
  const model = review.describe(permission, options);
  const html = review.render(model);
  assert.equal(model.values.project.text, "Example project");
  assert.equal(model.values.session.text, "Example project chat");
  assert.equal(model.values.directory.text, "/fixture/working");
  assert.match(html, /Stated purpose · unverified/);
  assert.match(html, /Example &lt;claimed&gt; purpose/);
  assert.match(html, /&lt;fixture&gt;/);
  assert.doesNotMatch(html, /<fixture>|<claimed>/);
  assert.equal(review.describe({ ...request, sessionID: "ses_other" }, options).other, true);
});
test("remembered approval requires exact confirmed V1 engine, actual request directory and unaltered patterns", () => {
  const model = review.describe(request, options);
  assert.equal(model.scope.directory, "/fixture/working");
  assert.notEqual(model.scope.directory, session.projectDirectory);
  assert.deepEqual(model.scope.patterns, ["/fixture/working/README.md"]);
  assert.match(review.render(model), /other conversations using that directory/);
  assert.match(review.render(model), /until OpenCode restarts/);
  assert.match(review.render(model), /Confirm remembered approval/);
  assert.equal(review.describe(request, { ...options, engineHealth: { healthy: true, version: "1.18.21" } }).scope.version, "1.18.21");
  assert.equal(review.describe(request, { ...options, engineHealth: { healthy: true, version: "1.19.5" } }).scope, null);
  assert.equal(review.describe(request, { ...options, engineHealth: { healthy: false, version: "1.19.0" } }).scope, null);
  assert.equal(review.describe(request, { ...options, session: undefined }).scope, null);
  for (const always of [undefined, [], "*", ["*".repeat(1025)], ["Bearer sample-value"], ["sample\u202Epath"], [42]]) {
    assert.equal(review.describe({ ...request, always }, options).scope, null);
  }
  assert.equal(review.describe({ ...request, always: ["*"] }, options).scope.broad, true);
  assert.match(review.render(review.describe({ ...request, always: ["*"] }, options)), /Broad scope/);
});
test("missing fields, display truncation, localizable copy and decision states remain honest", () => {
  let model = review.describe({ id: "per_unknown" });
  let html = review.render(model);
  assert.match(html, /Effects unknown/);
  assert.match(html, /No purpose provided/);
  assert.match(html, /Remembering is unavailable/);
  assert.doesNotMatch(html, /data-reply="always"/);
  const long = "a".repeat(1201);
  model = review.describe({ ...request, patterns: ["password=fixture-secret", long] }, options);
  html = review.render(model);
  assert.doesNotMatch(html, /fixture-secret/);
  assert.match(html, /Some reported values were shortened or hidden/);
  assert.match(html, /password=\[hidden\]/);
  assert.match(review.render(model, { lang: "fa" }), /فقط این بار/);
  assert.match(review.render(model, { action: { status: "uncertain" } }), /data-check-permission/);
  assert.match(review.render(model, { action: { status: "pending" } }), /aria-busy="true"/);
  assert.equal((review.render(model, { remembering: true }).match(/data-reply="(?:once|reject|always)"[^>]* disabled/g) || []).length, 3);
});
