const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const app = fs.readFileSync(path.join(__dirname, '../app/app.js'), 'utf8');
const helper = app.slice(app.indexOf('  function configuredApprovalEntry('), app.indexOf('  function renderInspector()'));
const configuredEntry = vm.runInNewContext(helper + '\nconfiguredApprovalEntry', Object.create(null));
const readiness = vm.runInNewContext(helper + '\nreportedApprovalReadiness', Object.create(null));

test('permission display describes entries without interpreting engine approval decisions', () => {
  assert.equal(configuredEntry({ permission: { read: { '*': 'ask' } } }, 'build', 'read'), 'Pattern rules');
  assert.equal(configuredEntry({ permission: { read: { '*': 'deny' } } }, 'build', 'read'), 'Pattern rules');
  assert.equal(configuredEntry({ permission: { edit: 'ask' }, agent: { build: { permission: { edit: 'allow' } } } }, 'build', 'edit'), 'allow');
  assert.equal(configuredEntry({ permission: 'allow' }, 'build', 'edit'), 'Unknown');
  assert.equal(configuredEntry({ permission: ['allow'] }, 'build', 'edit'), 'Unknown');
  assert.equal(configuredEntry({ permission: { bash: 'allow' }, agent: { build: { permission: 'deny' } } }, 'build', 'bash'), 'Unknown');
  assert.equal(configuredEntry({ permission: { '*': 'allow' } }, 'build', 'bash'), 'Unknown');
});

test('approval settings distinguish saved global presets from reports and require engine restart', () => {
  const html = fs.readFileSync(path.join(__dirname, '../app/index.html'), 'utf8');
  const dialog = html.slice(html.indexOf('id="approvalDialog"'), html.indexOf('id="chatGPTDialog"'));
  assert.match(dialog, /Trusted Build \(global\)/);
  assert.match(dialog, /not unrestricted access/);
  assert.match(dialog, /Reloading or closing a browser alone does not activate the new policy/);
  assert.match(dialog, /id="approvalSavedStatus"/);
  assert.match(dialog, /id="approvalEngineStatus"/);
  assert.match(dialog, /id="approvalRecheckButton"/);
  assert.match(dialog, /id="approvalWorkingFolder"/);
  assert.match(dialog, /id="approvalEngineExternal"/);
  const submit = app.slice(app.indexOf('  async function saveApprovalSettings('), app.indexOf('  function commandCatalog()'));
  assert.match(submit, /workspace\("\/workspace\/approval-policy"/);
  assert.doesNotMatch(submit, /replyPermission|\/permission\/|restart-seneschal/);
});

test('read-only readiness distinguishes a trusted mismatch, other roles and reported entries without granting access', () => {
  const mismatch=readiness('trusted','build','ask','ask');
  assert.equal(mismatch.level,'warning');assert.match(mismatch.message,/differs/);
  assert.equal(readiness('trusted','build','Pattern rules','allow').level,'warning');
  assert.equal(readiness('trusted','plan','allow','allow').level,'warning');
  const report=readiness('trusted','build','allow','allow');
  assert.equal(report.level,'reported');assert.match(report.message,/still require approval/);
  assert.equal(readiness('recommended','build','ask','ask').level,'warning');
  const check=app.slice(app.indexOf('  async function checkApprovalEngineReport('),app.indexOf('  async function saveApprovalSettings('));
  assert.match(check,/api\('\/config',\{directory,signal:/);
  assert.doesNotMatch(check,/method:\s*["']POST|replyPermission|\/permission\//);
});
