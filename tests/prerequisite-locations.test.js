const { test } = require('node:test');
const assert = require('node:assert/strict');
const { openCodeCommand } = require('../scripts/opencode-location.cjs');

test('legacy installations continue resolving OpenCode through PATH', () => {
  assert.equal(openCodeCommand(undefined), 'opencode');
});

test('manual Linux executable preserves literal spaces and apostrophes', () => {
  assert.equal(openCodeCommand("/opt/John's tools/opencode"), "'/opt/John'\\''s tools/opencode'");
  assert.throws(() => openCodeCommand('C:\\Tools\\opencode.exe'), /Invalid configured/);
  assert.throws(() => openCodeCommand('/opt/opencode/bin'), /Invalid configured/);
});
