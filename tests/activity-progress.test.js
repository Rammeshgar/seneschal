'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { progress } = require('../app/activity.js');

test('plan only counts explicitly completed engine tasks and preserves other states', () => {
  const todos = progress.normalizePlan([{content:' Inspect evidence ',status:'completed'},{content:'Check result',status:'in_progress'},{content:'Open report',status:'pending'},{content:'Removed option',status:'cancelled'}, {content:'Unverified',status:'made_up'}, null,{content:' '}]);
  assert.deepEqual(todos.map(item => item.status), ['completed','in_progress','pending','cancelled','pending']);
  assert.equal(todos[0].content,'Inspect evidence');
  assert.equal(progress.progressLabel('busy',todos,true),'Working · 1/5 steps complete');
  assert.equal(progress.progressLabel('idle',todos,true),'Idle · 1/5 steps complete');
  assert.equal(progress.progressLabel(undefined,[],false),'No activity yet');
});

test('Sequential Thinking tool preserves status and step metadata, never raw thoughts', () => {
  const part = {tool:'sequential_thinking_sequential_thinking',state:{status:'running',input:{thought:'PRIVATE SAMPLE - NEVER DISPLAY',thoughtNumber:3,totalThoughts:5,isRevision:true,nextThoughtNeeded:true},output:'PRIVATE SAMPLE OUTPUT'}};
  assert.equal(progress.isSequential(part.tool),true);
  assert.equal(progress.isSequential('sequential-thinking_sequentialthinking'),true);
  assert.equal(progress.isSequential('bash'),false);
  assert.equal(progress.stepText(part),'Planning step 3 of 5 (estimated) · Reconsidering an earlier step · Further review requested');
  assert.doesNotMatch(progress.stepText(part),/PRIVATE SAMPLE/);
  assert.equal(progress.stepText({state:{input:{thoughtNumber:'3',totalThoughts:-1}}}),'Structured planning tool');
});
