'use strict';

// Optional Windows-only real cross-boundary fixture. The real WPF producer
// and Node lease consumer run against a unique fixture directory and an inert
// launcher callback. A UI Automation invoke targets the exact fixture child;
// there is no real browser, network, conversation, or global pointer action.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { spawn, execFileSync } = require('node:child_process');
const { createDesktopCompanion } = require('../scripts/desktop-companion.cjs');

const root = path.join(__dirname, '..');
const scratch = path.join(root, '.test-temp');
const sleep = ms => new Promise(resolve => setTimeout(resolve, ms));
const ps = path.join(process.env.SystemRoot || 'C:\\Windows', 'System32', 'WindowsPowerShell', 'v1.0', 'powershell.exe');

function nativeElement(child, label, invoke = false) {
  const command = `
    $ErrorActionPreference='Stop'; Add-Type -AssemblyName UIAutomationClient,UIAutomationTypes
    $a=[Windows.Automation.AutomationElement]
    $p=[Windows.Automation.PropertyCondition]::new($a::ProcessIdProperty,[int]${child.pid})
    $n=[Windows.Automation.PropertyCondition]::new($a::NameProperty,'Seneschal Desktop Companion')
    $w=$a::RootElement.FindFirst([Windows.Automation.TreeScope]::Children,[Windows.Automation.AndCondition]::new($p,$n))
    if ($null -eq $w) { throw 'Fixture accessibility window not found' }
    $item=$w.FindFirst([Windows.Automation.TreeScope]::Descendants,[Windows.Automation.PropertyCondition]::new($a::NameProperty,'${label.replace(/'/g,"''")}'))
    if ($null -eq $item) { $false | ConvertTo-Json -Compress; exit }
    if (${invoke?'$true':'$false'}) { $item.GetCurrentPattern([Windows.Automation.InvokePattern]::Pattern).Invoke() }
    $true | ConvertTo-Json -Compress
  `;
  return JSON.parse(execFileSync(ps,['-NoProfile','-NonInteractive','-STA','-Command',command],{ encoding:'utf8', windowsHide:true, timeout:20000 })) === true;
}

async function main() {
  assert.equal(process.platform, 'win32');
  const scratchDirectory = fs.mkdtempSync(path.join(scratch, 'desktop-handoff-native-'));
  let child, childLease, exit, errors = '';
  const calls = [];
  const directTalk = process.argv.includes('--direct-talk');
  const controller = createDesktopCompanion({
    root, dataDirectory: scratchDirectory,
    directTalk,
    openWorkspace(intent) { calls.push(intent); return Promise.resolve(true); },
    launch(executable, args, options) {
      childLease = args[args.indexOf('-LeaseDirectory') + 1];
      assert.equal(path.dirname(childLease), scratchDirectory, 'fixture lease is owned by this test');
      child = spawn(executable, args, { ...options, stdio: ['ignore', 'pipe', 'pipe'] });
      exit = new Promise(resolve => child.once('exit', resolve));
      child.stderr.on('data', data => { errors += data.toString(); });
      return child;
    }
  });
  try {
    assert.equal((await controller.act({action:'start',state:'idle',workspaceFocused:false,clientId:'handoffFixture01'})).active,true);
    for (let i=0;i<30;i++) {
      if ((await controller.act({action:'status'})).visible===true) break;
      await sleep(100);
    }
    assert.equal((await controller.act({action:'status'})).visible,true, 'fixture window must be visible');
    if (directTalk) {
      // No eligible browser context exists on purpose. The production Talk
      // click must reach the real host, without opening a browser or touching
      // audio hardware before the host authorizes this exact turn.
      assert.equal(nativeElement(child,'Talk'),true);
      assert.equal(nativeElement(child,'Talk',true),true);
      const stateFile=path.join(childLease,'talk-state.json');
      let state;
      for(let i=0;i<70;i++) {
        try {state=JSON.parse(fs.readFileSync(stateFile,'utf8'));} catch {}
        if(state?.stage==='error')break;
        await sleep(100);
      }
      assert.equal(state?.version,1);
      assert.match(state?.id||'',/^[a-f0-9]{32}$/);
      assert.equal(state.stage,'error');
      assert.match(state.message,/conversation and model/);
      await sleep(500);
      assert.equal(nativeElement(child,state.message),true);
      assert.deepEqual(calls,[],'direct Talk must never launch a browser');
      assert.equal(fs.existsSync(path.join(childLease,'navigation.json')),false);
      assert.equal(fs.readdirSync(childLease).some(name=>/^(?:talk-[a-f0-9]{32}-input\.wav)$/.test(name)),false);
      console.log(JSON.stringify({nativeDirectTalk:true,browserLaunches:0,waitingForContext:true}));
      return;
    }
    assert.equal(nativeElement(child,'Open Seneschal'),true);
    const clickedAt=Date.now();
    assert.equal(nativeElement(child,'Open Seneschal',true),true);
    const file=path.join(childLease,'navigation-result.json');
    let response;
    for(let i=0;i<70;i++) {
      try { response=JSON.parse(fs.readFileSync(file,'utf8')); } catch {}
      if(response?.issuedAt>=clickedAt)break;
      await sleep(100);
    }
    assert.deepEqual(calls,['workspace'],'real native navigation click reaches the actual Node controller once');
    assert.deepEqual(Object.keys(response||{}).sort(),['intent','issuedAt','status','version']);
    assert.equal(response.version,1);
    assert.equal(response.intent,'workspace');
    assert.equal(response.status,'requested');
    assert.ok(response.issuedAt>=clickedAt&&response.issuedAt<=Date.now());
    await sleep(400);
    assert.equal(nativeElement(child,'Browser requested. Check your window.'),true,'real native helper displays the matching result');
    assert.deepEqual(calls,['workspace']);
    console.log(JSON.stringify({nativeHandoff:true,callbackCount:calls.length,intent:response.intent,status:response.status}));
  } finally {
    controller.dispose();
    if(child&&child.exitCode===null&&exit)await Promise.race([exit,sleep(5000)]);
    if(errors) console.error(errors);
    try {fs.rmdirSync(scratchDirectory);}catch{}
  }
}

main().catch(error=>{console.error(error);process.exitCode=1;});
