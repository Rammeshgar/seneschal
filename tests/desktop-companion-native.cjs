'use strict';

// Optional Windows-only manual fixture; it shows an isolated non-activating
// companion briefly, verifies the OS z-order and then closes only that child.
// A synthetic ordinary test window is overlapped, minimized and restored without activating it. Never
// accesses or minimizes a real Seneschal/browser/user application.
const assert = require('node:assert/strict');
const path = require('node:path');
const fs = require('node:fs');
const { spawn, execFileSync } = require('node:child_process');
const { createDesktopCompanion } = require('../scripts/desktop-companion.cjs');
const root=path.join(__dirname,'..');
const directory=fs.mkdtempSync(path.join(root,'.test-temp','desktop-native-'));
const sleep=ms=>new Promise(resolve=>setTimeout(resolve,ms));
const powershell=path.join(process.env.SystemRoot||'C:\\Windows','System32','WindowsPowerShell','v1.0','powershell.exe');
const screenshot=path.join(root,'.test-temp','desktop-native-window.png');
let child, childLease, errors='', clockSkew=-200_000;
const controller=createDesktopCompanion({root,dataDirectory:directory,now:()=>Date.now()+clockSkew,launch(exe,args,options){
  childLease=args[args.indexOf('-LeaseDirectory')+1];
  assert.equal(path.dirname(childLease),directory,'fixture lease belongs to fixture directory');
  child=spawn(exe,args,{...options,stdio:['ignore','pipe','pipe']});
  child.stderr.on('data',data=>{errors+=data.toString();});
  return child;
}});

// Exercise the exact production function, not a separately implemented
// approximation. Extract only its definition; no WPF window or live lease is
// created by this check. The timer, clock and atlas frames are plain fixtures.
function verifyNativeLoopTiming() {
  const script=path.join(root,'scripts','desktop-companion.ps1').replace(/'/g,"''");
  return JSON.parse(execFileSync(powershell,['-NoProfile','-NonInteractive','-Command',`
    $ErrorActionPreference='Stop'
    $tokens=$null; $errors=$null
    $ast=[System.Management.Automation.Language.Parser]::ParseFile('${script}',[ref]$tokens,[ref]$errors)
    if ($errors.Count) { throw 'Native script did not parse.' }
    foreach($name in @('Get-ClipFrame','Get-MouthLevel','Render-Frame')) {
      $definition=$ast.Find({param($node) $node -is [System.Management.Automation.Language.FunctionDefinitionAst] -and $node.Name -eq $name},$true)
      if ($null -eq $definition) { throw "Native function missing: $name" }
      . ([ScriptBlock]::Create($definition.Extent.Text))
    }
    $script:image=[pscustomobject]@{Source=-1}
    $script:clock=[pscustomobject]@{ElapsedMilliseconds=0L}
    $script:animationTimer=[pscustomobject]@{Stopped=$false}
    $script:animationTimer | Add-Member ScriptMethod Stop { $this.Stopped=$true }
    $script:checks=0
    function Set-Clip([string]$name,[int]$entryFrames,[int]$entryMs,[int]$loopFrames,[int]$loopMs,[int]$staticFrame,[string]$style='expressive',[bool]$motion=$true) {
      $script:currentClip=$name; $script:entryFrames=$entryFrames; $script:entryDurationMs=$entryMs
      $script:loopFrames=$loopFrames; $script:loopDurationMs=$loopMs; $script:staticFrame=$staticFrame
      $script:style=$style; $script:motion=$motion
      $script:frames=@(0..($entryFrames+$loopFrames-1))
    }
    function Assert-Frame([long]$milliseconds,[int]$expected,[bool]$stop=$false) {
      $script:clock.ElapsedMilliseconds=$milliseconds; $script:frame=-1
      $script:image.Source=-1; $script:animationTimer.Stopped=$false
      Render-Frame
      if ($script:frame -ne $expected -or $script:image.Source -ne $expected -or $script:animationTimer.Stopped -ne $stop) {
        throw "Unexpected frame for $script:currentClip/$script:style at $($milliseconds)ms (expected $expected, got $script:frame)"
      }
      $script:checks++
    }
    # 1-second intro, 3-second loop, exactly 950ms intentional hold.
    Set-Clip 'awaiting-approval' 20 1000 60 3000 45
    Assert-Frame 0 0; Assert-Frame 999 19; Assert-Frame 1000 20
    Assert-Frame 3999 79; Assert-Frame 4000 79; Assert-Frame 4949 79
    Assert-Frame 4950 0; Assert-Frame 5150 4; Assert-Frame 9900 0
    # Other work does not replay the entrance, just the page-turning loop.
    Set-Clip 'reading' 20 1000 60 3000 45
    Assert-Frame 1000 20; Assert-Frame 4000 79; Assert-Frame 4949 79
    Assert-Frame 4950 20; Assert-Frame 5150 24; Assert-Frame 8900 20
    # Idle retains continuous motion instead of freezing its blink/breathing.
    Set-Clip 'idle' 0 0 60 3000 15
    Assert-Frame 2999 59; Assert-Frame 3000 0
    # Professional approval never replays the emphatic entrance.
    Set-Clip 'awaiting-approval' 20 1000 60 3000 45 'professional'
    Assert-Frame 0 20; Assert-Frame 3600 79; Assert-Frame 4700 20
    # Reduced motion and paused motion show a meaningful fixed pose.
    Set-Clip 'awaiting-approval' 20 1000 60 3000 45 'minimal' $false
    Assert-Frame 0 45; Assert-Frame 9900 45
    Set-Clip 'building' 0 0 60 3000 15 'expressive' $false
    Assert-Frame 999999 15
    # An entry-only asset finishes at a static pose and stops its timer.
    Set-Clip 'error' 20 1000 0 0 8
    Assert-Frame 999 19; Assert-Frame 1000 8 $true
    $script:transitionImage=[pscustomobject]@{Source=-1}
    $script:motion=$true; $script:shown=$true
    $script:previousClip=@{name='idle';frames=@(0..59);elapsed=500;entryFrames=0;entryMs=0;loopFrames=60;loopMs=3000;still=15}
    Assert-Frame 150 3
    if ($script:transitionImage.Source -ne 13) { throw 'Outgoing idle clip did not advance during the transition.' }
    $script:browserMouth=@{startedAt=1000L;levels='0f0'}
    if ((Get-MouthLevel 1000 0) -ne 0 -or (Get-MouthLevel 1100 0) -ne 1 -or (Get-MouthLevel 1150 0) -ne 0.5 -or (Get-MouthLevel 1400 0) -ne 0) { throw 'Unexpected desktop speech envelope.' }
    @{nativeTimingChecks=$script:checks}|ConvertTo-Json -Compress
  `],{encoding:'utf8',windowsHide:true,timeout:20000}));
}

// Test the production geometry calculations in isolation. No HWND is created,
// no pointer is moved, and no existing Seneschal window or settings are read.
function verifyNativeGeometry() {
  const script=path.join(root,'scripts','desktop-companion.ps1').replace(/'/g,"''");
  return JSON.parse(execFileSync(powershell,['-NoProfile','-NonInteractive','-STA','-Command',`
    $ErrorActionPreference='Stop'
    Add-Type -AssemblyName PresentationFramework,PresentationCore,WindowsBase
    $tokens=$null; $errors=$null
    $ast=[System.Management.Automation.Language.Parser]::ParseFile('${script}',[ref]$tokens,[ref]$errors)
    if ($errors.Count) { throw 'Native script did not parse.' }
    $definition=$ast.Find({param($node) $node -is [System.Management.Automation.Language.StringConstantExpressionAst] -and $node.Value.Contains('public static class SeneschalPassiveWindow')},$true)
    if ($null -eq $definition) { throw 'Native geometry calculator type missing.' }
    Add-Type -TypeDefinition $definition.Value
    $names=@('Get-ResizeZone','Get-GeometryCursor','Test-InteractiveSource')
    foreach ($name in $names) {
      $definition=$ast.Find({param($node) $node -is [System.Management.Automation.Language.FunctionDefinitionAst] -and $node.Name -eq $name},$true)
      if ($null -eq $definition) { throw "Native geometry function missing: $name" }
      . ([ScriptBlock]::Create($definition.Extent.Text))
    }
    $script:geometryChecks=0
    function Assert-Geometry($actual,$expected,[string]$details) {
      if ($actual -cne $expected) { throw "Unexpected geometry ($details); expected $expected, got $actual" }
      $script:geometryChecks++
    }
    function Assert-Zone([double]$x,[double]$y,[string]$expected,[double]$width=244,[double]$height=294,[double]$grip=8) {
      Assert-Geometry (Get-ResizeZone ([Windows.Point]::new($x,$y)) $width $height $grip) $expected "$width x $height at $x,$y"
    }
    # Test all eight resize zones, the center of the mascot and its bottom
    # status content, the actual grip boundaries, and a larger resized window.
    Assert-Zone 2 2 'NW'; Assert-Zone 122 2 'N'; Assert-Zone 242 2 'NE'
    Assert-Zone 242 147 'E'; Assert-Zone 242 292 'SE'; Assert-Zone 122 292 'S'
    Assert-Zone 2 292 'SW'; Assert-Zone 2 147 'W'; Assert-Zone 122 147 'Move'
    Assert-Zone 122 40 'Move'; Assert-Zone 30 264 'Move'
    Assert-Zone 8 147 'W'; Assert-Zone 9 147 'Move'; Assert-Zone 236 147 'E'; Assert-Zone 235 147 'Move'
    Assert-Zone 122 8 'N'; Assert-Zone 122 9 'Move'; Assert-Zone 122 286 'S'; Assert-Zone 122 285 'Move'
    Assert-Zone 498 598 'SE' 500 600; Assert-Zone 250 300 'Move' 500 600
    Assert-Zone 11 300 'W' 500 600 12; Assert-Zone 13 300 'Move' 500 600 12
    Assert-Zone 0 0 'Move' 0 0
    foreach ($item in @(@('N','SizeNS'),@('S','SizeNS'),@('E','SizeWE'),@('W','SizeWE'),@('NE','SizeNESW'),@('SW','SizeNESW'),@('NW','SizeNWSE'),@('SE','SizeNWSE'),@('Move','SizeAll'))) {
      Assert-Geometry ((Get-GeometryCursor $item[0]).ToString()) $item[1] "$($item[0]) cursor"
    }
    # All of these elements are in-memory WPF visuals, never placed into an
    # HWND. A nested button template must not turn a control click into a drag.
    $window=$null; $moveResizeSurface=[Windows.Controls.Grid]::new()
    $body=[Windows.Controls.Border]::new(); $mascot=[Windows.Controls.Image]::new(); $body.Child=$mascot
    [void]$moveResizeSurface.Children.Add($body)
    $status=[Windows.Controls.TextBlock]::new(); $status.Text='Fixture only'; [void]$moveResizeSurface.Children.Add($status)
    $button=[Windows.Controls.Button]::new()
    $button.Template=[Windows.Markup.XamlReader]::Parse('<ControlTemplate xmlns="http://schemas.microsoft.com/winfx/2006/xaml/presentation" xmlns:x="http://schemas.microsoft.com/winfx/2006/xaml" TargetType="{x:Type Button}"><Border><TextBlock Text="Fixture action"/></Border></ControlTemplate>')
    [void]$moveResizeSurface.Children.Add($button); [void]$button.ApplyTemplate()
    $templateBorder=[Windows.Media.VisualTreeHelper]::GetChild($button,0)
    $buttonContent=[Windows.Media.VisualTreeHelper]::GetChild($templateBorder,0)
    $field=[Windows.Controls.TextBox]::new(); [void]$moveResizeSurface.Children.Add($field)
    $link=[Windows.Documents.Hyperlink]::new()
    foreach ($element in @($moveResizeSurface,$mascot,$body,$status)) { Assert-Geometry (Test-InteractiveSource $element) $false 'noninteractive root/body/status' }
    foreach ($element in @($button,$buttonContent,$field,$link)) { Assert-Geometry (Test-InteractiveSource $element) $true 'interactive control or its child' }
    # Exercise the actual native rectangle arithmetic without invoking the
    # window, pointer, DPI or monitor P/Invokes. Rectangles are synthetic.
    $start=[SeneschalPassiveWindow+NativeRect]::new(300,200,600,500)
    $work=[SeneschalPassiveWindow+NativeRect]::new(0,0,1200,1100)
    $origin=[SeneschalPassiveWindow+NativePoint]::new(450,350)
    function Assert-Rect([string]$zone,[int]$x,[int]$y,[string]$expected,$area=$work,[double]$ratio=1.0) {
      $point=[SeneschalPassiveWindow+NativePoint]::new($x,$y)
      $result=[SeneschalPassiveWindow]::ConstrainGeometry($zone,$start,$area,$origin,$point,200,220,700,750,$ratio)
      Assert-Geometry ("$($result.Left),$($result.Top),$($result.Right),$($result.Bottom)") $expected "$zone to $x,$y"
    }
    Assert-Rect 'N' 490 380 '300,230,600,500'
    Assert-Rect 'NE' 490 380 '300,230,640,500'
    Assert-Rect 'E' 490 380 '300,200,640,500'
    Assert-Rect 'SE' 490 380 '300,200,640,530'
    Assert-Rect 'S' 490 380 '300,200,600,530'
    Assert-Rect 'SW' 490 380 '340,200,600,530'
    Assert-Rect 'W' 490 380 '340,200,600,500'
    Assert-Rect 'NW' 490 380 '340,230,600,500'
    Assert-Rect 'Move' 490 380 '340,230,640,530'
    # Opposite anchors survive attempts to shrink past minimum; each axis and
    # work-area constraint also applies to the diagonal grip.
    Assert-Rect 'W' 1100 350 '400,200,600,500'
    Assert-Rect 'E' -150 350 '300,200,500,500'
    Assert-Rect 'N' 450 1000 '300,280,600,500'
    Assert-Rect 'S' 450 -200 '300,200,600,420'
    Assert-Rect 'SE' 1800 1450 '300,200,1000,950'
    Assert-Rect 'NW' -1200 -1200 '0,0,600,500'
    $nearEdge=[SeneschalPassiveWindow+NativeRect]::new(0,0,800,600)
    Assert-Rect 'SE' 2000 2000 '300,200,800,600' $nearEdge
    Assert-Rect 'Move' 2000 2000 '500,300,800,600' $nearEdge
    # Negative coordinates describe a secondary screen left/above primary;
    # a real DPI increase preserves the pointer's relative position.
    $secondary=[SeneschalPassiveWindow+NativeRect]::new(-1000,-100,0,800)
    Assert-Rect 'Move' -500 100 '-650,-50,-350,250' $secondary
    Assert-Rect 'Move' -500 100 '-725,-100,-275,350' $secondary 1.5
    $small=[SeneschalPassiveWindow+NativeRect]::new(0,0,180,160)
    Assert-Rect 'Move' 100 100 '0,0,180,160' $small
    Assert-Rect 'SE' 1800 1450 '0,0,180,160' $small
    @{nativeGeometryChecks=$script:geometryChecks}|ConvertTo-Json -Compress
  `],{encoding:'utf8',windowsHide:true,timeout:20000}));
}

// Reproduce real input delivery without moving the real pointer or creating a
// visible window. The fixture binds the exact shipped HwndSourceHook and WPF
// callbacks to its own hidden HWND, which caught the WM_MOUSEACTIVATE crash.
function verifyNativeInput() {
  const script=path.join(root,'scripts','desktop-companion.ps1').replace(/'/g,"''");
  return JSON.parse(execFileSync(powershell,['-NoProfile','-NonInteractive','-STA','-Command',`
    $ErrorActionPreference='Stop'
    Add-Type -AssemblyName PresentationFramework,PresentationCore,WindowsBase
    $tokens=$null; $errors=$null
    $ast=[System.Management.Automation.Language.Parser]::ParseFile('${script}',[ref]$tokens,[ref]$errors)
    if ($errors.Count) { throw 'Native script did not parse.' }
    function Source-Statement([string]$prefix) {
      $statement=$ast.EndBlock.Statements | Where-Object { $_.Extent.Text.StartsWith($prefix) } | Select-Object -First 1
      if ($null -eq $statement) { throw "Missing production statement: $prefix" }
      return [ScriptBlock]::Create($statement.Extent.Text)
    }
    foreach ($prefix in @('Add-Type -TypeDefinition','[xml]$xaml','$window =','$script:passiveHook =','$window.Add_SourceInitialized','$moveResizeSurface =','function Get-ResizeZone','function Get-GeometryCursor','function Test-InteractiveSource','function Begin-CompanionGeometry','function Update-CompanionGeometry','function End-CompanionGeometry','$geometryTimer =','$geometryTimer.Interval =','$geometryTimer.Add_Tick','$moveResizeSurface.Add_QueryCursor','$moveResizeSurface.Add_PreviewMouseLeftButtonDown','$moveResizeSurface.Add_PreviewMouseLeftButtonUp','$window.Add_IsVisibleChanged')) { . (Source-Statement $prefix) }
    $script:geometryOperation=$null; $script:geometryZone=''
    $script:inputChecks=0
    function Assert-Input([bool]$condition,[string]$details) { if (-not $condition) { throw "Native input failed: $details" }; $script:inputChecks++ }
    Add-Type -TypeDefinition @'
using System;
using System.Runtime.InteropServices;
public static class InputFixtureNative {
  [StructLayout(LayoutKind.Sequential)] public struct Rect { public int Left,Top,Right,Bottom; }
  [DllImport("user32.dll", EntryPoint="SendMessageW", ExactSpelling=true)] public static extern IntPtr SendMessage(IntPtr h, uint msg, IntPtr wp, IntPtr lp);
  [DllImport("user32.dll")] public static extern bool GetWindowRect(IntPtr h,out Rect rect);
  [DllImport("user32.dll")] public static extern bool IsWindowVisible(IntPtr h);
  [DllImport("user32.dll")] public static extern IntPtr GetForegroundWindow();
}
'@
    $window.Left=60; $window.Top=60
    $script:windowHandle=[Windows.Interop.WindowInteropHelper]::new($window).EnsureHandle()
    try {
      $reply=[InputFixtureNative]::SendMessage($script:windowHandle,0x21,[IntPtr]::Zero,[IntPtr]0x2010001)
      Assert-Input ($reply.ToInt64() -eq 3) 'WM_MOUSEACTIVATE on the actual hook returns MA_NOACTIVATE instead of throwing'
      Assert-Input ((-not [InputFixtureNative]::IsWindowVisible($script:windowHandle)) -and [InputFixtureNative]::GetForegroundWindow() -ne $script:windowHandle) 'hidden fixture remained passive'
      # Drive the native rectangle application with synthetic pointer positions
      # against this hidden HWND. Reflection selects the private production path,
      # not an approximation; neither a global cursor move nor real click occurs.
      $flags=[Reflection.BindingFlags]'Instance,NonPublic'
      $operationType=[SeneschalPassiveWindow+GeometryOperation]
      $constructor=$operationType.GetConstructors($flags)[0]
      $apply=$operationType.GetMethod('ApplyPointer',$flags)
      function Assert-NativePlacement([string]$zone,[int]$dx,[int]$dy) {
        $rect=[InputFixtureNative+Rect]::new()
        Assert-Input ([InputFixtureNative]::GetWindowRect($script:windowHandle,[ref]$rect)) 'read only fixture HWND'
        $start=[SeneschalPassiveWindow+NativeRect]::new($rect.Left,$rect.Top,$rect.Right,$rect.Bottom)
        $point=[SeneschalPassiveWindow+NativePoint]::new(($rect.Left+40),($rect.Top+40))
        $next=[SeneschalPassiveWindow+NativePoint]::new(($point.X+$dx),($point.Y+$dy))
        $operation=$constructor.Invoke([object[]]@($script:windowHandle,$zone,$start,$point,[double]$window.Width,[double]$window.Height,[double]$window.MinWidth,[double]$window.MinHeight,[double]$window.MaxWidth,[double]$window.MaxHeight))
        [void]$apply.Invoke($operation,[object[]]@($next))
        $after=[InputFixtureNative+Rect]::new()
        Assert-Input ([InputFixtureNative]::GetWindowRect($script:windowHandle,[ref]$after)) 'read updated fixture HWND'
        if ($zone -eq 'Move') { Assert-Input ($after.Left -eq ($rect.Left+$dx) -and $after.Top -eq ($rect.Top+$dy) -and ($after.Right-$after.Left) -eq ($rect.Right-$rect.Left)) 'actual hidden HWND moved by synthetic delta' }
        else { Assert-Input ($after.Left -eq $rect.Left -and $after.Top -eq $rect.Top -and $after.Right -eq ($rect.Right+$dx) -and $after.Bottom -eq ($rect.Bottom+$dy)) 'actual hidden HWND resized from southeast and kept opposite anchor' }
      }
      Assert-NativePlacement 'Move' 36 26
      Assert-NativePlacement 'SE' 40 30
      Assert-Input ((-not [InputFixtureNative]::IsWindowVisible($script:windowHandle)) -and [InputFixtureNative]::GetForegroundWindow() -ne $script:windowHandle) 'geometry changes do not activate or reveal fixture'
      # Raise the WPF PreviewMouseDown/Up tunnel events so real class handlers
      # deliver LeftButtonDown/Up on the surface; a direct left event would not
      # tunnel. Inject the operation only to avoid physical button polling.
      $window.Measure([Windows.Size]::new($window.Width,$window.Height))
      $window.Arrange([Windows.Rect]::new(0,0,$window.Width,$window.Height))
      $status=$window.FindName('StatusBadge'); $close=$window.FindName('CloseCompanion')
      $script:fixtureZone=''; $script:fixtureUpdates=0; $script:fixtureFailure=$false
      function Begin-CompanionGeometry([string]$zone) {
        $script:fixtureZone=$zone
        $script:geometryZone=$zone
        $script:geometryOperation=[pscustomobject]@{}
        $script:geometryOperation | Add-Member ScriptMethod Update { $script:fixtureUpdates++; if ($script:fixtureFailure) { throw 'synthetic input failure' } }
        return $true
      }
      function Raise-Button($target,$event) {
        $argsForFixture=[Windows.Input.MouseButtonEventArgs]::new([Windows.Input.Mouse]::PrimaryDevice,0,[Windows.Input.MouseButton]::Left)
        $argsForFixture.RoutedEvent=$event
        $target.RaiseEvent($argsForFixture)
        return $argsForFixture.Handled
      }
      $query=[Windows.Input.QueryCursorEventArgs]::new([Windows.Input.Mouse]::PrimaryDevice,0)
      $query.RoutedEvent=[Windows.Input.Mouse]::QueryCursorEvent
      $status.RaiseEvent($query)
      Assert-Input ($query.Handled -and $null -ne $query.Cursor) 'actual status cursor handler'
      $handled=Raise-Button $status ([Windows.Input.Mouse]::PreviewMouseDownEvent)
      Assert-Input ($handled -and $script:fixtureZone -in @('Move','N','NE','E','SE','S','SW','W','NW')) 'status/body press starts actual surface drag handler'
      $handled=Raise-Button $status ([Windows.Input.Mouse]::PreviewMouseUpEvent)
      Assert-Input ($handled -and $script:fixtureUpdates -eq 1 -and $null -eq $script:geometryOperation) 'release applies operation and cleans up'
      $script:fixtureZone=''
      $null=Raise-Button $close ([Windows.Input.Mouse]::PreviewMouseDownEvent)
      Assert-Input ($script:fixtureZone -eq '' -and $null -eq $script:geometryOperation) 'clicking close does not start geometry'
      $script:fixtureFailure=$true
      $null=Raise-Button $status ([Windows.Input.Mouse]::PreviewMouseDownEvent)
      $handled=Raise-Button $status ([Windows.Input.Mouse]::PreviewMouseUpEvent)
      Assert-Input ($handled -and $null -eq $script:geometryOperation) 'failed operation release is contained instead of killing the helper'
    } finally { End-CompanionGeometry; $window.Close() }
    @{nativeInputChecks=$script:inputChecks}|ConvertTo-Json -Compress
  `],{encoding:'utf8',windowsHide:true,timeout:30000}));
}

function nativeElement(label,invoke=false,enabledOnly=false) {
  const command=`
    $ErrorActionPreference='Stop'; Add-Type -AssemblyName UIAutomationClient,UIAutomationTypes
    $a=[Windows.Automation.AutomationElement]
    $p=[Windows.Automation.PropertyCondition]::new($a::ProcessIdProperty,[int]${child.pid})
    $n=[Windows.Automation.PropertyCondition]::new($a::NameProperty,'Seneschal Desktop Companion')
    $w=$a::RootElement.FindFirst([Windows.Automation.TreeScope]::Children,[Windows.Automation.AndCondition]::new($p,$n))
    if ($null -eq $w) { throw 'Companion accessibility window not found' }
    $item=$w.FindFirst([Windows.Automation.TreeScope]::Descendants,[Windows.Automation.PropertyCondition]::new($a::NameProperty,'${label.replace(/'/g,"''")}'))
    if ($null -eq $item) { $false | ConvertTo-Json -Compress; exit }
    if (${enabledOnly?'$true':'$false'}) { $item.Current.IsEnabled | ConvertTo-Json -Compress; exit }
    if (${invoke?'$true':'$false'}) { $item.GetCurrentPattern([Windows.Automation.InvokePattern]::Pattern).Invoke() }
    $true | ConvertTo-Json -Compress
  `;
  return JSON.parse(execFileSync(powershell,['-NoProfile','-NonInteractive','-STA','-Command',command],{encoding:'utf8',windowsHide:true,timeout:20000}))===true;
}

// Invoke only accessible buttons inside the synthetic companion's own process.
// The fixture controller has no openWorkspace callback, so it cannot launch a
// browser or access real conversations. Supply fixed synthetic acknowledgements
// only in its own lease, including incorrect correlation and timeout cases.
async function assertNavigationMarker(label,intent,{response='requested',expected}={}) {
  assert.equal(nativeElement(label,false,true),true,`${label} enabled`);
  const clickedAt=Date.now();
  assert.equal(nativeElement(label,true),true,`${label} invoked through UIA`);
  const file=path.join(childLease,'navigation.json');
  let marker;
  for(let i=0;i<30;i++) {
    try { marker=JSON.parse(fs.readFileSync(file,'utf8')); } catch {}
    if(marker?.issuedAt>=clickedAt)break;
    await sleep(100);
  }
  assert.deepEqual(Object.keys(marker||{}).sort(),['intent','issuedAt','version']);
  assert.equal(marker.version,1);
  assert.equal(marker.intent,intent);
  assert.ok(Number.isSafeInteger(marker.issuedAt)&&marker.issuedAt>=clickedAt&&marker.issuedAt<=Date.now());
  const visibility=JSON.parse(fs.readFileSync(path.join(childLease,'visibility.json'),'utf8'));
  assert.equal(visibility.visible,true,'click publishes real visible status');
  assert.ok(visibility.issuedAt>=clickedAt&&visibility.issuedAt<=Date.now(),'click refreshes the visibility heartbeat');
  const ack=(issuedAt,status)=>{
    const pending=path.join(childLease,'navigation-result.pending');
    const result=path.join(childLease,'navigation-result.json');
    fs.writeFileSync(pending,JSON.stringify({version:1,intent,issuedAt,status}));
    fs.renameSync(pending,result);
  };
  if(response==='timeout'){
    await sleep(10_400);
    assert.equal(nativeElement('Host did not respond. Try again.'),true,'no response is visible and retryable');
    await sleep(500);
    assert.equal(nativeElement('Host did not respond. Try again.'),true,'timeout feedback does not silently reset');
  }else{
    ack(marker.issuedAt-1,'launch-failed');
    await sleep(450);
    assert.equal(nativeElement('Opening in Seneschal...'),true,'unrelated response is ignored');
    ack(marker.issuedAt,response);
    await sleep(450);
    const expectedRequested={voice:'Browser requested. Choose Talk in Seneschal.',approvals:'Browser requested. Review in Seneschal.',workspace:'Browser requested. Check your window.'};
    assert.equal(nativeElement(expected||expectedRequested[intent]),true,'the matched response is shown truthfully');
  }
  assert.equal((await controller.act({action:'status'})).active,true,'navigation click leaves helper alive');
}

// Inspect (or deliberately minimize/hide) only the temporary helper we own.
// Never issue a global Win+D, activate another app or touch the live workspace.
function nativeWindow(operation='inspect') {
  const command=`
    $ErrorActionPreference='Stop'
    Add-Type -TypeDefinition @'
using System;
using System.Runtime.InteropServices;
using System.Text;
public static class VisibilityFixture {
  public delegate bool EnumProc(IntPtr h, IntPtr p);
  [DllImport("user32.dll")] public static extern bool EnumWindows(EnumProc p,IntPtr l);
  [DllImport("user32.dll")] public static extern uint GetWindowThreadProcessId(IntPtr h,out uint id);
  [DllImport("user32.dll")] public static extern bool IsWindowVisible(IntPtr h);
  [DllImport("user32.dll")] public static extern bool IsIconic(IntPtr h);
  [DllImport("user32.dll")] public static extern bool ShowWindow(IntPtr h,int cmd);
  [DllImport("user32.dll")] public static extern IntPtr GetForegroundWindow();
  [DllImport("user32.dll", CharSet=CharSet.Unicode)] public static extern int GetWindowText(IntPtr h,StringBuilder t,int max);
  public static IntPtr Find(uint pid){IntPtr found=IntPtr.Zero;EnumWindows((h,p)=>{uint id;GetWindowThreadProcessId(h,out id);if(id!=pid)return true;var t=new StringBuilder(100);GetWindowText(h,t,t.Capacity);if(t.ToString()!="Seneschal Desktop Companion")return true;found=h;return false;},IntPtr.Zero);return found;}
}
'@
    $h=[VisibilityFixture]::Find(${child.pid}); if ($h -eq [IntPtr]::Zero) {throw 'Temporary companion HWND not found'}
    ${operation==='minimize'?'[void][VisibilityFixture]::ShowWindow($h,7)':operation==='hide'?'[void][VisibilityFixture]::ShowWindow($h,0)':''}
    @{handle=$h.ToString();visible=([VisibilityFixture]::IsWindowVisible($h)-and -not [VisibilityFixture]::IsIconic($h));iconic=[VisibilityFixture]::IsIconic($h);foreground=([VisibilityFixture]::GetForegroundWindow() -eq $h)}|ConvertTo-Json -Compress
  `;
  return JSON.parse(execFileSync(powershell,['-NoProfile','-NonInteractive','-Command',command],{encoding:'utf8',windowsHide:true,timeout:20000}));
}

async function waitVisibility(visible) {
  let state;
  for(let i=0;i<30;i++) {
    state=await controller.act({action:'status'});
    if(state.active&&state.visible===visible)return state;
    await sleep(100);
  }
  assert.equal(state?.active,true,'native helper remained active');
  assert.equal(state?.visible,visible,`host reports confirmed native visibility; HWND: ${JSON.stringify(nativeWindow())}`);
}

(async()=>{
  try {
    assert.equal(process.platform,'win32');
    if(process.argv.includes('--geometry-only')) {
      const geometry=verifyNativeGeometry(); assert.equal(geometry.nativeGeometryChecks,62);
      console.log(JSON.stringify(geometry)); return;
    }
    const input=verifyNativeInput(); assert.equal(input.nativeInputChecks,14);
    if(process.argv.includes('--input-only')) { console.log(JSON.stringify(input)); return; }
    const timing=verifyNativeLoopTiming();
    assert.equal(timing.nativeTimingChecks,26);
    if(process.argv.includes('--timing-only')) { console.log(JSON.stringify(timing)); return; }
    assert.equal((await controller.act({action:'status'})).active,false);
    const presence={clientId:'nativeFixturePage01',workspaceFocused:true};
    assert.equal((await controller.act({action:'start',state:'awaiting-approval',...presence})).active,true);
    // Simulate a Chromium tab suspended for over three minutes: the helper
    // must stay independent, show stale rather than claim approval, then
    // resume its live display without needing to turn the toggle on again.
    await sleep(900);
    assert.equal((await controller.act({action:'status'})).active,true);
    assert.equal(nativeElement('Waiting for current status'),true);
    assert.equal(nativeElement('Review approvals'),true);
    assert.equal(nativeElement('Review approvals',false,true),false,'stale approval hint cannot be reviewed as current');
    clockSkew=0;
    // The once-stale helper receives the active workspace signal and hides its
    // own HWND, without ending the active native lease or stealing focus.
    const visibleBefore=nativeWindow();
    assert.equal(visibleBefore.visible,true);
    await controller.act({action:'update',state:'awaiting-approval',...presence});
    await waitVisibility(false);
    const hidden=nativeWindow();
    assert.deepEqual(hidden,{handle:visibleBefore.handle,visible:false,iconic:false,foreground:false});
    await controller.act({action:'update',state:'awaiting-approval',...presence,workspaceFocused:false});
    await waitVisibility(true);
    const revealed=nativeWindow();
    assert.deepEqual(revealed,{handle:visibleBefore.handle,visible:true,iconic:false,foreground:false});
    assert.equal(nativeElement('Approval needed'),true);
    assert.equal(nativeElement('Seneschal mascot'),true);
    assert.equal(nativeElement('Open Seneschal'),true);
    assert.equal(nativeElement('Talk'),true);
    const proof=JSON.parse(execFileSync(powershell,['-NoProfile','-NonInteractive','-STA','-Command',`
      $ErrorActionPreference='Stop'; Add-Type -AssemblyName PresentationFramework,PresentationCore,WindowsBase
      Add-Type -ReferencedAssemblies System.Drawing -TypeDefinition @'
using System;
using System.Runtime.InteropServices;
using System.Text;
using System.Drawing;
using System.Drawing.Imaging;
public static class NativeFixture {
  [StructLayout(LayoutKind.Sequential)] public struct RECT {public int Left,Top,Right,Bottom;}
  public delegate bool EnumProc(IntPtr h, IntPtr p);
  [DllImport("user32.dll")] public static extern bool EnumWindows(EnumProc p,IntPtr l);
  [DllImport("user32.dll")] public static extern uint GetWindowThreadProcessId(IntPtr h,out uint id);
  [DllImport("user32.dll")] public static extern bool IsWindowVisible(IntPtr h);
  [DllImport("user32.dll")] public static extern bool IsIconic(IntPtr h);
  [DllImport("user32.dll")] public static extern bool ShowWindow(IntPtr h,int cmd);
  [DllImport("user32.dll")] public static extern bool SetWindowPos(IntPtr h,IntPtr other,int x,int y,int cx,int cy,uint flags);
  [DllImport("user32.dll")] public static extern IntPtr GetWindow(IntPtr h,uint command);
  [DllImport("user32.dll")] public static extern IntPtr GetForegroundWindow();
  [DllImport("user32.dll")] public static extern int GetWindowLong(IntPtr h,int index);
  [DllImport("user32.dll")] public static extern bool GetWindowRect(IntPtr h,out RECT bounds);
  [DllImport("dwmapi.dll")] public static extern int DwmGetWindowAttribute(IntPtr h,int attribute,out RECT bounds,int size);
  [DllImport("user32.dll")] public static extern bool PrintWindow(IntPtr h,IntPtr dc,uint flags);
  [DllImport("user32.dll", CharSet=CharSet.Unicode)] public static extern int GetWindowText(IntPtr h,StringBuilder t,int max);
  public static IntPtr Find(uint pid){IntPtr found=IntPtr.Zero;EnumWindows((h,p)=>{uint id;GetWindowThreadProcessId(h,out id);if(id!=pid)return true;var t=new StringBuilder(100);GetWindowText(h,t,t.Capacity);if(t.ToString()!="Seneschal Desktop Companion")return true;found=h;return false;},IntPtr.Zero);return found;}
  public static bool Above(IntPtr higher,IntPtr lower){for(int i=0;i<2000&&lower!=IntPtr.Zero;i++){lower=GetWindow(lower,3);if(lower==higher)return true;}return false;}
  public static bool Overlap(IntPtr left,IntPtr right){RECT a,b;if(!GetWindowRect(left,out a)||!GetWindowRect(right,out b))return false;return Math.Min(a.Right,b.Right)>Math.Max(a.Left,b.Left)&&Math.Min(a.Bottom,b.Bottom)>Math.Max(a.Top,b.Top);}
  public static bool Capture(IntPtr h,string file){RECT r;if(DwmGetWindowAttribute(h,9,out r,Marshal.SizeOf(typeof(RECT)))!=0&&!GetWindowRect(h,out r))return false;using(var b=new Bitmap(r.Right-r.Left,r.Bottom-r.Top,PixelFormat.Format32bppRgb)){using(var g=Graphics.FromImage(b)){IntPtr dc=g.GetHdc();try{if(!PrintWindow(h,dc,2))return false;}finally{g.ReleaseHdc(dc);}}b.Save(file,ImageFormat.Png);return true;}}
}
'@
      $companion=[NativeFixture]::Find(${child.pid}); if ($companion -eq [IntPtr]::Zero) {throw 'Native companion HWND not found'}
      $before=[NativeFixture]::IsWindowVisible($companion)-and -not [NativeFixture]::IsIconic($companion)
      try { [void][NativeFixture]::Capture($companion,'${screenshot.replace(/'/g,"''")}') } catch {}
      $fixture=[Windows.Window]::new(); $fixture.Title='Isolated ordinary-window fixture'; $fixture.Width=180; $fixture.Height=80; $fixture.ShowActivated=$false; $fixture.ShowInTaskbar=$false; $fixture.Show()
      try {
        $hwnd=[Windows.Interop.WindowInteropHelper]::new($fixture).Handle
        $rect=[NativeFixture+RECT]::new(); [void][NativeFixture]::GetWindowRect($companion,[ref]$rect)
        if (-not [NativeFixture]::SetWindowPos($hwnd,[IntPtr]::Zero,$rect.Left,$rect.Top,$rect.Right-$rect.Left,$rect.Bottom-$rect.Top,0x50)) {throw 'Ordinary-window overlap fixture could not be positioned'}
        $overlap=[NativeFixture]::Overlap($companion,$hwnd)
        $aboveBefore=[NativeFixture]::Above($companion,$hwnd)
        [void][NativeFixture]::ShowWindow($hwnd,7)
        $minimized=[NativeFixture]::IsIconic($hwnd)
        $after=[NativeFixture]::IsWindowVisible($companion)-and -not [NativeFixture]::IsIconic($companion)
        $topmost=([NativeFixture]::GetWindowLong($companion,-20) -band 8) -ne 0
        [void][NativeFixture]::ShowWindow($hwnd,4)
        $restored=-not [NativeFixture]::IsIconic($hwnd)
        $aboveRestored=[NativeFixture]::Above($companion,$hwnd)
        $passive=([NativeFixture]::GetWindowLong($companion,-20) -band 0x08000000) -ne 0
        $nonActivating=[NativeFixture]::GetForegroundWindow() -ne $companion
        @{before=$before;after=$after;ordinaryWindowMinimized=$minimized;ordinaryWindowRestored=$restored;topmost=$topmost;boundsOverlap=$overlap;aboveOrdinaryBefore=$aboveBefore;aboveOrdinaryRestored=$aboveRestored;noForegroundSteal=$nonActivating;nonActivatingStyle=$passive}|ConvertTo-Json -Compress
      } finally {$fixture.Close()}
      [Windows.Threading.Dispatcher]::CurrentDispatcher.InvokeShutdown()
      exit 0
    `],{encoding:'utf8',windowsHide:true,timeout:20000}));
    assert.deepEqual(proof,{before:true,after:true,ordinaryWindowMinimized:true,ordinaryWindowRestored:true,topmost:true,boundsOverlap:true,aboveOrdinaryBefore:true,aboveOrdinaryRestored:true,noForegroundSteal:true,nonActivatingStyle:true});
    // Test accessibility invocation after the passive-window proof: UIA Invoke
    // is an explicit action and may give its target focus independently of
    // WM_MOUSEACTIVATE. Do not contaminate the idle/drag z-order assertion.
    await assertNavigationMarker('Review approvals','approvals',{response:'approval-changed',expected:'Approval changed. Open Seneschal.'});
    await controller.act({action:'update',state:'idle',...presence,workspaceFocused:false});
    await sleep(700);
    assert.equal(nativeElement('Review approvals'),true);
    assert.equal(nativeElement('Review approvals',false,true),false,'idle review is visibly unavailable');
    await assertNavigationMarker('Open Seneschal','workspace',{response:'timeout'});
    await assertNavigationMarker('Open Seneschal','workspace');
    await assertNavigationMarker('Open Seneschal','workspace');
    await controller.act({action:'update',state:'working',motion:false,language:'fa',style:'minimal'});
    await sleep(900);
    assert.equal((await controller.act({action:'status'})).active,true);
    await controller.act({action:'update',state:'turn-ended',style:'professional'});
    await sleep(900);
    assert.equal((await controller.act({action:'status'})).active,true);
    const manifest=JSON.parse(fs.readFileSync(path.join(root,'scripts','desktop-companion-assets','manifest.json'),'utf8'));
    if(manifest.version===2) {
      for(const [state,label,style] of [['reading','Reading files','expressive'],['researching','Researching','professional'],['building','Building','minimal'],['planning','Planning','expressive']]) {
        await controller.act({action:'update',state,style});
        await sleep(1200);
        assert.equal((await controller.act({action:'status'})).active,true);
        assert.equal(nativeElement(label),true);
      }
    }
    // The non-activating overlay can still be closed through its own button.
    // UI automation targets only our fixture's own process/window.
    assert.equal(nativeElement('Close desktop companion',true),true);
    for(let i=0;i<30&&(await controller.act({action:'status'})).active;i++)await sleep(100);
    const closed=await controller.act({action:'status'});
    assert.equal(closed.active,false); assert.equal(closed.enabled,false,'native Close clears the saved opt-in');
    // Starting from a fresh, focused workspace must produce a hidden-but-ready
    // native window. A later blur restores that very same passive HWND.
    assert.equal((await controller.act({action:'start',state:'idle',...presence})).active,true);
    await waitVisibility(false);
    const initialHidden=nativeWindow();
    assert.equal(initialHidden.visible,false); assert.equal(initialHidden.foreground,false);
    await controller.act({action:'update',state:'working',...presence,workspaceFocused:false});
    await waitVisibility(true);
    assert.deepEqual(nativeWindow(),{handle:initialHidden.handle,visible:true,iconic:false,foreground:false});
    // A shell-like minimize/hide applies only to our synthetic helper. It may
    // recover once during the same unfocused lease; no global desktop action.
    nativeWindow('minimize'); await sleep(1300); await waitVisibility(true);
    assert.deepEqual(nativeWindow(),{handle:initialHidden.handle,visible:true,iconic:false,foreground:false});
    nativeWindow('hide'); await sleep(1300); await waitVisibility(true);
    assert.deepEqual(nativeWindow(),{handle:initialHidden.handle,visible:true,iconic:false,foreground:false});
    await controller.act({action:'stop'});
    console.log(JSON.stringify({...proof,...timing,...input,foregroundSuppression:true,restoresSameWindow:true,initialHiddenReady:true,explicitCloseClearsPreference:true,passiveRecovery:true,navigationShortcuts:true}));
  } finally {
    controller.dispose();
    if(child&&child.exitCode===null)await new Promise(resolve=>child.once('exit',resolve));
    if(errors) console.error(errors);
    try {fs.rmdirSync(directory);}catch{}
  }
})().catch(error=>{console.error(error);process.exitCode=1;});
