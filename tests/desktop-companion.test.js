'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { EventEmitter } = require('node:events');
const { createDesktopCompanion, parseCommand, states } = require('../scripts/desktop-companion.cjs');
const { allowedRoute } = require('../scripts/private-access-policy.cjs');
const { localPreferenceBoundary } = require('../scripts/activity-server');
const root = path.join(__dirname, '..');

test('only fixed, sanitized local display data is accepted', () => {
  for (const state of states) assert.deepEqual(parseCommand({action:'start',state}), {action:'start',state,motion:true,language:'en',style:'expressive'});
  for (const value of [null, [], {}, {action:'launch'}, {action:'start',state:'arbitrary conversation'}, {action:'update',state:'idle',text:'chat'}, {action:'update',state:'idle',token:'secret'}, {action:'update',state:'idle',motion:'true'}, {action:'update',state:'idle',language:'unknown'}, {action:'update',state:'idle',style:'arbitrary'}, {action:'stop',state:'idle'}, {action:'status',path:'any'}]) assert.throws(() => parseCommand(value));
  assert.deepEqual(parseCommand({action:'update',state:'awaiting-answer',motion:false,language:'fa',style:'minimal'}), {action:'update',state:'awaiting-answer',motion:false,language:'fa',style:'minimal'});
  for (const state of ['reading','researching','building','planning']) assert.equal(parseCommand({action:'update',state,style:'professional'}).style,'professional');
  const clientId='abc1234567890def';
  assert.deepEqual(parseCommand({action:'resume',state:'working',workspaceFocused:true,clientId,focusVersion:42}),{action:'resume',state:'working',motion:true,language:'en',style:'expressive',workspaceFocused:true,clientId,focusVersion:42});
  for (const focus of [{workspaceFocused:'true'},{workspaceFocused:true,clientId:'../unsafe'},{clientId},{workspaceFocused:true,focusVersion:1},{workspaceFocused:true,clientId,focusVersion:-1},{workspaceFocused:true,clientId,focusVersion:1.5},{workspaceFocused:true,clientId,focusVersion:Number.MAX_SAFE_INTEGER+1},{workspaceFocused:true,clientId:'a'.repeat(65)}]) assert.throws(()=>parseCommand({action:'update',state:'working',...focus}));
  assert.throws(()=>parseCommand({action:'status',workspaceFocused:true}));
});

test('remote allowlist denies the native control, and the host requires exact same-origin local JSON', () => {
  for (const verb of ['GET','POST','PUT','DELETE']) assert.equal(allowedRoute(verb, '/workspace/desktop-companion'), false);
  const request = {method:'POST',headers:{host:'127.0.0.1:4196',origin:'http://127.0.0.1:4196','content-type':'application/json'},rawHeaders:[],socket:{remoteAddress:'127.0.0.1'}};
  assert.doesNotThrow(() => localPreferenceBoundary(request,4196));
  for (const headers of [{origin:undefined},{origin:'https://fixture.invalid'},{'tailscale-user-login':'fixture'},{'content-type':'text/plain'}]) assert.throws(() => localPreferenceBoundary({...request,headers:{...request.headers,...headers}},4196));
  const server = fs.readFileSync(path.join(root,'server.js'),'utf8');
  const route=server.slice(server.indexOf("if (pathname === '/workspace/desktop-companion')"),server.indexOf("if (pathname === '/workspace/project-desk/agenttrail')"));
  assert.match(route,/localPreferenceBoundary\(request, publicPort\)/);
  assert.match(route,/readMemoryJson\(request, 2048\)/);
  assert.match(route,/request.method !== 'POST'/);
});

function fixture(t, {ready=true}={}) {
  const folder=fs.mkdtempSync(path.join(os.tmpdir(),'companion-unit-'));
  const assets=path.join(folder,'assets'); fs.mkdirSync(assets);
  const locations={script:path.join(folder,'helper.ps1'),assets,executable:path.join(folder,'powershell.exe')};
  for (const file of [locations.script,locations.executable,path.join(assets,'manifest.json')]) fs.writeFileSync(file,'fixture');
  const launches=[];
  let timeOffset=0;
  const controllers=[];
  const visibility=(directory,visible,issuedAt=Date.now())=>fs.writeFileSync(path.join(directory,'visibility.json'),JSON.stringify({version:1,visible,issuedAt}));
  const makeChild=(exe,args,options)=>{
    const child=new EventEmitter(); child.killed=false; child.exitCode=null;
    child.kill=()=>{child.killed=true;child.exitCode=0;child.emit('exit',0);};
    const directory=args[args.indexOf('-LeaseDirectory')+1];
    launches.push({exe,args,options,directory,child});
    if(ready) setTimeout(()=>{if(!child.killed&&child.exitCode==null){const snapshot=JSON.parse(fs.readFileSync(path.join(directory,'status.json')));visibility(directory,!snapshot.workspaceFocused);fs.writeFileSync(path.join(directory,'ready.txt'),'display-ready-v1');}},20);
    return child;
  };
  const restart=()=>{const controller=createDesktopCompanion({root:folder,dataDirectory:folder,locations,platform:'win32',launch:makeChild,startupTimeout:180,now:()=>Date.now()+timeOffset});controllers.push(controller);return controller;};
  const controller=restart();
  t.after(()=>{for(const current of controllers)current.dispose(); fs.rmSync(folder,{recursive:true,force:true});});
  return {controller,launches,folder,restart,visibility,advance(ms){timeOffset+=ms;}, preference:path.join(folder,'desktop-companion-preference.json'), snapshot:()=>JSON.parse(fs.readFileSync(path.join(launches.at(-1).directory,'status.json')))};
}

const off = {supported:true,active:false,enabled:false,restorePending:false,visible:null};
const running = visible=>({supported:true,active:true,enabled:true,restorePending:false,visible});
const unavailable = {supported:true,active:false,enabled:true,restorePending:false,visible:null};
const pendingRestore = {supported:true,active:false,enabled:true,restorePending:true,visible:null};

test('only a current bounded speech envelope accompanies the speaking state', async t => {
  const f = fixture(t), mouth = { startedAt: Date.now(), levels: '0c50' };
  assert.throws(() => parseCommand({ action: 'update', state: 'idle', mouth }));
  for (const invalid of [{ ...mouth, levels: 'b'.repeat(1201) }, { ...mouth, levels: 'not speech' }, { ...mouth, text: 'reply' }, { ...mouth, startedAt: Infinity }]) {
    assert.throws(() => parseCommand({ action: 'update', state: 'speaking', mouth: invalid }));
  }
  await f.controller.act({ action: 'start', state: 'speaking', mouth });
  assert.deepEqual(f.snapshot().mouth, mouth);
  f.advance(3000);
  await f.controller.act({ action: 'update', state: 'speaking', mouth });
  assert.equal(f.snapshot().mouth, undefined);
});

test('status/update do not start a helper; an explicit start waits for readiness, has no shell or session data, and updates one lease', async t => {
  const f=fixture(t);
  assert.deepEqual(await f.controller.act({action:'status'}),off);
  assert.deepEqual(await f.controller.act({action:'update',state:'working'}),off);
  assert.deepEqual(await f.controller.act({action:'resume',state:'working'}),off,'no saved opt-in must not silently launch');
  assert.equal(f.launches.length,0);
  const opening=f.controller.act({action:'start',state:'working'});
  assert.deepEqual(await f.controller.act({action:'status'}),unavailable,'native readiness must precede UI active flag');
  const second=f.controller.act({action:'start',state:'awaiting-approval',motion:false,language:'fa',style:'minimal'});
  assert.deepEqual(await opening,running(true));
  assert.deepEqual(await second,running(true));
  assert.equal(f.launches.length,1);
  const launch=f.launches[0],file=path.join(launch.directory,'status.json');
  assert.deepEqual(Object.keys(JSON.parse(fs.readFileSync(file))).sort(),['issuedAt','language','motion','state','style','version','workspaceFocused']);
  assert.equal(JSON.parse(fs.readFileSync(file)).state,'awaiting-approval');
  assert.equal(JSON.parse(fs.readFileSync(file)).motion,false);
  assert.equal(JSON.parse(fs.readFileSync(file)).style,'minimal');
  assert.equal(launch.options.shell,undefined);
  assert.equal(launch.options.windowsHide,true);
  assert.ok(!launch.args.join(' ').includes('awaiting-approval'));
  await f.controller.act({action:'update',state:'turn-ended'});
  assert.equal(JSON.parse(fs.readFileSync(file)).state,'turn-ended');
  assert.deepEqual(await f.controller.act({action:'stop'}),off);
  assert.equal(launch.child.killed,true);
  assert.equal(fs.existsSync(launch.directory),false);
});

test('native close is reflected without relaunch; timeout cleans the unique lease', async t => {
  const f=fixture(t); await f.controller.act({action:'start',state:'idle'});
  fs.writeFileSync(path.join(f.launches[0].directory,'closed.txt'),'user-closed-v1');
  f.launches[0].child.exitCode=0; f.launches[0].child.emit('exit',0);
  assert.deepEqual(await f.controller.act({action:'update',state:'working'}),off);
  assert.deepEqual(await f.controller.act({action:'resume',state:'working'}),off);
  assert.equal(fs.existsSync(f.preference),false);
  assert.equal(f.launches.length,1);
  const bad=fixture(t,{ready:false});
  await assert.rejects(bad.controller.act({action:'start',state:'idle'}),/could not open/);
  assert.equal(bad.launches[0].child.killed,true);
  assert.equal(fs.existsSync(bad.launches[0].directory),false);
  assert.deepEqual(await bad.controller.act({action:'status'}),unavailable);
  assert.deepEqual(await bad.controller.act({action:'resume',state:'idle'}),unavailable);
  assert.equal(bad.launches.length,1,'failed current-host launch is not retried automatically');
});

test('explicit enable survives only a host restart and one-shot resume; explicit disable is durable',async t=>{
  const f=fixture(t); await f.controller.act({action:'start',state:'working',workspaceFocused:true});
  const first=f.launches[0];
  assert.deepEqual(await f.controller.act({action:'status'}),running(false));
  assert.deepEqual(JSON.parse(fs.readFileSync(f.preference)),{version:1,enabled:true,lease:path.basename(first.directory)});
  f.controller.dispose();
  assert.equal(first.child.killed,true); assert.equal(fs.existsSync(first.directory),false);
  const restored=f.restart();
  assert.deepEqual(await restored.act({action:'status'}),pendingRestore);
  assert.deepEqual(await restored.act({action:'update',state:'working'}),pendingRestore);
  assert.equal(f.launches.length,1,'status and update cannot restore helper');
  const a=restored.act({action:'resume',state:'working',workspaceFocused:true});
  const b=restored.act({action:'resume',state:'idle',workspaceFocused:true});
  assert.deepEqual(await a,running(false)); assert.deepEqual(await b,running(false));
  assert.equal(f.launches.length,2,'only one restoration even with concurrent pages');
  assert.equal(f.snapshot().state,'idle');
  assert.deepEqual(await restored.act({action:'stop'}),off);
  assert.equal(fs.existsSync(f.preference),false);
  restored.dispose();
  const afterStop=f.restart();
  assert.deepEqual(await afterStop.act({action:'resume',state:'working'}),off);
  assert.equal(f.launches.length,2);
});

test('native close recorded before exit clears opt-in immediately and cannot be reopened by another page',async t=>{
  const f=fixture(t); await f.controller.act({action:'start',state:'working'});
  fs.writeFileSync(path.join(f.launches[0].directory,'closed.txt'),'user-closed-v1');
  assert.deepEqual(await f.controller.act({action:'status'}),off);
  assert.equal(f.launches[0].child.killed,true);
  assert.deepEqual(await f.controller.act({action:'resume',state:'working'}),off);
  assert.deepEqual(await f.restart().act({action:'resume',state:'working'}),off);
  assert.equal(f.launches.length,1);
});

test('an explicit close in a prior exact lease wins even if old host did not finish its exit callback',async t=>{
  const f=fixture(t); await f.controller.act({action:'start',state:'idle'});
  fs.writeFileSync(path.join(f.launches[0].directory,'closed.txt'),'user-closed-v1');
  const restarter=f.restart();
  assert.deepEqual(await restarter.act({action:'resume',state:'idle'}),off);
  assert.equal(f.launches.length,1); assert.equal(fs.existsSync(f.preference),false);
});

test('unexpected exit reports saved preference but does not restore in this host',async t=>{
  const f=fixture(t); await f.controller.act({action:'start',state:'idle'});
  const child=f.launches[0].child; child.exitCode=1; child.emit('exit',1);
  assert.deepEqual(await f.controller.act({action:'status'}),unavailable);
  assert.deepEqual(await f.controller.act({action:'resume',state:'working'}),unavailable);
  assert.deepEqual(await f.controller.act({action:'update',state:'idle'}),unavailable);
  assert.equal(f.launches.length,1);
  assert.deepEqual(await f.restart().act({action:'status'}),pendingRestore);
});

test('a known prior explicit choice may be seeded without adopting an old lease, but malformed preference never launches',async t=>{
  const f=fixture(t);
  fs.writeFileSync(f.preference,JSON.stringify({version:1,enabled:true,lease:'../outside'}));
  assert.deepEqual(await f.restart().act({action:'resume',state:'idle'}),off);
  fs.writeFileSync(f.preference,JSON.stringify({version:1,enabled:true,lease:null}));
  const restored=f.restart(); assert.deepEqual(await restored.act({action:'status'}),pendingRestore);
  assert.deepEqual(await restored.act({action:'resume',state:'idle',workspaceFocused:true}),running(false));
  assert.deepEqual(JSON.parse(fs.readFileSync(f.preference)),{version:1,enabled:true,lease:path.basename(f.launches[0].directory)});
});

test('foreground claim is per page; background updates and late focus records cannot reveal or hide twice',async t=>{
  const f=fixture(t), first='0123456789abcdef', second='fedcba9876543210';
  const display=(clientId,workspaceFocused,focusVersion,action='update')=>({action,state:'working',clientId,workspaceFocused,focusVersion});
  // A page departing before Start must not revive its obsolete focus claim.
  await f.controller.act(display(first,false,2));
  await f.controller.act(display(first,true,1,'start'));
  assert.equal(f.snapshot().workspaceFocused,false);
  await f.controller.act(display(first,true,3));
  assert.equal(f.snapshot().workspaceFocused,true);
  await f.controller.act(display(second,false,1));
  assert.equal(f.snapshot().workspaceFocused,true,'another tab heartbeat cannot override the foreground tab');
  await f.controller.act(display(first,false,4));
  assert.equal(f.snapshot().workspaceFocused,false);
  await f.controller.act(display(first,true,3));
  assert.equal(f.snapshot().workspaceFocused,false,'out-of-order old update must not hide the native window');
  await f.controller.act(display(second,true,2));
  assert.equal(f.snapshot().workspaceFocused,true);
  f.advance(91000);
  await f.controller.act(display(first,false,5));
  assert.equal(f.snapshot().workspaceFocused,false,'an abandoned foreground claim expires');
  assert.equal(f.snapshot().clientId,undefined); assert.equal(f.snapshot().focusVersion,undefined);
  assert.ok(!JSON.stringify(JSON.parse(fs.readFileSync(f.preference))).includes(first));
});

test('visible state derives only from fresh native feedback, not claimed browser state or old readiness',async t=>{
  const f=fixture(t); await f.controller.act({action:'start',state:'idle',workspaceFocused:true});
  const lease=f.launches[0].directory;
  assert.deepEqual(await f.controller.act({action:'status'}),running(false));
  f.visibility(lease,false,Date.now()-50);
  await f.controller.act({action:'update',state:'working',workspaceFocused:false});
  assert.deepEqual(await f.controller.act({action:'status'}),running(null),'do not claim visibility until native confirms after a focus change');
  f.visibility(lease,true);
  assert.deepEqual(await f.controller.act({action:'status'}),running(true));
  f.visibility(lease,true,Date.now()-11000);
  assert.deepEqual(await f.controller.act({action:'status'}),running(null));
  f.visibility(lease,false,Date.now()+3000);
  assert.deepEqual(await f.controller.act({action:'status'}),running(null));
  fs.writeFileSync(path.join(lease,'visibility.json'),'invalid');
  assert.deepEqual(await f.controller.act({action:'status'}),running(null));
});

// The network-disabled Linux qualification cannot run WPF. These source-level
// integration guards ensure that the *shipped native helper* exposes the root
// drag/resize surface (not just a title strip), and keeps its passive contract.
// The optional Windows fixture tests the production geometry functions too.
test('native companion exposes one full-window gesture surface and remains passive', () => {
  const native=fs.readFileSync(path.join(root,'scripts','desktop-companion.ps1'),'utf8');
  const xaml=native.match(/\[xml\]\$xaml\s*=\s*@'([\s\S]*?)'@/)[1];
  assert.match(xaml,/<Window\b[^>]*\bShowActivated="False"[^>]*\bTopmost="True"/);
  assert.match(xaml,/<Window\b[^>]*\bShowInTaskbar="False"/);
  assert.match(xaml,/<(?:Grid|Border)\b[^>]*\bx:Name="MoveResizeSurface"[^>]*>/);
  assert.ok(xaml.indexOf('x:Name="MoveResizeSurface"') < xaml.indexOf('x:Name="CompanionModel"'), 'gesture surface must contain the mascot body');
  assert.ok(xaml.indexOf('x:Name="MoveResizeSurface"') < xaml.indexOf('x:Name="CloseCompanion"'), 'controls must coexist with the gesture surface');
  assert.match(xaml,/<Image\b[^>]*\bStretch="Uniform"/,'mascot scales without distorting as the window is resized');
  assert.match(native,/public static IntPtr HandleMouseActivate\([^)]*ref bool handled\)\s*\{\s*if \(message == 0x0021\)\s*\{\s*handled = true;\s*return new IntPtr\(3\);[^\r\n]*MA_NOACTIVATE/,'native handler sets the real ref bool and leaves the click intact');
  assert.match(native,/\$script:passiveHook\s*=\s*\[Windows.Interop.HwndSourceHook\]\[Delegate\]::CreateDelegate\(\s*\[Windows.Interop.HwndSourceHook\],\s*\[SeneschalPassiveWindow\]\.GetMethod\('HandleMouseActivate'\)\)/,'typed method is bound directly, without PowerShell ref adaptation');
  assert.doesNotMatch(native,/\$handled\.Value\s*=/,'previous hook crashed on the first WM_MOUSEACTIVATE');
  assert.doesNotMatch(native,/\$dragSurface\.Add_MouseLeftButtonDown\(/,'title-only dragging must not return');
  assert.doesNotMatch(native,/\.DragMove\(/,'passive windows use geometry without the activating system move loop');
});

test('root drag/resize gestures respect interactive controls and end on release, hide or close', () => {
  const native=fs.readFileSync(path.join(root,'scripts','desktop-companion.ps1'),'utf8');
  const gesture=native.slice(native.indexOf('$moveResizeSurface.Add_PreviewMouseLeftButtonDown('),native.indexOf('$moveResizeSurface.Add_PreviewMouseLeftButtonUp('));
  assert.ok(gesture.length>0,'the entire gesture surface owns the press event');
  const controlGuard=gesture.indexOf('if (Test-InteractiveSource $eventArgs.OriginalSource) { return }');
  const beginGeometry=gesture.indexOf('Begin-CompanionGeometry $zone');
  assert.ok(controlGuard>=0&&beginGeometry>controlGuard,'nested button/control clicks do not start a drag');
  assert.match(gesture,/Get-ResizeZone \(\$eventArgs.GetPosition\(\$moveResizeSurface\)\) \$moveResizeSurface.ActualWidth \$moveResizeSurface.ActualHeight/);
  assert.match(native,/\$moveResizeSurface\.Add_QueryCursor\(/);
  assert.match(native,/Get-GeometryCursor \$zone/);
  assert.match(native,/\$moveResizeSurface\.CaptureMouse\(\)/);
  assert.match(native,/if \(-not \[SeneschalPassiveWindow\]::IsPrimaryButtonDown\(\)\) \{ End-CompanionGeometry \}/,'outside-window release or lost passive capture stops the gesture');
  assert.match(native,/Add_PreviewMouseLeftButtonUp\(\{[\s\S]*?finally \{ End-CompanionGeometry \}/);
  assert.match(native,/Add_IsVisibleChanged\(\{ if \(-not \$window.IsVisible\) \{ End-CompanionGeometry; Stop-TalkTurn 'stopped' \} \}\)/);
  assert.match(native,/Add_Closed\(\{[\s\S]*?End-CompanionGeometry[\s\S]*?BeginInvokeShutdown/,'geometry stops during the close callback before dispatcher shutdown');
  assert.match(native,/function End-CompanionGeometry[\s\S]*?\$geometryTimer.Stop\(\)[\s\S]*?ReleaseMouseCapture\(\)/);
});

test('companion geometry bounds respect window and monitor limits without activation', () => {
  const native=fs.readFileSync(path.join(root,'scripts','desktop-companion.ps1'),'utf8');
  const xaml=native.match(/\[xml\]\$xaml\s*=\s*@'([\s\S]*?)'@/)[1];
  for (const dimension of ['Width','Height']) {
    const min=Number(xaml.match(new RegExp(`\\bMin${dimension}="(\\d+)"`))[1]);
    const initial=Number(xaml.match(new RegExp(`\\b${dimension}="(\\d+)"`))[1]);
    const max=Number(xaml.match(new RegExp(`\\bMax${dimension}="(\\d+)"`))[1]);
    assert.ok(0<min&&min<=initial&&initial<max,`reasonable initial/min/max ${dimension}`);
  }
  assert.match(native,/case "Move": case "N": case "NE": case "E": case "SE": case "S": case "SW": case "W": case "NW":/,'native helper recognizes all 8 resize directions');
  assert.match(native,/MonitorFromPoint\(pointer, 2\)\s*:\s*MonitorFromRect\(ref initial, 2\)/,'drag picks the destination monitor; resize keeps the anchored monitor');
  assert.match(native,/area = information.Work;/,'monitor work area leaves space for taskbars');
  assert.match(native,/scaleX=bounds.Width\/width, scaleY=bounds.Height\/height/,'DIP limits are converted using actual native bounds');
  assert.match(native,/SetWindowPos\(h, IntPtr.Zero, next.Left, next.Top, next.Width, next.Height, 0x14\);/,'geometry changes only the companion window, retaining focus and z-order');
  assert.match(native,/right-width/,'west resizing keeps the opposite edge anchored');
  assert.match(native,/bottom-height/,'north resizing keeps the opposite edge anchored');
});

test('distributed native animation assets have compatible dimensions and performance phases for all fixed state families', () => {
  const folder=path.join(root,'scripts','desktop-companion-assets');
  const manifest=JSON.parse(fs.readFileSync(path.join(folder,'manifest.json'),'utf8'));
  assert.equal(manifest.version,2); assert.equal(manifest.frameSize,256); assert.equal(manifest.columns,8);
  assert.ok(manifest.fps>=18&&manifest.fps<=24);
  const clips=['idle','working','reading','researching','building','planning','using-tools','tool-finished','awaiting-approval','awaiting-answer','turn-ended','error','retrying','reconnecting','listening','speaking','preparing-voice','thinking','mic-muted'];
  assert.deepEqual(Object.keys(manifest.clips).sort(),clips.sort());
  for(const [name,clip] of Object.entries(manifest.clips)) {
    assert.equal(clip.file,`${name}.png`); assert.ok(clip.frames>=12&&clip.frames<=200);
    for (const field of ['entryFrames','loopFrames','entryDurationMs','loopDurationMs','durationMs','staticFrame']) assert.ok(Number.isInteger(clip[field])&&clip[field]>=0,`${name} has malformed ${field}`);
    assert.equal(clip.entryFrames+clip.loopFrames,clip.frames);
    assert.equal(clip.entryDurationMs+clip.loopDurationMs,clip.durationMs);
    assert.equal(clip.entryFrames===0,clip.entryDurationMs===0);
    assert.equal(clip.loopFrames===0,clip.loopDurationMs===0);
    assert.ok(clip.staticFrame<clip.frames);
    const fd=fs.openSync(path.join(folder,clip.file),'r'); const header=Buffer.alloc(24);
    try { assert.equal(fs.readSync(fd, header, 0, 24, 0),24); } finally { fs.closeSync(fd); }
    assert.equal(header.readUInt32BE(0),0x89504e47);
    assert.equal(header.readUInt32BE(16),manifest.frameSize*manifest.columns);
    assert.equal(header.readUInt32BE(20),manifest.frameSize*Math.ceil(clip.frames/manifest.columns));
  }
});
