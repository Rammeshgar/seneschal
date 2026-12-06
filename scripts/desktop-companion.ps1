param(
  [Parameter(Mandatory=$true)][string]$LeaseDirectory,
  [Parameter(Mandatory=$true)][int]$HostProcessId,
  [Parameter(Mandatory=$true)][long]$HostStartedMs
)

# Only the user's Windows desktop. This process has no webview, network,
# credentials, conversation routing, system management or agent action controls.
# An explicit Talk click may capture and play one bounded voice turn through
# this already active lease. No background microphone or automatic relistening.
$ErrorActionPreference = 'Stop'
Add-Type -AssemblyName PresentationFramework, PresentationCore, WindowsBase
# WPF ShowActivated=False only governs the initial Show. Windows may otherwise
# choose the topmost helper when an unrelated foreground app is minimized.
# Apply a passive overlay style to this window alone, never to other HWNDs.
Add-Type -TypeDefinition @'
using System;
using System.Runtime.InteropServices;
public static class SeneschalPassiveWindow {
    [DllImport("user32.dll", EntryPoint="GetWindowLongW")] private static extern int GetWindowLong(IntPtr h, int index);
    [DllImport("user32.dll", EntryPoint="SetWindowLongW", SetLastError=true)] private static extern int SetWindowLong(IntPtr h, int index, int style);
    [DllImport("user32.dll", SetLastError=true)] private static extern bool SetWindowPos(IntPtr h, IntPtr z, int x, int y, int width, int height, uint flags);
    [DllImport("user32.dll")] private static extern bool IsWindowVisible(IntPtr h);
    [DllImport("user32.dll")] private static extern bool IsIconic(IntPtr h);
    [DllImport("user32.dll")] private static extern bool ShowWindow(IntPtr h, int command);
    [DllImport("user32.dll")] private static extern bool GetWindowRect(IntPtr h, out NativeRect rectangle);
    [DllImport("user32.dll")] private static extern bool GetCursorPos(out NativePoint point);
    [DllImport("user32.dll")] private static extern short GetAsyncKeyState(int key);
    [DllImport("user32.dll")] private static extern int GetSystemMetrics(int index);
    [DllImport("user32.dll")] private static extern uint GetDpiForWindow(IntPtr h);
    [DllImport("user32.dll")] private static extern IntPtr MonitorFromPoint(NativePoint point, uint flags);
    [DllImport("user32.dll")] private static extern IntPtr MonitorFromRect(ref NativeRect rectangle, uint flags);
    [DllImport("user32.dll", EntryPoint="GetMonitorInfoW", ExactSpelling=true)] private static extern bool GetMonitorInfo(IntPtr monitor, ref MonitorInformation information);
    [DllImport("dwmapi.dll")] private static extern int DwmGetWindowAttribute(IntPtr h, int attribute, out int value, int size);
    [DllImport("kernel32.dll", EntryPoint="MoveFileExW", CharSet=CharSet.Unicode, ExactSpelling=true, SetLastError=true)] public static extern bool MoveFileEx(string from, string to, int flags);
    public static bool SetPassive(IntPtr h) {
        const int ExtendedStyle = -20, NoActivate = 0x08000000;
        int style=GetWindowLong(h, ExtendedStyle);
        SetWindowLong(h, ExtendedStyle, style | NoActivate);
        // SWP_FRAMECHANGED | NOACTIVATE | NOZORDER | NOMOVE | NOSIZE
        SetWindowPos(h, IntPtr.Zero, 0, 0, 0, 0, 0x37);
        return (GetWindowLong(h,ExtendedStyle) & NoActivate) != 0;
    }
    // Keep the native ref bool signature: PowerShell's ScriptBlock-to-delegate
    // adapter passes the value itself to an untyped parameter, not a PSReference.
    // Writing .Value there threw on the first real WM_MOUSEACTIVATE, before drag.
    public static IntPtr HandleMouseActivate(IntPtr hwnd, int message, IntPtr wParam, IntPtr lParam, ref bool handled) {
        if (message == 0x0021) {
            handled = true;
            return new IntPtr(3); // WM_MOUSEACTIVATE / MA_NOACTIVATE (do not discard the click)
        }
        return IntPtr.Zero;
    }
    private static bool IsCloaked(IntPtr h) {
        int cloaked;
        return DwmGetWindowAttribute(h, 14, out cloaked, sizeof(int)) == 0 && cloaked != 0;
    }
    public static bool IsShown(IntPtr h) {
        return h != IntPtr.Zero && IsWindowVisible(h) && !IsIconic(h) && !IsCloaked(h);
    }
    public static bool CanRecover(IntPtr h) {
        return h != IntPtr.Zero && !IsCloaked(h) && (!IsWindowVisible(h) || IsIconic(h));
    }
    public static void RestoreTopmost(IntPtr h) {
        // HWND_TOPMOST; SWP_NOMOVE | NOSIZE | NOACTIVATE. Only on our own reveal.
        SetWindowPos(h, new IntPtr(-1), 0, 0, 0, 0, 0x13);
    }
    public static void RestoreVisible(IntPtr h) {
        // SW_SHOWNOACTIVATE; recover only our own hidden/restored passive HWND.
        ShowWindow(h, 4);
        RestoreTopmost(h);
    }

    [StructLayout(LayoutKind.Sequential)] public struct NativePoint {
        public int X, Y;
        public NativePoint(int x, int y) { X=x; Y=y; }
    }
    [StructLayout(LayoutKind.Sequential)] public struct NativeRect {
        public int Left, Top, Right, Bottom;
        public NativeRect(int left, int top, int right, int bottom) { Left=left; Top=top; Right=right; Bottom=bottom; }
        public int Width { get { return Right - Left; } }
        public int Height { get { return Bottom - Top; } }
    }
    [StructLayout(LayoutKind.Sequential)] private struct MonitorInformation {
        public int Size;
        public NativeRect Monitor, Work;
        public uint Flags;
    }
    private static bool TryWorkArea(IntPtr monitor, out NativeRect area) {
        MonitorInformation information = new MonitorInformation();
        information.Size = Marshal.SizeOf(typeof(MonitorInformation));
        area = new NativeRect();
        if (monitor == IntPtr.Zero || !GetMonitorInfo(monitor, ref information)) return false;
        area = information.Work;
        return area.Width > 0 && area.Height > 0;
    }
    private static uint WindowDpi(IntPtr h) {
        try { return GetDpiForWindow(h); } catch (EntryPointNotFoundException) { return 0; }
    }
    private static int Clamp(int value, int lower, int upper) {
        return Math.Max(lower, Math.Min(value, Math.Max(lower, upper)));
    }
    public static NativeRect ConstrainGeometry(string zone, NativeRect start, NativeRect work, NativePoint pointerStart, NativePoint pointer, int minWidth, int minHeight, int maxWidth, int maxHeight, double dpiRatio) {
        int left, top, width, height;
        int dx=pointer.X-pointerStart.X, dy=pointer.Y-pointerStart.Y;
        if (zone=="Move") {
            width=Clamp((int)Math.Round(start.Width*dpiRatio),1,work.Width);
            height=Clamp((int)Math.Round(start.Height*dpiRatio),1,work.Height);
            // Keep the relative point under the cursor if a destination monitor is
            // smaller or Windows reports a per-monitor DPI change during the move.
            int offsetX=(int)Math.Round((pointerStart.X-start.Left)*(double)width/start.Width);
            int offsetY=(int)Math.Round((pointerStart.Y-start.Top)*(double)height/start.Height);
            left=Clamp(pointer.X-offsetX,work.Left,work.Right-width);
            top=Clamp(pointer.Y-offsetY,work.Top,work.Bottom-height);
        } else {
            int minW=Math.Min(minWidth,work.Width), minH=Math.Min(minHeight,work.Height);
            int maxW=Math.Min(maxWidth,work.Width), maxH=Math.Min(maxHeight,work.Height);
            if (zone.IndexOf('W')>=0) {
                int right=Clamp(start.Right,work.Left+minW,work.Right);
                width=Clamp(start.Width-dx,minW,Math.Min(maxW,right-work.Left)); left=right-width;
            } else {
                int desired=zone.IndexOf('E')>=0 ? start.Width+dx : start.Width;
                left=Clamp(start.Left,work.Left,work.Right-minW);
                width=Clamp(desired,minW,Math.Min(maxW,work.Right-left));
            }
            if (zone.IndexOf('N')>=0) {
                int bottom=Clamp(start.Bottom,work.Top+minH,work.Bottom);
                height=Clamp(start.Height-dy,minH,Math.Min(maxH,bottom-work.Top)); top=bottom-height;
            } else {
                int desired=zone.IndexOf('S')>=0 ? start.Height+dy : start.Height;
                top=Clamp(start.Top,work.Top,work.Bottom-minH);
                height=Clamp(desired,minH,Math.Min(maxH,work.Bottom-top));
            }
        }
        return new NativeRect(left,top,left+width,top+height);
    }
    public static bool IsPrimaryButtonDown() {
        // GetAsyncKeyState reports physical buttons; honor a swapped primary button.
        // Called only during a gesture begun on this companion, not in the idle timer.
        return (GetAsyncKeyState(GetSystemMetrics(23) != 0 ? 2 : 1) & 0x8000) != 0;
    }
    public sealed class GeometryOperation {
        private readonly IntPtr h;
        private readonly string zone;
        private readonly NativeRect start;
        private readonly NativePoint pointerStart;
        private readonly int minWidth, minHeight, maxWidth, maxHeight, thresholdX, thresholdY;
        private readonly uint initialDpi;
        private bool moving;

        private GeometryOperation(IntPtr handle, string region, NativeRect bounds, NativePoint pointer, double width, double height, double minimumWidth, double minimumHeight, double maximumWidth, double maximumHeight) {
            h=handle; zone=region; start=bounds; pointerStart=pointer; initialDpi=WindowDpi(h);
            // The rectangle and cursor share Win32 screen coordinates. Convert the WPF
            // size limits (DIPs) once from our real rectangle, rather than assuming 96 DPI.
            double scaleX=bounds.Width/width, scaleY=bounds.Height/height;
            minWidth=Math.Max(1, (int)Math.Ceiling(minimumWidth*scaleX));
            minHeight=Math.Max(1, (int)Math.Ceiling(minimumHeight*scaleY));
            maxWidth=Math.Max(minWidth, (int)Math.Floor(maximumWidth*scaleX));
            maxHeight=Math.Max(minHeight, (int)Math.Floor(maximumHeight*scaleY));
            thresholdX=Math.Max(1,(int)Math.Round(3*scaleX));
            thresholdY=Math.Max(1,(int)Math.Round(3*scaleY));
        }
        internal static GeometryOperation TryCreate(IntPtr h, string zone, double width, double height, double minimumWidth, double minimumHeight, double maximumWidth, double maximumHeight) {
            NativeRect bounds; NativePoint pointer;
            if (h == IntPtr.Zero || width <= 0 || height <= 0 || !GetWindowRect(h, out bounds) || bounds.Width <= 0 || bounds.Height <= 0 || !GetCursorPos(out pointer)) return null;
            switch(zone) { case "Move": case "N": case "NE": case "E": case "SE": case "S": case "SW": case "W": case "NW": break; default: return null; }
            return new GeometryOperation(h, zone, bounds, pointer, width, height, minimumWidth, minimumHeight, maximumWidth, maximumHeight);
        }
        public void Update() {
            NativePoint pointer;
            if (GetCursorPos(out pointer)) ApplyPointer(pointer);
        }
        private void ApplyPointer(NativePoint pointer) {
            NativeRect work, current;
            if (!GetWindowRect(h, out current)) return;
            int dx=pointer.X-pointerStart.X, dy=pointer.Y-pointerStart.Y;
            if (!moving && Math.Abs(dx)<thresholdX && Math.Abs(dy)<thresholdY) return;
            moving=true;
            NativeRect initial=start;
            // The cursor chooses the destination when moving; the opposite edge stays
            // anchored on the starting monitor when resizing. Work area excludes taskbars.
            IntPtr monitor=zone=="Move" ? MonitorFromPoint(pointer, 2) : MonitorFromRect(ref initial, 2);
            if (!TryWorkArea(monitor, out work)) return;
            uint dpi=WindowDpi(h);
            double ratio=initialDpi>0 && dpi>0 ? (double)dpi/initialDpi : 1.0;
            NativeRect next=ConstrainGeometry(zone,start,work,pointerStart,pointer,minWidth,minHeight,maxWidth,maxHeight,ratio);
            if (current.Left==next.Left && current.Top==next.Top && current.Width==next.Width && current.Height==next.Height) return;
            // SWP_NOACTIVATE | SWP_NOZORDER. Do not steal focus or change any other window.
            SetWindowPos(h, IntPtr.Zero, next.Left, next.Top, next.Width, next.Height, 0x14);
        }
    }
    public static GeometryOperation BeginGeometry(IntPtr h, string zone, double width, double height, double minimumWidth, double minimumHeight, double maximumWidth, double maximumHeight) {
        return GeometryOperation.TryCreate(h, zone, width, height, minimumWidth, minimumHeight, maximumWidth, maximumHeight);
    }
}
'@
$lease = [IO.Path]::GetFullPath($LeaseDirectory)
$leaseItem = Get-Item -LiteralPath $lease
if (-not $leaseItem.PSIsContainer -or $leaseItem.Name -notmatch '^desktop-companion-[A-Za-z0-9]{6}$' -or ($leaseItem.Attributes -band [IO.FileAttributes]::ReparsePoint)) { throw 'Invalid desktop companion lease.' }
$statusPath = Join-Path $lease 'status.json'
$readyPath = Join-Path $lease 'ready.txt'
$visibilityPath = Join-Path $lease 'visibility.json'
$visibilityPending = Join-Path $lease 'visibility.pending'
$closedPath = Join-Path $lease 'closed.txt'
$navigationPath = Join-Path $lease 'navigation.json'
$navigationPending = Join-Path $lease 'navigation.pending'
$navigationResultPath = Join-Path $lease 'navigation-result.json'
$talkCommandPath = Join-Path $lease 'talk-command.json'
$talkCommandPending = Join-Path $lease 'talk-command.pending'
$talkStatePath = Join-Path $lease 'talk-state.json'
$assetDirectory = Join-Path $PSScriptRoot 'desktop-companion-assets'
$manifest = [IO.File]::ReadAllText((Join-Path $assetDirectory 'manifest.json')) | ConvertFrom-Json
if ($manifest.version -notin @(1,2) -or $manifest.frameSize -notin @(224,256) -or $manifest.columns -ne 8) { throw 'Missing or incompatible Seneschal desktop animation assets.' }
$atlasFps = if ($manifest.version -eq 2) { [int]$manifest.fps } else { 12 }
if ($atlasFps -lt 12 -or $atlasFps -gt 24) { throw 'Invalid mascot animation rate.' }

$labels = @{
  'idle' = 'Idle'; 'working' = 'Agent working'; 'reading' = 'Reading files'; 'researching' = 'Researching'; 'building' = 'Building'; 'planning' = 'Planning'; 'using-tools' = 'Using tools'; 'tool-finished' = 'Tool finished';
  'awaiting-approval' = 'Approval needed'; 'awaiting-answer' = 'Your answer is needed'; 'turn-ended' = 'Turn finished';
  'error' = 'Something went wrong'; 'retrying' = 'Retrying'; 'reconnecting' = 'Connection unavailable';
  'listening' = 'Listening'; 'speaking' = 'Speaking'; 'preparing-voice' = 'Preparing voice'; 'transcribing' = 'Transcribing speech';
  'ready' = 'Ready'; 'mic-muted' = 'Microphone muted'; 'thinking' = 'Thinking';
  'hint' = 'Live status on this PC'; 'close' = 'Close desktop companion'; 'stale' = 'Waiting for current status'
}
$fa = @'
{"idle":"\u0622\u0645\u0627\u062f\u0647","working":"\u062f\u0633\u062a\u06cc\u0627\u0631 \u062f\u0631 \u062d\u0627\u0644 \u06a9\u0627\u0631 \u0627\u0633\u062a","using-tools":"\u062f\u0631 \u062d\u0627\u0644 \u0627\u0633\u062a\u0641\u0627\u062f\u0647 \u0627\u0632 \u0627\u0628\u0632\u0627\u0631","tool-finished":"\u0627\u0628\u0632\u0627\u0631 \u06a9\u0627\u0631 \u0631\u0627 \u062a\u0645\u0627\u0645 \u06a9\u0631\u062f","awaiting-approval":"\u0645\u062c\u0648\u0632 \u0644\u0627\u0632\u0645 \u0627\u0633\u062a","awaiting-answer":"\u0645\u0646\u062a\u0638\u0631 \u067e\u0627\u0633\u062e \u0634\u0645\u0627","turn-ended":"\u06a9\u0627\u0631 \u06af\u0641\u062a\u06af\u0648 \u062a\u0645\u0627\u0645 \u0634\u062f","error":"\u062e\u0637\u0627\u06cc\u06cc \u0631\u062e \u062f\u0627\u062f","retrying":"\u062f\u0631 \u062d\u0627\u0644 \u062a\u0644\u0627\u0634 \u062f\u0648\u0628\u0627\u0631\u0647","reconnecting":"\u062f\u0631 \u062d\u0627\u0644 \u0627\u062a\u0635\u0627\u0644 \u062f\u0648\u0628\u0627\u0631\u0647","listening":"\u062f\u0631 \u062d\u0627\u0644 \u0634\u0646\u06cc\u062f\u0646","speaking":"\u062f\u0631 \u062d\u0627\u0644 \u0635\u062d\u0628\u062a","preparing-voice":"\u0622\u0645\u0627\u062f\u0647\u200c\u0633\u0627\u0632\u06cc \u0635\u062f\u0627","transcribing":"\u062f\u0631 \u062d\u0627\u0644 \u0646\u0648\u0634\u062a\u0646 \u06af\u0641\u062a\u0627\u0631","ready":"\u0622\u0645\u0627\u062f\u0647","mic-muted":"\u0645\u06cc\u06a9\u0631\u0648\u0641\u0648\u0646 \u062e\u0627\u0645\u0648\u0634 \u0627\u0633\u062a","thinking":"\u062f\u0631 \u062d\u0627\u0644 \u0641\u06a9\u0631 \u06a9\u0631\u062f\u0646","hint":"\u0648\u0636\u0639\u06cc\u062a \u0632\u0646\u062f\u0647 \u00b7 \u0631\u0627\u06cc\u0627\u0646\u0647","close":"\u0628\u0633\u062a\u0646 \u0647\u0645\u0631\u0627\u0647 \u0631\u0648\u0645\u06cc\u0632\u06cc","stale":"\u0627\u0631\u062a\u0628\u0627\u0637 \u0645\u0648\u0642\u062a\u0627\u064b \u0642\u0637\u0639 \u0634\u062f\u0647"}
'@ | ConvertFrom-Json
$activityFa = '{"reading":"\u062f\u0631 \u062d\u0627\u0644 \u062e\u0648\u0627\u0646\u062f\u0646","researching":"\u062f\u0631 \u062d\u0627\u0644 \u067e\u0698\u0648\u0647\u0634","building":"\u062f\u0631 \u062d\u0627\u0644 \u0633\u0627\u062e\u062a\u0646","planning":"\u062f\u0631 \u062d\u0627\u0644 \u0628\u0631\u0646\u0627\u0645\u0647\u200c\u0631\u06cc\u0632\u06cc"}' | ConvertFrom-Json
foreach ($property in $activityFa.PSObject.Properties) { $fa | Add-Member -NotePropertyName $property.Name -NotePropertyValue $property.Value }
$shortcutLabels = @{
  talk = 'Talk'; approvals = 'Review approvals'; open = 'Open Seneschal';
  talkHelp = 'Speak directly to the desktop mascot. One voice turn per click.';
  reviewHelp = 'Open Seneschal to review a pending approval. No decision is sent.';
  reviewIdle = 'No pending approval reported.';
  opening = 'Opening in Seneschal...'; failed = 'Could not open. Try again.';
  requestedVoice = 'Browser requested. Choose Talk in Seneschal.';
  requestedWorkspace = 'Browser requested. Check your window.';
  requestedApproval = 'Browser requested. Review in Seneschal.';
  notVisible = 'Could not confirm visibility. Try again.';
  rateLimited = 'Please wait a moment, then try again.';
  approvalChanged = 'Approval changed. Open Seneschal.';
  staleIntent = 'Request expired. Try again.';
  noResponse = 'Host did not respond. Try again.'
}
$shortcutFa = '{"talk":"\u06af\u0641\u062a\u200c\u0648\u06af\u0648","approvals":"\u0628\u0631\u0631\u0633\u06cc \u0645\u062c\u0648\u0632","open":"\u0628\u0627\u0632 \u06a9\u0631\u062f\u0646 Seneschal","talkHelp":"\u06a9\u0646\u062a\u0631\u0644\u200c\u0647\u0627\u06cc \u0635\u062f\u0627 \u0631\u0627 \u062f\u0631 Seneschal \u0628\u0627\u0632 \u06a9\u0646\u06cc\u062f. \u0645\u06cc\u06a9\u0631\u0648\u0641\u0648\u0646 \u0641\u0642\u0637 \u0628\u0627 \u0627\u0646\u062a\u062e\u0627\u0628 \u0634\u0645\u0627 \u0631\u0648\u0634\u0646 \u0645\u06cc\u200c\u0634\u0648\u062f.","reviewHelp":"\u062f\u0631\u062e\u0648\u0627\u0633\u062a \u0645\u062c\u0648\u0632 \u0631\u0627 \u062f\u0631 Seneschal \u0628\u0631\u0631\u0633\u06cc \u06a9\u0646\u06cc\u062f. \u062a\u0635\u0645\u06cc\u0645\u06cc \u0627\u0631\u0633\u0627\u0644 \u0646\u0645\u06cc\u200c\u0634\u0648\u062f.","reviewIdle":"\u0645\u062c\u0648\u0632 \u0645\u0646\u062a\u0638\u0631\u06cc \u06af\u0632\u0627\u0631\u0634 \u0646\u0634\u062f\u0647 \u0627\u0633\u062a.","opening":"\u062f\u0631 \u062d\u0627\u0644 \u0628\u0627\u0632 \u06a9\u0631\u062f\u0646 Seneschal...","failed":"\u0628\u0627\u0632 \u0646\u0634\u062f. \u062f\u0648\u0628\u0627\u0631\u0647 \u0627\u0645\u062a\u062d\u0627\u0646 \u06a9\u0646\u06cc\u062f."}' | ConvertFrom-Json
$shortcutFeedbackFa = '{"requestedVoice":"\u062f\u0631\u062e\u0648\u0627\u0633\u062a \u0645\u0631\u0648\u0631\u06af\u0631 \u0627\u0631\u0633\u0627\u0644 \u0634\u062f\u061b Talk \u0631\u0627 \u062f\u0631 Seneschal \u0627\u0646\u062a\u062e\u0627\u0628 \u06a9\u0646\u06cc\u062f.","requestedWorkspace":"\u062f\u0631\u062e\u0648\u0627\u0633\u062a \u0628\u0627\u0632 \u06a9\u0631\u062f\u0646 \u0645\u0631\u0648\u0631\u06af\u0631 \u0627\u0631\u0633\u0627\u0644 \u0634\u062f.","requestedApproval":"\u062f\u0631\u062e\u0648\u0627\u0633\u062a \u0645\u0631\u0648\u0631\u06af\u0631 \u0627\u0631\u0633\u0627\u0644 \u0634\u062f\u061b \u0645\u062c\u0648\u0632\u0647\u0627 \u0631\u0627 \u0628\u0631\u0631\u0633\u06cc \u06a9\u0646\u06cc\u062f.","notVisible":"\u0646\u0645\u0627\u06cc\u0627\u0646 \u0628\u0648\u062f\u0646 \u067e\u0646\u062c\u0631\u0647 \u062a\u0623\u06cc\u06cc\u062f \u0646\u0634\u062f. \u062f\u0648\u0628\u0627\u0631\u0647 \u062a\u0644\u0627\u0634 \u06a9\u0646\u06cc\u062f.","rateLimited":"\u06a9\u0645\u06cc \u0635\u0628\u0631 \u06a9\u0646\u06cc\u062f \u0648 \u062f\u0648\u0628\u0627\u0631\u0647 \u062a\u0644\u0627\u0634 \u06a9\u0646\u06cc\u062f.","approvalChanged":"\u0648\u0636\u0639\u06cc\u062a \u0645\u062c\u0648\u0632 \u062a\u063a\u06cc\u06cc\u0631 \u06a9\u0631\u062f. Seneschal \u0631\u0627 \u0628\u0627\u0632 \u06a9\u0646\u06cc\u062f.","staleIntent":"\u0632\u0645\u0627\u0646 \u062f\u0631\u062e\u0648\u0627\u0633\u062a \u062a\u0645\u0627\u0645 \u0634\u062f. \u062f\u0648\u0628\u0627\u0631\u0647 \u062a\u0644\u0627\u0634 \u06a9\u0646\u06cc\u062f.","noResponse":"\u067e\u0627\u0633\u062e\u06cc \u062f\u0631\u06cc\u0627\u0641\u062a \u0646\u0634\u062f. \u062f\u0648\u0628\u0627\u0631\u0647 \u062a\u0644\u0627\u0634 \u06a9\u0646\u06cc\u062f."}' | ConvertFrom-Json
foreach ($property in $shortcutFeedbackFa.PSObject.Properties) { $shortcutFa | Add-Member -NotePropertyName $property.Name -NotePropertyValue $property.Value }
$talkLabels = @{
  stop='Stop Talk'; stopHelp='Stop recording or speaking. A task already sent may keep running.';
  preparing='Preparing Talk...'; listeningWindows='Listening - Windows'; listeningNvidia='Listening - NVIDIA';
  listeningHelpWindows='Local microphone is active. Stop cancels; no cloud speech is used.';
  listeningHelpNvidia='Microphone is active. Audio will use your selected NVIDIA cloud consent.';
  processing='Thinking'; processingHelp='Waiting for your current conversation. Stop cancels Talk.';
  speakingWindows='Speaking - Windows'; speakingNvidia='Speaking - NVIDIA'; speakingHelp='Stop to silence this reply.';
  complete='Talk finished. Click Talk to speak again.'; stopped='Talk stopped. A message already sent may keep running.';
  cancelled='Talk cancelled.'; failed='Talk could not finish. Check your conversation and Voice settings.';
  notVisible='The desktop mascot is not visible. Try again.'; noSpeech='No speech detected. Click Talk to try again.';
  captureError='Microphone or local Windows speech is unavailable. Check your microphone and Voice settings.';
  playbackError='Reply audio is unavailable. The chat reply is not lost.';
  timeout='Talk did not finish in time. Check your conversation before trying again.';
  approval='Approval needed. Review it in Seneschal.'; question='Your answer is needed. Open Seneschal.';
}
$talkFa = '{"stop":"\u062a\u0648\u0642\u0641 \u06af\u0641\u062a\u200c\u0648\u06af\u0648","preparing":"\u0622\u0645\u0627\u062f\u0647\u200c\u0633\u0627\u0632\u06cc \u06af\u0641\u062a\u200c\u0648\u06af\u0648","listeningWindows":"\u062f\u0631 \u062d\u0627\u0644 \u06af\u0648\u0634 \u062f\u0627\u062f\u0646 - Windows","listeningNvidia":"\u062f\u0631 \u062d\u0627\u0644 \u06af\u0648\u0634 \u062f\u0627\u062f\u0646 - NVIDIA","processing":"\u062f\u0631 \u062d\u0627\u0644 \u0641\u06a9\u0631 \u06a9\u0631\u062f\u0646","speakingWindows":"\u062f\u0631 \u062d\u0627\u0644 \u0635\u062d\u0628\u062a - Windows","speakingNvidia":"\u062f\u0631 \u062d\u0627\u0644 \u0635\u062d\u0628\u062a - NVIDIA","stopped":"\u06af\u0641\u062a\u200c\u0648\u06af\u0648 \u0645\u062a\u0648\u0642\u0641 \u0634\u062f","complete":"\u06af\u0641\u062a\u200c\u0648\u06af\u0648 \u062a\u0645\u0627\u0645 \u0634\u062f","cancelled":"\u06af\u0641\u062a\u200c\u0648\u06af\u0648 \u0644\u063a\u0648 \u0634\u062f","noSpeech":"\u0635\u062f\u0627\u06cc\u06cc \u062a\u0634\u062e\u06cc\u0635 \u062f\u0627\u062f\u0647 \u0646\u0634\u062f"}' | ConvertFrom-Json
$shortcutFa.talkHelp = ('{"text":"\u0645\u0633\u062a\u0642\u06cc\u0645\u0627\u064b \u0628\u0627 \u0647\u0645\u0631\u0627\u0647 \u0635\u062d\u0628\u062a \u06a9\u0646\u06cc\u062f. \u0647\u0631 \u06a9\u0644\u06cc\u06a9 \u06cc\u06a9 \u0646\u0648\u0628\u062a \u06af\u0641\u062a\u200c\u0648\u06af\u0648\u0633\u062a."}' | ConvertFrom-Json).text
$talkHostMessages = @(
  'Speech could not be recognized. Try Talk again.', 'Message delivery could not be confirmed. Check the conversation before retrying.',
  'The current reply could not be read. Check the conversation.', 'Conversation or voice settings changed. Talk stopped.',
  'Voice playback is unavailable. The chat reply is not lost.', 'The conversation needs approval. Review it in Seneschal.',
  'The conversation needs your answer. Review it in Seneschal.', 'The conversation requires review. Open Seneschal first.',
  'No speech recognized. Try Talk again.', 'Desktop Talk needs the visible mascot. Try again.', 'Please wait a moment, then try Talk.',
  'Your microphone is muted in Seneschal.', 'Accept NVIDIA cloud-audio consent in Voice before using Talk.',
  'Select an idle conversation and model in Seneschal first.', 'Desktop microphone audio was unavailable. Try Talk again.',
  'Desktop Talk timed out. The conversation was not automatically cancelled.'
)
$clipMap = @{'ready'='idle'; 'transcribing'='preparing-voice'}
if ($manifest.version -eq 1) { $clipMap['mic-muted']='idle'; $clipMap['thinking']='working'; $clipMap['retrying']='reconnecting' }
$script:currentClip = ''
$script:displayState = ''
$script:language = 'en'
$script:motion = $true
$script:motionRequested = $true
$script:style = 'expressive'
$script:stale = $false
$script:lastHostCheck = 0L
$script:leaseTime = 0L
$script:frame = -1
$script:frames = @()
$script:durationMs = 0
$script:entryFrames = 0
$script:entryDurationMs = 0
$script:loopFrames = 0
$script:loopDurationMs = 0
$script:staticFrame = 0
$script:previousClip = $null
$script:atlasCache = [Collections.Specialized.OrderedDictionary]::new()
$script:mouthFrames = @()
$script:browserMouth = $null
$script:mouthOpening = 0.0
$script:workspaceFocused = $false
$script:presenceInitialized = $false
$script:shown = $false
$script:windowHandle = [IntPtr]::Zero
$script:lastVisibilityAt = 0L
$script:unexpectedHiddenAt = 0L
$script:revealAttempted = $false
$script:geometryOperation = $null
$script:geometryZone = ''
$clock = [Diagnostics.Stopwatch]::StartNew()

function Host-IsAlive {
  try {
    $hostProcess = Get-Process -Id $HostProcessId -ErrorAction Stop
    try { return ([Math]::Abs(([DateTimeOffset]$hostProcess.StartTime.ToUniversalTime()).ToUnixTimeMilliseconds() - $HostStartedMs) -lt 30000) }
    finally { $hostProcess.Dispose() }
  } catch { return $false }
}

function Read-Snapshot {
  # Sharing deletion permits the host's tiny atomic rename even during a read.
  try {
    $stream = [IO.File]::Open($statusPath, [IO.FileMode]::Open, [IO.FileAccess]::Read, ([IO.FileShare]::ReadWrite -bor [IO.FileShare]::Delete))
    try {
      if ($stream.Length -gt 2048) { return $null }
      $reader = [IO.StreamReader]::new($stream, [Text.Encoding]::UTF8)
      try { $value = $reader.ReadToEnd() | ConvertFrom-Json } finally { $reader.Dispose() }
    } finally { $stream.Dispose() }
    if ($value.version -ne 1 -or -not $labels.ContainsKey([string]$value.state) -or $value.state -in @('hint','close','stale') -or $value.motion -isnot [bool] -or $value.language -notin @('en','fa') -or ($null -ne $value.style -and $value.style -notin @('expressive','professional','minimal'))) { return $null }
    if ($null -eq $value.style) { $value | Add-Member -NotePropertyName 'style' -NotePropertyValue 'expressive' -Force }
    if ($null -eq $value.PSObject.Properties['workspaceFocused']) { $value | Add-Member -NotePropertyName 'workspaceFocused' -NotePropertyValue $false }
    elseif ($value.workspaceFocused -isnot [bool]) { return $null }
    if ($value.issuedAt -isnot [long] -and $value.issuedAt -isnot [int]) { return $null }
    if ($value.mouth -and ($value.state -ne 'speaking' -or ($value.mouth.startedAt -isnot [long] -and $value.mouth.startedAt -isnot [int]) -or $value.mouth.levels -isnot [string] -or $value.mouth.levels -cnotmatch '^[0-9a-f]{1,1200}$')) { return $null }
    return $value
  } catch { return $null }
}

[xml]$xaml = @'
<Window xmlns="http://schemas.microsoft.com/winfx/2006/xaml/presentation" xmlns:x="http://schemas.microsoft.com/winfx/2006/xaml"
        Title="Seneschal Desktop Companion" Width="264" Height="334" MinWidth="228" MinHeight="274" MaxWidth="760" MaxHeight="880" WindowStyle="None" ResizeMode="NoResize"
        ShowInTaskbar="False" ShowActivated="False" Topmost="True" AllowsTransparency="True" Background="Transparent">
  <Window.Resources>
    <Style x:Key="CompanionShortcut" TargetType="Button">
      <Setter Property="Background" Value="#162A33"/><Setter Property="Foreground" Value="#C9E6E4"/>
      <Setter Property="BorderBrush" Value="#36525B"/><Setter Property="BorderThickness" Value="1"/>
      <Setter Property="FontSize" Value="11"/><Setter Property="FontWeight" Value="SemiBold"/>
      <Setter Property="Cursor" Value="Hand"/><Setter Property="Padding" Value="5,4"/>
      <Setter Property="ToolTipService.ShowOnDisabled" Value="True"/>
      <Setter Property="Template">
        <Setter.Value><ControlTemplate TargetType="Button">
          <Border x:Name="ButtonSurface" Background="{TemplateBinding Background}" BorderBrush="{TemplateBinding BorderBrush}" BorderThickness="{TemplateBinding BorderThickness}" CornerRadius="6" Padding="{TemplateBinding Padding}">
            <ContentPresenter HorizontalAlignment="Center" VerticalAlignment="Center" RecognizesAccessKey="True"/>
          </Border>
          <ControlTemplate.Triggers>
            <Trigger Property="IsMouseOver" Value="True"><Setter TargetName="ButtonSurface" Property="BorderBrush" Value="#65D9D5"/></Trigger>
            <Trigger Property="IsPressed" Value="True"><Setter TargetName="ButtonSurface" Property="Opacity" Value="0.72"/></Trigger>
            <Trigger Property="IsKeyboardFocused" Value="True"><Setter TargetName="ButtonSurface" Property="BorderBrush" Value="#65D9D5"/><Setter TargetName="ButtonSurface" Property="BorderThickness" Value="2"/></Trigger>
            <Trigger Property="IsEnabled" Value="False"><Setter TargetName="ButtonSurface" Property="Opacity" Value="0.48"/></Trigger>
          </ControlTemplate.Triggers>
        </ControlTemplate></Setter.Value>
      </Setter>
    </Style>
  </Window.Resources>
  <Grid x:Name="MoveResizeSurface" Background="#01000000">
  <Border Background="#F20C151D" BorderBrush="#40525C" BorderThickness="1" CornerRadius="18" Padding="12">
    <Grid>
      <Grid.RowDefinitions><RowDefinition Height="28"/><RowDefinition Height="*"/><RowDefinition Height="34"/><RowDefinition Height="40"/><RowDefinition Height="Auto" MinHeight="19"/></Grid.RowDefinitions>
      <Grid Background="Transparent">
        <Grid.ColumnDefinitions><ColumnDefinition Width="*"/><ColumnDefinition Width="30"/><ColumnDefinition Width="30"/></Grid.ColumnDefinitions>
        <StackPanel Orientation="Horizontal" VerticalAlignment="Center"><TextBlock Text="SENESCHAL" Foreground="#DDEBE7" FontSize="10" FontWeight="Bold"/><TextBlock Text="  /  DESKTOP" Foreground="#59DCD6" FontSize="10" FontWeight="SemiBold"/></StackPanel>
        <Button Grid.Column="1" x:Name="OpenCompanion" Style="{StaticResource CompanionShortcut}" Width="26" Height="26" FontSize="14" Padding="0" ToolTip="Open Seneschal" AutomationProperties.Name="Open Seneschal" Content="&#x2197;"/>
        <Button Grid.Column="2" x:Name="CloseCompanion" Style="{StaticResource CompanionShortcut}" Width="26" Height="26" Background="#16242C" BorderBrush="#334650" Foreground="#B9CBCB" FontSize="17" Padding="0" ToolTip="Close desktop companion" AutomationProperties.Name="Close desktop companion" Content="&#x00D7;"/>
      </Grid>
      <Grid Grid.Row="1">
        <Viewbox Stretch="Uniform" MaxWidth="450" MaxHeight="450" Margin="16" HorizontalAlignment="Center" VerticalAlignment="Center" IsHitTestVisible="False"><Ellipse Width="149" Height="149"><Ellipse.Fill><RadialGradientBrush><GradientStop Color="#34338686" Offset="0"/><GradientStop Color="#00223F4A" Offset="1"/></RadialGradientBrush></Ellipse.Fill></Ellipse></Viewbox>
         <Grid x:Name="CompanionCurrentPose" IsHitTestVisible="False">
           <Image x:Name="CompanionModel" HorizontalAlignment="Stretch" VerticalAlignment="Stretch" Stretch="Uniform" IsHitTestVisible="False" RenderOptions.BitmapScalingMode="HighQuality" AutomationProperties.Name="Seneschal mascot"/>
           <Image x:Name="CompanionMouth" HorizontalAlignment="Stretch" VerticalAlignment="Stretch" Stretch="Uniform" IsHitTestVisible="False" RenderOptions.BitmapScalingMode="HighQuality" Opacity="0"/>
         </Grid>
        <Image x:Name="CompanionTransition" HorizontalAlignment="Stretch" VerticalAlignment="Stretch" Stretch="Uniform" IsHitTestVisible="False" RenderOptions.BitmapScalingMode="HighQuality" Opacity="0"/>
      </Grid>
      <Border Grid.Row="2" x:Name="StatusBadge" CornerRadius="8" Background="#17282F" Padding="5,3"><TextBlock x:Name="StatusText" Foreground="#68DCD7" FontSize="13" FontWeight="SemiBold" VerticalAlignment="Center" TextAlignment="Center" TextWrapping="Wrap" AutomationProperties.LiveSetting="Polite"/></Border>
      <Grid Grid.Row="3" Margin="0,7,0,2">
        <Grid.ColumnDefinitions><ColumnDefinition Width="*"/><ColumnDefinition Width="6"/><ColumnDefinition Width="*"/></Grid.ColumnDefinitions>
        <Button x:Name="TalkCompanion" Style="{StaticResource CompanionShortcut}" Content="Talk" Background="#17413F" Foreground="#8EF1E8" BorderBrush="#38736F" AutomationProperties.Name="Talk" ToolTip="Speak directly to the desktop mascot. One voice turn per click."/>
        <Button x:Name="ApprovalCompanion" Grid.Column="2" Style="{StaticResource CompanionShortcut}" Content="Review approvals" IsEnabled="False" AutomationProperties.Name="Review approvals" ToolTip="No pending approval reported."/>
      </Grid>
      <TextBlock Grid.Row="4" x:Name="HintText" Foreground="#A5B5B9" FontSize="9.5" HorizontalAlignment="Stretch" VerticalAlignment="Bottom" TextAlignment="Center" TextWrapping="Wrap" Text="Live status on this PC" AutomationProperties.LiveSetting="Polite"/>
    </Grid>
  </Border>
  </Grid>
</Window>
'@
$window = [Windows.Markup.XamlReader]::Load([Xml.XmlNodeReader]::new($xaml))
$script:passiveHook = [Windows.Interop.HwndSourceHook][Delegate]::CreateDelegate(
  [Windows.Interop.HwndSourceHook], [SeneschalPassiveWindow].GetMethod('HandleMouseActivate'))
$window.Add_SourceInitialized({
  $handle = [Windows.Interop.WindowInteropHelper]::new($window).Handle
  if (-not [SeneschalPassiveWindow]::SetPassive($handle)) { throw 'Could not create a non-activating desktop companion.' }
  [Windows.Interop.HwndSource]::FromHwnd($handle).AddHook($script:passiveHook)
})
$image = $window.FindName('CompanionModel')
$currentPose = $window.FindName('CompanionCurrentPose')
$mouthImage = $window.FindName('CompanionMouth')
$transitionImage = $window.FindName('CompanionTransition')
$statusText = $window.FindName('StatusText')
$statusBadge = $window.FindName('StatusBadge')
$hintText = $window.FindName('HintText')
$closeButton = $window.FindName('CloseCompanion')
$openButton = $window.FindName('OpenCompanion')
$talkButton = $window.FindName('TalkCompanion')
$approvalButton = $window.FindName('ApprovalCompanion')
$moveResizeSurface = $window.FindName('MoveResizeSurface')
$brushes = [Windows.Media.BrushConverter]::new()
$area = [Windows.SystemParameters]::WorkArea
$window.Left = [Math]::Max($area.Left, $area.Right - $window.Width - 18)
$window.Top = [Math]::Max($area.Top, $area.Top + 48)

function Get-ResizeZone([Windows.Point]$point, [double]$width, [double]$height, [double]$grip = 8) {
  if ($width -le 0 -or $height -le 0) { return 'Move' }
  $horizontal = if ($point.X -le $grip) { 'W' } elseif ($point.X -ge ($width - $grip)) { 'E' } else { '' }
  $vertical = if ($point.Y -le $grip) { 'N' } elseif ($point.Y -ge ($height - $grip)) { 'S' } else { '' }
  if (-not $horizontal -and -not $vertical) { return 'Move' }
  return ($vertical + $horizontal)
}

function Get-GeometryCursor([string]$zone) {
  switch ($zone) {
    { $_ -in @('N','S') } { return [Windows.Input.Cursors]::SizeNS }
    { $_ -in @('E','W') } { return [Windows.Input.Cursors]::SizeWE }
    { $_ -in @('NE','SW') } { return [Windows.Input.Cursors]::SizeNESW }
    { $_ -in @('NW','SE') } { return [Windows.Input.Cursors]::SizeNWSE }
    default { return [Windows.Input.Cursors]::SizeAll }
  }
}

function Test-InteractiveSource([object]$source) {
  # WPF buttons may be clicked through nested template visuals. Check ancestors,
  # not just OriginalSource, and preserve native behavior for all form controls.
  if ($null -ne $source -and $source -isnot [Windows.DependencyObject]) { return $true }
  while ($null -ne $source -and $source -ne $moveResizeSurface -and $source -ne $window) {
    if ($source -is [Windows.Controls.Control] -or $source -is [Windows.Documents.Hyperlink]) { return $true }
    if ($source -is [Windows.Media.Visual] -or $source -is [Windows.Media.Media3D.Visual3D]) {
      $source = [Windows.Media.VisualTreeHelper]::GetParent($source)
    } elseif ($source -is [Windows.ContentElement]) {
      $parent = [Windows.ContentOperations]::GetParent($source)
      if ($null -eq $parent -and $source -is [Windows.FrameworkContentElement]) { $parent = $source.Parent }
      $source = $parent
    } else { return $false }
  }
  return $false
}

function Begin-CompanionGeometry([string]$zone) {
  if ($null -ne $script:geometryOperation -or -not $window.IsVisible) { return $false }
  $script:geometryOperation = [SeneschalPassiveWindow]::BeginGeometry($script:windowHandle, $zone, $window.ActualWidth, $window.ActualHeight, $window.MinWidth, $window.MinHeight, $window.MaxWidth, $window.MaxHeight)
  if ($null -eq $script:geometryOperation) { return $false }
  $script:geometryZone = $zone
  # A passive, non-foreground window may lose native mouse capture outside its
  # visible region. The short-lived geometry timer continues that same gesture
  # only while the physical primary button is held; it is stopped at release/hide.
  [void]$moveResizeSurface.CaptureMouse()
  $geometryTimer.Start()
  return $true
}

function Update-CompanionGeometry {
  if ($null -eq $script:geometryOperation) { return }
  if (-not $window.IsVisible -or -not [SeneschalPassiveWindow]::IsShown($script:windowHandle)) { End-CompanionGeometry; return }
  $script:geometryOperation.Update()
  if (-not [SeneschalPassiveWindow]::IsPrimaryButtonDown()) { End-CompanionGeometry }
}

function End-CompanionGeometry {
  $script:geometryOperation = $null
  $script:geometryZone = ''
  try { $geometryTimer.Stop() } catch {}
  try { if ($moveResizeSurface.IsMouseCaptured) { $moveResizeSurface.ReleaseMouseCapture() } } catch {}
}

$geometryTimer = [Windows.Threading.DispatcherTimer]::new([Windows.Threading.DispatcherPriority]::Input)
$geometryTimer.Interval = [TimeSpan]::FromMilliseconds(16)
$geometryTimer.Add_Tick({ try { Update-CompanionGeometry } catch { End-CompanionGeometry } })

function Get-Label([string]$key) {
  if ($script:language -eq 'fa') { return [string]$fa.PSObject.Properties[$key].Value }
  return [string]$labels[$key]
}

function Get-ShortcutLabel([string]$key) {
  if ($script:language -eq 'fa') { return [string]$shortcutFa.PSObject.Properties[$key].Value }
  return [string]$shortcutLabels[$key]
}

$script:navigationFeedback = ''
$script:navigationIntent = ''
$script:navigationIssuedAt = 0L
$navigationWaitClock = [Diagnostics.Stopwatch]::new()
$navigationFeedbackTimer = [Windows.Threading.DispatcherTimer]::new()
$navigationFeedbackTimer.Interval = [TimeSpan]::FromMilliseconds(180)

function Show-NavigationFeedback([string]$key) {
  $script:navigationFeedback = $key
  $hintText.Text = if ($key) { Get-ShortcutLabel $key } else { Get-Label 'hint' }
  $hintText.Foreground = $brushes.ConvertFromString($(if ($key -in @('failed','notVisible','rateLimited','approvalChanged','staleIntent','noResponse')) { '#FFD095' } elseif ($key -like 'requested*') { '#8EF1E8' } else { '#A5B5B9' }))
}

function Finish-NavigationFeedback([string]$key) {
  # Leave the actual outcome visible. A new explicit click can retry; we never
  # send another marker or claim that a browser window or microphone is active.
  $navigationFeedbackTimer.Stop()
  $navigationWaitClock.Stop()
  $script:navigationIntent = ''
  Show-NavigationFeedback $key
}

function Read-NavigationResult {
  # Read only one small, fixed, lease-local record, with delete sharing for the
  # host's atomic rename. No URLs, commands, credentials or arbitrary messages.
  try {
    $attributes = [IO.File]::GetAttributes($navigationResultPath)
    if ($attributes -band ([IO.FileAttributes]::ReparsePoint -bor [IO.FileAttributes]::Directory)) { return $null }
    $stream = [IO.File]::Open($navigationResultPath, [IO.FileMode]::Open, [IO.FileAccess]::Read, ([IO.FileShare]::ReadWrite -bor [IO.FileShare]::Delete))
    try {
      $length = $stream.Length
      if ($length -le 0 -or $length -gt 192) { return $null }
      $bytes = [byte[]]::new([int]$length)
      if ($stream.Read($bytes, 0, $bytes.Length) -ne $bytes.Length -or $stream.Length -ne $length) { return $null }
      $json = [Text.Encoding]::UTF8.GetString($bytes)
      if (-not $json.TrimStart().StartsWith('{')) { return $null }
      $value = $json | ConvertFrom-Json
    } finally { $stream.Dispose() }
    if ($value -isnot [pscustomobject]) { return $null }
    $names = @($value.PSObject.Properties | ForEach-Object { $_.Name })
    if ($names.Count -ne 4 -or @($names | Where-Object { $_ -cnotin @('version','intent','issuedAt','status') }).Count -ne 0) { return $null }
    if (($value.version -isnot [int] -and $value.version -isnot [long]) -or $value.version -ne 1 -or
        ($value.issuedAt -isnot [int] -and $value.issuedAt -isnot [long]) -or
        $value.intent -isnot [string] -or $value.status -isnot [string] -or
        $value.status -cnotin @('requested','not-visible','rate-limited','approval-changed','launch-failed','stale')) { return $null }
    if ($value.intent -cne $script:navigationIntent -or $value.issuedAt -ne $script:navigationIssuedAt) { return $null }
    return $value
  } catch { return $null }
}

function Update-NavigationFeedback {
  if (-not $script:navigationIntent) { $navigationFeedbackTimer.Stop(); return }
  $result = Read-NavigationResult
  if ($null -ne $result) {
    $key = switch ($result.status) {
      'requested' {
        if ($script:navigationIntent -eq 'voice') { 'requestedVoice' }
        elseif ($script:navigationIntent -eq 'approvals') { 'requestedApproval' }
        else { 'requestedWorkspace' }
      }
      'not-visible' { 'notVisible' }
      'rate-limited' { 'rateLimited' }
      'approval-changed' { 'approvalChanged' }
      'launch-failed' { 'failed' }
      'stale' { 'staleIntent' }
    }
    Finish-NavigationFeedback $key
  } elseif ($navigationWaitClock.ElapsedMilliseconds -ge 10000) {
    Finish-NavigationFeedback 'noResponse'
  }
}
$navigationFeedbackTimer.Add_Tick({ try { Update-NavigationFeedback } catch { Finish-NavigationFeedback 'failed' } })

function Write-NavigationIntent([string]$intent) {
  # A visible human-invoked button may ask the host to open one fixed view.
  # Direct Talk is separate from navigation; it never uses this path.
  if ($intent -notin @('approvals','workspace') -or -not $window.IsVisible) { return }
  if ($script:talkId) { Stop-TalkTurn 'stopped' }
  $script:talkFeedback = ''
  if ($intent -eq 'approvals' -and (-not $approvalButton.IsEnabled -or $script:displayState -ne 'awaiting-approval' -or $script:stale)) { Finish-NavigationFeedback 'approvalChanged'; return }
  try {
    $attemptAt = [DateTimeOffset]::UtcNow.ToUnixTimeMilliseconds()
    if ($intent -eq 'approvals' -and ($attemptAt - $script:leaseTime -gt 90000)) { Finish-NavigationFeedback 'approvalChanged'; return }
    # The host verifies the actual native visibility. Republish it immediately,
    # even inside the normal heartbeat interval, to minimize a focus-epoch race.
    Publish-Visibility -Force
    if (-not $script:shown -or $script:lastVisibilityAt -lt $attemptAt) { Finish-NavigationFeedback 'notVisible'; return }
    $now = [DateTimeOffset]::UtcNow.ToUnixTimeMilliseconds()
    $json = @{version=1; intent=$intent; issuedAt=$now} | ConvertTo-Json -Compress
    [IO.File]::WriteAllText($navigationPending, $json, [Text.UTF8Encoding]::new($false))
    if (-not [SeneschalPassiveWindow]::MoveFileEx($navigationPending, $navigationPath, 9)) { throw 'Navigation intent was not ready for replacement.' }
    $script:navigationIntent = $intent
    $script:navigationIssuedAt = $now
    Show-NavigationFeedback 'opening'
    $navigationWaitClock.Restart()
    $navigationFeedbackTimer.Start()
  } catch { Finish-NavigationFeedback 'failed' }
}

# The native voice UI only understands this fixed single-turn protocol. It
# cannot choose a conversation or change any permission, voice or provider
# preference. The host validates the current PC workspace before replying.
$script:talkId = ''
$script:talkPhase = ''
$script:talkProvider = ''
$script:talkFeedback = ''
$script:talkLastId = ''
$script:talkCapture = $null
$script:talkPlayback = $null
$script:talkAudioLoaded = $false
$talkClock = [Diagnostics.Stopwatch]::new()
$talkTimer = [Windows.Threading.DispatcherTimer]::new()
$talkTimer.Interval = [TimeSpan]::FromMilliseconds(100)

function Get-TalkLabel([string]$key) {
  if ($script:language -eq 'fa' -and $talkFa.PSObject.Properties[$key]) { return [string]$talkFa.PSObject.Properties[$key].Value }
  return [string]$talkLabels[$key]
}

function Read-BoundedTalkBytes([string]$file, [int]$maximum) {
  try {
    $attributes = [IO.File]::GetAttributes($file)
    if ($attributes -band ([IO.FileAttributes]::ReparsePoint -bor [IO.FileAttributes]::Directory)) { return $null }
    $stream = [IO.File]::Open($file, [IO.FileMode]::Open, [IO.FileAccess]::Read, ([IO.FileShare]::ReadWrite -bor [IO.FileShare]::Delete))
    try {
      $length = $stream.Length
      if ($length -lt 1 -or $length -gt $maximum) { return $null }
      $bytes = [byte[]]::new([int]$length)
      $offset = 0
      while ($offset -lt $bytes.Length) {
        $count = $stream.Read($bytes, $offset, $bytes.Length - $offset)
        if ($count -le 0) { return $null }
        $offset += $count
      }
      if ($stream.Length -ne $length) { return $null }
      return ,$bytes
    } finally { $stream.Dispose() }
  } catch { return $null }
}

function Read-TalkState {
  if ($script:talkId -cnotmatch '^[a-f0-9]{32}$') { return $null }
  try {
    $bytes = Read-BoundedTalkBytes $talkStatePath 65536
    if ($null -eq $bytes) { return $null }
    $json = [Text.Encoding]::UTF8.GetString($bytes)
    if (-not $json.TrimStart().StartsWith('{')) { return $null }
    $value = $json | ConvertFrom-Json
    if ($value -isnot [pscustomobject]) { return $null }
    $names = @($value.PSObject.Properties | ForEach-Object { $_.Name })
    if (@($names | Where-Object { $_ -cnotin @('version','id','stage','provider','speaker','message','text','audio') }).Count -ne 0) { return $null }
    if (($value.version -isnot [int] -and $value.version -isnot [long]) -or $value.version -ne 1 -or
        $value.id -isnot [string] -or $value.id -cne $script:talkId -or $value.stage -isnot [string] -or
        $value.stage -cnotin @('listening','processing','speaking','completed','error','cancelled') -or
        $value.provider -isnot [string] -or $value.provider -cnotin @('windows','nvidia') -or $value.speaker -isnot [bool]) { return $null }
    if ('message' -cin $names -and ($value.message -isnot [string] -or $value.message.Length -gt 300)) { return $null }
    if ('text' -cin $names -and ($value.stage -ne 'speaking' -or $value.provider -ne 'windows' -or -not $value.speaker -or $value.text -isnot [string] -or [string]::IsNullOrWhiteSpace($value.text) -or $value.text.Length -gt 4000)) { return $null }
    if ('audio' -cin $names -and ($value.stage -ne 'speaking' -or $value.provider -ne 'nvidia' -or -not $value.speaker -or $value.audio -isnot [bool] -or -not $value.audio)) { return $null }
    if ($value.stage -eq 'speaking' -and (-not $value.speaker -or ($value.provider -eq 'windows' -and 'text' -cnotin $names) -or ($value.provider -eq 'nvidia' -and 'audio' -cnotin $names))) { return $null }
    return $value
  } catch { return $null }
}

function Write-TalkBytesAtomically([string]$pending, [string]$destination, [byte[]]$bytes) {
  $created = $false
  try {
    # CreateNew avoids following a stale/unexpected pending record or link.
    $stream = [IO.File]::Open($pending, [IO.FileMode]::CreateNew, [IO.FileAccess]::Write, [IO.FileShare]::None)
    $created = $true
    try { $stream.Write($bytes, 0, $bytes.Length); $stream.Flush($true) } finally { $stream.Dispose() }
    if (-not [SeneschalPassiveWindow]::MoveFileEx($pending, $destination, 9)) { throw 'Talk record could not be published.' }
  } finally {
    if ($created -and [IO.File]::Exists($pending)) { try { [IO.File]::Delete($pending) } catch {} }
  }
}

function Write-TalkCommand([string]$action, [string]$text = '') {
  if ($script:talkId -cnotmatch '^[a-f0-9]{32}$' -or $action -cnotin @('start','submit','cancel','done')) { throw 'Invalid Talk command.' }
  $command = @{version=1; action=$action; id=$script:talkId; issuedAt=[DateTimeOffset]::UtcNow.ToUnixTimeMilliseconds()}
  if ($text) {
    if ($action -ne 'submit' -or $script:talkProvider -ne 'windows' -or $text.Length -gt 4000) { throw 'Invalid voice transcript.' }
    $command.text = $text
  }
  Write-TalkBytesAtomically $talkCommandPending $talkCommandPath ([Text.UTF8Encoding]::new($false).GetBytes(($command | ConvertTo-Json -Compress)))
}

function Initialize-TalkAudio {
  if ($script:talkAudioLoaded) { return }
  # The microphone and audio types are loaded only after host acceptance.
  # A machine without the installed Windows components can still use the
  # ordinary desktop mascot; it is never redirected to another provider.
  Add-Type -AssemblyName System.Speech
  $speechAssembly = [System.Speech.Recognition.SpeechRecognitionEngine].Assembly.Location
  $helper = Join-Path $PSScriptRoot 'desktop-companion-talk.cs'
  $item = Get-Item -LiteralPath $helper
  if ($item.PSIsContainer -or ($item.Attributes -band [IO.FileAttributes]::ReparsePoint)) { throw 'Native speech component unavailable.' }
  Add-Type -Path $helper -ReferencedAssemblies @('System.dll','System.Core.dll',$speechAssembly)
  $script:talkAudioLoaded = $true
}

function Dispose-TalkAudio {
  if ($script:talkCapture) { try { $script:talkCapture.Dispose() } catch {}; $script:talkCapture = $null }
  if ($script:talkPlayback) { try { $script:talkPlayback.Dispose() } catch {}; $script:talkPlayback = $null }
}

function Remove-TalkArtifacts([string]$id, [switch]$Closing) {
  if ($id -cnotmatch '^[a-f0-9]{32}$') { return }
  # Only the four exact files belonging to this native turn. Never recurse
  # or remove a link/directory; ordinary host cleanup handles its own files.
  foreach ($suffix in @('-input.pending','-input.wav','-reply.pending','-reply.wav')) {
    $target = Join-Path $lease ('talk-' + $id + $suffix)
    try { if ([IO.File]::Exists($target) -and -not ([IO.File]::GetAttributes($target) -band ([IO.FileAttributes]::ReparsePoint -bor [IO.FileAttributes]::Directory))) { [IO.File]::Delete($target) } } catch {}
  }
  if ($Closing) {
    # Close/host exit: remove a matching private transcript/reply record. No
    # other turn can be affected, even if an old record has already changed.
    foreach ($target in @($talkStatePath,$talkCommandPath,$talkCommandPending)) {
      try {
        $bytes = Read-BoundedTalkBytes $target 65536
        if ($null -ne $bytes) {
          $record = [Text.Encoding]::UTF8.GetString($bytes) | ConvertFrom-Json
          if ($record.version -eq 1 -and $record.id -ceq $id -and -not ([IO.File]::GetAttributes($target) -band ([IO.FileAttributes]::ReparsePoint -bor [IO.FileAttributes]::Directory))) { [IO.File]::Delete($target) }
        }
      } catch {}
    }
  }
}

function Paint-TalkUI {
  if (-not $script:talkId) {
    $talkButton.Content = Get-ShortcutLabel 'talk'
    $talkButton.ToolTip = Get-ShortcutLabel 'talkHelp'
    [Windows.Automation.AutomationProperties]::SetName($talkButton, (Get-ShortcutLabel 'talk'))
    [Windows.Automation.AutomationProperties]::SetHelpText($talkButton, (Get-ShortcutLabel 'talkHelp'))
    $talkButton.Background = $brushes.ConvertFromString('#17413F')
    $talkButton.Foreground = $brushes.ConvertFromString('#8EF1E8')
    $talkButton.BorderBrush = $brushes.ConvertFromString('#38736F')
    if ($script:talkFeedback) { $hintText.Text = $script:talkFeedback; $hintText.Foreground = $brushes.ConvertFromString('#FFD095') }
    return
  }
  $talkButton.Content = Get-TalkLabel 'stop'
  $talkButton.ToolTip = Get-TalkLabel 'stopHelp'
  [Windows.Automation.AutomationProperties]::SetName($talkButton, (Get-TalkLabel 'stop'))
  [Windows.Automation.AutomationProperties]::SetHelpText($talkButton, (Get-TalkLabel 'stopHelp'))
  $talkButton.Background = $brushes.ConvertFromString('#3A2D1C')
  $talkButton.Foreground = $brushes.ConvertFromString('#FFD095')
  $talkButton.BorderBrush = $brushes.ConvertFromString('#795333')
  # The real workspace approval/question status takes precedence over speech.
  if ($script:displayState -in @('awaiting-approval','awaiting-answer')) { return }
  $key = 'preparing'; $hint = 'preparing'; $clip = 'preparing-voice'
  switch ($script:talkPhase) {
    'listening' {
      $clip='listening'; $key=if ($script:talkProvider -eq 'nvidia') {'listeningNvidia'} else {'listeningWindows'}
      $hint=if ($script:talkProvider -eq 'nvidia') {'listeningHelpNvidia'} else {'listeningHelpWindows'}
    }
    'submitted' { $clip='thinking'; $key='processing'; $hint='processingHelp' }
    'speaking' { $clip='speaking'; $key=if ($script:talkProvider -eq 'nvidia') {'speakingNvidia'} else {'speakingWindows'}; $hint='speakingHelp' }
    'finishing' { $clip='ready'; $key='processing'; $hint='processingHelp' }
  }
  Apply-Clip $clip
  $statusText.Text = Get-TalkLabel $key
  $statusText.Foreground = $brushes.ConvertFromString($(if ($script:talkPhase -eq 'listening') { '#FFD095' } else { '#8EF1E8' }))
  $statusBadge.Background = $brushes.ConvertFromString($(if ($script:talkPhase -eq 'listening') { '#3A2D1C' } else { '#17282F' }))
  $hintText.Text = Get-TalkLabel $hint
  $hintText.Foreground = $brushes.ConvertFromString('#DDEBE7')
  Sync-Playback
}

function Finish-TalkTurn([string]$key, [string]$hostMessage = '') {
  $talkTimer.Stop(); $talkClock.Stop(); Dispose-TalkAudio
  if ($script:talkId) { Remove-TalkArtifacts $script:talkId }
  $script:talkId = ''; $script:talkPhase = ''; $script:talkProvider = ''
  $script:talkFeedback = if ($hostMessage -cin $talkHostMessages) { $hostMessage } else { Get-TalkLabel $key }
  $base = $script:displayState
  if ($base) { $script:displayState = ''; Paint-Status $base $script:language $script:motionRequested $script:style $script:stale }
  else { Paint-TalkUI }
}

function Stop-TalkTurn([string]$key = 'stopped') {
  if (-not $script:talkId) { return }
  # Silence the microphone/player before notifying the host. Cancel stops the
  # local voice turn; it cannot abort an already dispatched agent task.
  Dispose-TalkAudio
  try { Write-TalkCommand 'cancel' } catch {}
  Finish-TalkTurn $key
}

function Begin-TalkTurn {
  if ($script:talkId) { Stop-TalkTurn 'stopped'; return }
  if (-not $window.IsVisible -or -not [SeneschalPassiveWindow]::IsShown($script:windowHandle)) { return }
  if ($script:displayState -in @('awaiting-approval','awaiting-answer')) {
    $script:talkFeedback=Get-TalkLabel $(if ($script:displayState -eq 'awaiting-approval') {'approval'} else {'question'}); Paint-TalkUI; return
  }
  try {
    $attemptAt = [DateTimeOffset]::UtcNow.ToUnixTimeMilliseconds()
    Publish-Visibility -Force
    if (-not $script:shown -or $script:lastVisibilityAt -lt $attemptAt) { $script:talkFeedback=Get-TalkLabel 'notVisible'; Paint-TalkUI; return }
    Finish-NavigationFeedback ''
    $script:talkFeedback=''; $script:talkId=[Guid]::NewGuid().ToString('N'); $script:talkLastId=$script:talkId; $script:talkPhase='preparing'; $script:talkProvider=''
    Write-TalkCommand 'start'
    $talkClock.Restart(); $talkTimer.Start(); Paint-TalkUI
  } catch { Finish-TalkTurn 'failed' }
}

function Update-TalkFeedback {
  if (-not $script:talkId) { $talkTimer.Stop(); return }
  if (-not $window.IsVisible -or -not [SeneschalPassiveWindow]::IsShown($script:windowHandle)) { Stop-TalkTurn 'stopped'; return }
  if ($script:displayState -in @('awaiting-approval','awaiting-answer')) { Stop-TalkTurn $(if ($script:displayState -eq 'awaiting-approval') {'approval'} else {'question'}); return }
  if (($script:talkPhase -eq 'preparing' -and $talkClock.ElapsedMilliseconds -ge 12000) -or $talkClock.ElapsedMilliseconds -ge 540000) { Stop-TalkTurn 'timeout'; return }
  $state = Read-TalkState
  if ($null -ne $state) {
    switch ($state.stage) {
      'error' { Finish-TalkTurn 'failed' $state.message; return }
      'cancelled' { Finish-TalkTurn 'cancelled'; return }
      'completed' { Finish-TalkTurn 'complete'; return }
    }
    if ($script:talkProvider -and $script:talkProvider -cne $state.provider) { Stop-TalkTurn 'failed'; return }
    if ($state.stage -eq 'listening' -and $script:talkPhase -eq 'preparing') {
      $script:talkProvider=$state.provider
      try {
        Initialize-TalkAudio
        $script:talkPhase='listening'; Paint-TalkUI
        # This is the only microphone start. It follows an explicit visible
        # click and a matching host 'listening' acceptance, never a reply.
        if ($script:talkProvider -eq 'windows') { $script:talkCapture = [SeneschalDesktopDictation]::new($script:language) }
        else { $script:talkCapture = [SeneschalDesktopWaveCapture]::new() }
      } catch { Stop-TalkTurn 'captureError'; return }
    }
    if ($state.stage -eq 'speaking' -and $script:talkPhase -eq 'submitted') {
      try {
        if ($script:talkProvider -eq 'windows') { $script:talkPlayback=[SeneschalDesktopSpeechPlayback]::Local($state.text,$script:language) }
        else {
          $wave = Read-BoundedTalkBytes (Join-Path $lease ('talk-' + $script:talkId + '-reply.wav')) (8*1024*1024)
          if ($null -eq $wave) { throw 'Missing reply audio.' }
          $script:talkPlayback=[SeneschalDesktopSpeechPlayback]::Wave($wave)
        }
        $script:talkPhase='speaking'; Paint-TalkUI
      } catch { Stop-TalkTurn 'playbackError'; return }
    }
  }
  if ($script:talkPhase -eq 'listening' -and $script:talkCapture) {
    try {
      if ($script:talkCapture.Poll()) {
        if ($script:talkProvider -eq 'windows') {
          $failed=$script:talkCapture.Failed; $text=([string]$script:talkCapture.Text).Trim(); Dispose-TalkAudio
          if ($failed) { Stop-TalkTurn 'captureError'; return }
          if (-not $text -or $text.Length -gt 4000) { Stop-TalkTurn 'noSpeech'; return }
          Write-TalkCommand 'submit' $text
        } else {
          [byte[]]$wave=$script:talkCapture.Result(); Dispose-TalkAudio
          if (-not $wave -or $wave.Length -le 44 -or $wave.Length -gt 640044) { Stop-TalkTurn 'noSpeech'; return }
          $prefix='talk-' + $script:talkId + '-input'
          Write-TalkBytesAtomically (Join-Path $lease ($prefix + '.pending')) (Join-Path $lease ($prefix + '.wav')) $wave
          Write-TalkCommand 'submit'
        }
        $script:talkPhase='submitted'; Paint-TalkUI
      }
    } catch { Stop-TalkTurn 'captureError'; return }
  }
  if ($script:talkPhase -eq 'speaking' -and $script:talkPlayback) {
    try {
      if ($script:talkPlayback.Poll()) {
        $failed=$script:talkPlayback.Failed; Dispose-TalkAudio
        if ($failed) { Stop-TalkTurn 'playbackError'; return }
        Write-TalkCommand 'done'; $script:talkPhase='finishing'; Paint-TalkUI
      }
    } catch { Stop-TalkTurn 'playbackError'; return }
  }
}
$talkTimer.Add_Tick({ try { Update-TalkFeedback } catch { Stop-TalkTurn 'failed' } })

function End-PoseTransition {
  $script:previousClip = $null
  $currentPose.BeginAnimation([Windows.UIElement]::OpacityProperty, $null)
  $currentPose.Opacity = 1
  $transitionImage.BeginAnimation([Windows.UIElement]::OpacityProperty, $null)
  $transitionImage.Opacity = 0
  $transitionImage.Source = $null
}

function Fade-PreviousPose($previousClip, $previousImage) {
  End-PoseTransition
  if ($null -eq $previousImage -or -not $script:motion -or -not $script:shown) { return }
  $script:previousClip = $previousClip
  $transitionImage.Source = $previousImage
  # WPF interpolates opacity independently of the 18 fps sprite clock.
  # Both clips advance during the dissolve, so the outgoing pose never freezes.
  $duration = [Windows.Duration]::new([TimeSpan]::FromMilliseconds(260))
  $fade = [Windows.Media.Animation.DoubleAnimation]::new(1.0, 0.0, $duration)
  $reveal = [Windows.Media.Animation.DoubleAnimation]::new(0.0, 1.0, $duration)
  foreach ($animation in @($fade,$reveal)) {
    $animation.EasingFunction = [Windows.Media.Animation.SineEase]::new()
    $animation.FillBehavior = [Windows.Media.Animation.FillBehavior]::Stop
  }
  $transitionImage.BeginAnimation([Windows.UIElement]::OpacityProperty, $fade)
  $currentPose.BeginAnimation([Windows.UIElement]::OpacityProperty, $reveal)
}

function Get-AtlasFrames([string]$name, [int]$count) {
  if ($script:atlasCache.Contains($name)) { return ,$script:atlasCache[$name] }
  $bitmap = [Windows.Media.Imaging.BitmapImage]::new()
  $bitmap.BeginInit()
  $bitmap.CacheOption = [Windows.Media.Imaging.BitmapCacheOption]::OnLoad
  $bitmap.UriSource = [Uri]::new((Join-Path $assetDirectory $name), [UriKind]::Absolute)
  $bitmap.EndInit(); $bitmap.Freeze()
  $size = [int]$manifest.frameSize; $columns = [int]$manifest.columns
  if ($bitmap.PixelWidth -ne ($size * $columns) -or $bitmap.PixelHeight -ne ($size * [Math]::Ceiling($count / $columns))) { throw 'Unexpected mascot pose atlas size.' }
  $frames = New-Object 'System.Collections.Generic.List[Windows.Media.Imaging.CroppedBitmap]'
  for ($i = 0; $i -lt $count; $i++) {
    $rect = [Windows.Int32Rect]::new(($i % $columns) * $size, [Math]::Floor($i / $columns) * $size, $size, $size)
    $sprite = [Windows.Media.Imaging.CroppedBitmap]::new($bitmap, $rect); $sprite.Freeze(); $frames.Add($sprite)
  }
  if ($script:atlasCache.Count -ge 3) { $script:atlasCache.RemoveAt(0) }
  $script:atlasCache[$name] = $frames.ToArray()
  return ,$script:atlasCache[$name]
}

function Apply-Clip([string]$state) {
  $clipName = $state
  if ($clipMap.ContainsKey($state)) { $clipName = $clipMap[$state] }
  if ($clipName -eq $script:currentClip) { return }
  $previousPose = $image.Source
  $outgoing = if ($script:frames.Count) { @{
    name=$script:currentClip; frames=$script:frames; elapsed=$clock.ElapsedMilliseconds
    entryFrames=$script:entryFrames; entryMs=$script:entryDurationMs; loopFrames=$script:loopFrames; loopMs=$script:loopDurationMs; still=$script:staticFrame
  } }
  $entry = $manifest.clips.PSObject.Properties[$clipName].Value
  if ($null -eq $entry -or $entry.file -cne ($clipName + '.png') -or $entry.frames -lt 12 -or $entry.frames -gt 200 -or $entry.durationMs -lt 500 -or $entry.durationMs -gt 16000) { throw 'Incompatible mascot pose frames.' }
  # V2 distinguishes a deliberate entrance performance from the calm waiting loop.
  # Old V1 assets are still readable if an update is interrupted before replacement.
  if ($manifest.version -eq 2) {
    $introFrames = [int]$entry.entryFrames; $introMs = [int]$entry.entryDurationMs
    $cycleFrames = [int]$entry.loopFrames; $cycleMs = [int]$entry.loopDurationMs
    $still = [int]$entry.staticFrame
    if ($introFrames -lt 0 -or $introMs -lt 0 -or $cycleFrames -lt 0 -or $cycleMs -lt 0 -or ($introFrames + $cycleFrames) -ne $entry.frames -or ($introMs + $cycleMs) -ne $entry.durationMs -or (($introFrames -eq 0) -ne ($introMs -eq 0)) -or (($cycleFrames -eq 0) -ne ($cycleMs -eq 0)) -or $still -lt 0 -or $still -ge $entry.frames) { throw 'Invalid mascot animation phases.' }
  } else {
    $introFrames = 0; $introMs = 0; $cycleFrames = [int]$entry.frames; $cycleMs = [int]$entry.durationMs
    $still = [int][Math]::Floor($entry.frames * 0.18)
  }
  $script:frames = Get-AtlasFrames $entry.file $entry.frames
  $script:mouthFrames = @()
  $script:mouthOpening = 0
  $mouthImage.Source = $null
  $mouthImage.Opacity = 0
  if ($clipName -eq 'speaking' -and [IO.File]::Exists((Join-Path $assetDirectory 'speaking-mouth.png'))) {
    $script:mouthFrames = Get-AtlasFrames 'speaking-mouth.png' $entry.frames
  }
  $script:durationMs = [int]$entry.durationMs
  $script:entryFrames = $introFrames; $script:entryDurationMs = $introMs
  $script:loopFrames = $cycleFrames; $script:loopDurationMs = $cycleMs
  $script:staticFrame = $still
  $script:currentClip = $clipName
  $script:frame = -1
  $clock.Restart()
  Fade-PreviousPose $outgoing $previousPose
  Render-Frame
}

function Paint-Status([string]$state, [string]$language, [bool]$motion, [string]$style, [bool]$stale) {
  $previousMotion = $script:motion
  $previousStyle = $script:style
  $script:language = $language
  $script:motionRequested = $motion
  $script:style = $style
  $script:motion = $motion -and $style -ne 'minimal' -and [Windows.SystemParameters]::ClientAreaAnimation
  if ($state -eq $script:displayState -and $language -eq $script:lastLanguage -and $stale -eq $script:stale) {
    if ($previousMotion -ne $script:motion -or $previousStyle -ne $style) { Sync-Playback }
    return
  }
  if (-not $script:talkId -or $state -in @('awaiting-approval','awaiting-answer')) { Apply-Clip $state }
  $script:displayState = $state
  $script:lastLanguage = $language
  $script:stale = $stale
  $statusText.Text = Get-Label $(if ($stale) { 'stale' } else { $state })
  Show-NavigationFeedback $script:navigationFeedback
  $closeButton.ToolTip = Get-Label 'close'
  [Windows.Automation.AutomationProperties]::SetName($closeButton, (Get-Label 'close'))
  $openButton.ToolTip = Get-ShortcutLabel 'open'
  [Windows.Automation.AutomationProperties]::SetName($openButton, (Get-ShortcutLabel 'open'))
  $talkButton.Content = Get-ShortcutLabel 'talk'
  $talkButton.ToolTip = Get-ShortcutLabel 'talkHelp'
  [Windows.Automation.AutomationProperties]::SetName($talkButton, (Get-ShortcutLabel 'talk'))
  [Windows.Automation.AutomationProperties]::SetHelpText($talkButton, (Get-ShortcutLabel 'talkHelp'))
  $approvalButton.Content = Get-ShortcutLabel 'approvals'
  $approvalButton.IsEnabled = [bool]($state -eq 'awaiting-approval' -and -not $stale)
  $approvalButton.ToolTip = Get-ShortcutLabel $(if ($approvalButton.IsEnabled) { 'reviewHelp' } else { 'reviewIdle' })
  [Windows.Automation.AutomationProperties]::SetName($approvalButton, (Get-ShortcutLabel 'approvals'))
  [Windows.Automation.AutomationProperties]::SetHelpText($approvalButton, (Get-ShortcutLabel $(if ($approvalButton.IsEnabled) { 'reviewHelp' } else { 'reviewIdle' })))
  $approvalButton.Background = $brushes.ConvertFromString($(if ($approvalButton.IsEnabled) { '#3A2D1C' } else { '#162A33' }))
  $approvalButton.Foreground = $brushes.ConvertFromString($(if ($approvalButton.IsEnabled) { '#FFD095' } else { '#C9E6E4' }))
  $approvalButton.BorderBrush = $brushes.ConvertFromString($(if ($approvalButton.IsEnabled) { '#795333' } else { '#36525B' }))
  $accent = '#68DCD7'; $surface = '#17282F'
  if ($state -in @('awaiting-approval','awaiting-answer','retrying')) { $accent = '#FFD095'; $surface = '#3A2D1C' }
  elseif ($state -eq 'error') { $accent = '#FFA79B'; $surface = '#402727' }
  elseif ($state -eq 'reconnecting' -or $stale) { $accent = '#B6C5D0'; $surface = '#25313D' }
  $statusText.Foreground = $brushes.ConvertFromString($accent)
  $statusBadge.Background = $brushes.ConvertFromString($surface)
  $direction = if ($language -eq 'fa') { 'RightToLeft' } else { 'LeftToRight' }
  $statusText.FlowDirection = $direction
  $hintText.FlowDirection = $direction
  $talkButton.FlowDirection = $direction
  $approvalButton.FlowDirection = $direction
  Paint-TalkUI
  Sync-Playback
}

function Get-ClipFrame([string]$name, [long]$elapsed, [int]$entryFrames, [int]$entryMs, [int]$loopFrames, [int]$loopMs, [int]$still) {
  if (-not $script:motion) { return $still }
  if ($script:style -eq 'professional') { $elapsed = $entryMs + [int]($elapsed * 0.85) }
  # A completed work performance holds a natural pose for the same short beat
  # as the live 3D renderer; approval alone repeats its attention entrance.
  $restMs = if ($name -in @('working','reading','researching','building','planning','using-tools','tool-finished','awaiting-approval','awaiting-answer','turn-ended','error','retrying','reconnecting','thinking')) { 950 } else { 0 }
  if ($name -eq 'awaiting-approval' -and $script:style -eq 'expressive' -and $entryMs -gt 0 -and $loopMs -gt 0) {
    $elapsed = $elapsed % ($entryMs + $loopMs + $restMs)
  }
  if ($elapsed -lt $entryMs) { return [int][Math]::Floor(($elapsed * $entryFrames) / $entryMs) }
  if ($loopFrames -gt 0) {
    $cycle = ($elapsed - $entryMs) % ($loopMs + $restMs)
    if ($cycle -ge $loopMs) { return ($entryFrames + $loopFrames - 1) }
    return ($entryFrames + [int][Math]::Floor(($cycle * $loopFrames) / $loopMs))
  }
  return $still
}

function Get-MouthLevel([long]$now, [long]$elapsed) {
  if (-not $script:motion -or -not $script:shown) { return 0.0 }
  if ($script:talkPhase -eq 'speaking' -and $script:talkPlayback) { return [double]$script:talkPlayback.MouthLevel }
  $mouth = $script:browserMouth
  if ($mouth) {
    $position = ($now - $mouth.startedAt) / 100.0
    if ($position -lt 0 -or $position -ge $mouth.levels.Length) { return 0.0 }
    $index = [int][Math]::Floor($position)
    $a = [Convert]::ToInt32($mouth.levels.Substring($index,1),16)
    $b = if ($index+1 -lt $mouth.levels.Length) { [Convert]::ToInt32($mouth.levels.Substring($index+1,1),16) } else { 0 }
    return ($a + ($b-$a)*($position-$index)) / 15.0
  }
  # Browser-native synthesis does not expose waveform levels. This is a
  # restrained approximation, only while the browser reports active speech.
  if ($script:displayState -eq 'speaking' -and -not $script:stale) {
    $t = $elapsed / 1000.0
    return 0.55 * [Math]::Abs([Math]::Sin($t*8.6)) * (0.25 + 0.75 * [Math]::Abs([Math]::Sin($t*2.7)))
  }
  return 0.0
}

function Render-Frame {
  if ($script:frames.Count -eq 0) { return }
  $elapsed = $clock.ElapsedMilliseconds
  $next = Get-ClipFrame $script:currentClip $elapsed $script:entryFrames $script:entryDurationMs $script:loopFrames $script:loopDurationMs $script:staticFrame
  if ($next -ne $script:frame) {
    $image.Source = $script:frames[$next]; $script:frame = $next
    if ($script:mouthFrames.Count) { $mouthImage.Source = $script:mouthFrames[$next] }
  }
  if ($script:mouthFrames.Count) {
    $level = Get-MouthLevel ([DateTimeOffset]::UtcNow.ToUnixTimeMilliseconds()) $elapsed
    $script:mouthOpening += ($level - $script:mouthOpening) * 0.64
    if ($script:mouthOpening -lt 0.01) { $script:mouthOpening = 0 }
    $mouthImage.Opacity = $script:mouthOpening
  }
  if ($script:previousClip) {
    if ($elapsed -ge 260) { End-PoseTransition }
    else {
      $old = $script:previousClip
      $previousFrame = Get-ClipFrame $old.name ($old.elapsed + $elapsed) $old.entryFrames $old.entryMs $old.loopFrames $old.loopMs $old.still
      $transitionImage.Source = $old.frames[$previousFrame]
    }
  }
  # A completed one-shot holds a meaningful pose, without an unnecessary timer.
  if (-not $script:previousClip -and $script:loopFrames -eq 0 -and ($elapsed -ge $script:entryDurationMs -or $script:style -eq 'professional')) { $animationTimer.Stop() }
}

function Sync-Playback {
  if ($script:motion -and $script:shown) { $clock.Start(); $animationTimer.Start() }
  else { $clock.Stop(); $animationTimer.Stop(); End-PoseTransition; $script:mouthOpening = 0; $mouthImage.Opacity = 0 }
  Render-Frame
}

function Publish-Visibility([switch]$Force) {
  if ($script:windowHandle -eq [IntPtr]::Zero) { return }
  $now = [DateTimeOffset]::UtcNow.ToUnixTimeMilliseconds()
  $shown = [SeneschalPassiveWindow]::IsShown($script:windowHandle)
  $changed = $shown -ne $script:shown
  if ($changed) { $script:shown = $shown; Sync-Playback }
  if (-not $Force -and -not $changed -and $now - $script:lastVisibilityAt -lt 2000) { return }
  try {
    $json = @{version=1;visible=$shown;issuedAt=$now} | ConvertTo-Json -Compress
    [IO.File]::WriteAllText($visibilityPending, $json, [Text.UTF8Encoding]::new($false))
    # MOVEFILE_REPLACE_EXISTING | WRITE_THROUGH. Both paths are fixed files in
    # this unique lease; readers see either a complete previous or new record.
    if (-not [SeneschalPassiveWindow]::MoveFileEx($visibilityPending, $visibilityPath, 9)) { throw 'Visibility record not ready for replacement.' }
    $script:lastVisibilityAt = $now
  } catch {
    # A transient sharing violation must not close a running companion.
    # The next timer tick retries the atomic publication.
    $script:lastVisibilityAt = 0L
  }
}

function Recover-OwnWindow {
  # Windows can minimize/hide an already existing topmost tool window (e.g.
  # Show Desktop). Give that state one gentle, passive recovery per episode;
  # never modify another window, force focus, or chase a cloaked virtual desktop.
  if ($script:workspaceFocused -or -not [SeneschalPassiveWindow]::CanRecover($script:windowHandle)) {
    $script:unexpectedHiddenAt = 0L
    $script:revealAttempted = $false
    return
  }
  $now = [DateTimeOffset]::UtcNow.ToUnixTimeMilliseconds()
  if ($script:unexpectedHiddenAt -eq 0L) { $script:unexpectedHiddenAt = $now }
  elseif (-not $script:revealAttempted -and $now - $script:unexpectedHiddenAt -ge 500) {
    $script:revealAttempted = $true
    [SeneschalPassiveWindow]::RestoreVisible($script:windowHandle)
  }
}

function Apply-Presence([bool]$focused) {
  if (-not $script:presenceInitialized -or $focused -ne $script:workspaceFocused) {
    $script:workspaceFocused = $focused
    $script:presenceInitialized = $true
    if ($focused) {
      # Hide this WPF window only. Its HWND, status lease and drag position survive.
      # The initial focused path already has a hidden HWND, so no Show/Hide flash.
      End-CompanionGeometry
      Stop-TalkTurn 'stopped'
      if ($window.IsVisible) { $window.Hide() }
    } else {
      $window.ShowActivated = $false
      $window.Show()
      [SeneschalPassiveWindow]::RestoreTopmost($script:windowHandle)
    }
  }
  Recover-OwnWindow
  # Report actual OS visibility, including external Windows minimization/cloaking.
  Publish-Visibility
}

function Close-ByUser {
  # Only an explicit native Close/Escape withdraws the persisted host opt-in.
  # A host exit, automatic shutdown, or unexpected failure must not write it.
  try { [IO.File]::WriteAllText($closedPath, 'user-closed-v1', [Text.Encoding]::ASCII) }
  finally { $window.Close() }
}

$animationTimer = [Windows.Threading.DispatcherTimer]::new()
$animationTimer.Interval = [TimeSpan]::FromMilliseconds([Math]::Floor(1000 / $atlasFps))
$animationTimer.Add_Tick({ Render-Frame })
$initial = Read-Snapshot
if ($null -eq $initial -or -not (Host-IsAlive)) { throw 'No active Seneschal desktop display lease.' }
$script:leaseTime = [long]$initial.issuedAt
$initialStale = [DateTimeOffset]::UtcNow.ToUnixTimeMilliseconds() - $script:leaseTime -gt 90000
if (-not $initialStale) { $script:browserMouth = $initial.mouth }
if ($initialStale) { Paint-Status 'reconnecting' $initial.language $initial.motion $initial.style $true }
else { Paint-Status $initial.state $initial.language $initial.motion $initial.style $false }

$statusTimer = [Windows.Threading.DispatcherTimer]::new()
$statusTimer.Interval = [TimeSpan]::FromMilliseconds(300)
$statusTimer.Add_Tick({
  try {
    $now = [DateTimeOffset]::UtcNow.ToUnixTimeMilliseconds()
    if ($now - $script:lastHostCheck -gt 2400) {
      if (-not (Host-IsAlive)) { $window.Close(); return }
      $script:lastHostCheck = $now
    }
    $snapshot = Read-Snapshot
    if ($null -ne $snapshot -and $snapshot.issuedAt -ge $script:leaseTime -and $snapshot.issuedAt -le ($now + 10000)) { $script:leaseTime = [long]$snapshot.issuedAt }
    else { $snapshot = $null }
    $age = $now - $script:leaseTime
    # A minimized browser can be frozen or aggressively throttled. The explicit
    # opt-in lasts until user close or host exit, not a foreground-page timer.
    # Stale activity is never shown as current; a fresh snapshot resumes it.
    if ($age -gt 90000) {
      $script:browserMouth = $null
      Paint-Status 'reconnecting' $script:language $script:motionRequested $script:style $true
      Apply-Presence $false
    }
    elseif ($null -ne $snapshot) {
      $script:browserMouth = $snapshot.mouth
      Paint-Status $snapshot.state $snapshot.language $snapshot.motion $snapshot.style $false
      Apply-Presence $snapshot.workspaceFocused
    }
    else { Publish-Visibility }
  } catch {
    $window.Close()
  }
})

$moveResizeSurface.Add_QueryCursor({
  param($sender, $eventArgs)
  try {
    if ($null -ne $script:geometryOperation) { $zone = $script:geometryZone }
    elseif (Test-InteractiveSource $eventArgs.OriginalSource) { return }
    else { $zone = Get-ResizeZone ([Windows.Input.Mouse]::GetPosition($moveResizeSurface)) $moveResizeSurface.ActualWidth $moveResizeSurface.ActualHeight }
    $eventArgs.Cursor = Get-GeometryCursor $zone
    $eventArgs.Handled = $true
  } catch { End-CompanionGeometry }
})
$moveResizeSurface.Add_PreviewMouseLeftButtonDown({
  param($sender, $eventArgs)
  try {
    if (Test-InteractiveSource $eventArgs.OriginalSource) { return }
    $zone = Get-ResizeZone ($eventArgs.GetPosition($moveResizeSurface)) $moveResizeSurface.ActualWidth $moveResizeSurface.ActualHeight
    if (Begin-CompanionGeometry $zone) { $eventArgs.Handled = $true }
  } catch { End-CompanionGeometry }
})
$moveResizeSurface.Add_PreviewMouseLeftButtonUp({
  param($sender, $eventArgs)
  if ($null -eq $script:geometryOperation) { return }
  try { $script:geometryOperation.Update() } catch {} finally { End-CompanionGeometry }
  $eventArgs.Handled = $true
})
$window.Add_IsVisibleChanged({ if (-not $window.IsVisible) { End-CompanionGeometry; Stop-TalkTurn 'stopped' } })
$closeButton.Add_Click({ Close-ByUser })
$openButton.Add_Click({ Write-NavigationIntent 'workspace' })
$talkButton.Add_Click({ Begin-TalkTurn })
$approvalButton.Add_Click({ Write-NavigationIntent 'approvals' })
$window.Add_KeyDown({ param($sender, $eventArgs) if ($eventArgs.Key -eq [Windows.Input.Key]::Escape) { $eventArgs.Handled = $true; Close-ByUser } })
$window.Add_Closed({
  $talkTimer.Stop(); Dispose-TalkAudio
  if ($script:talkId) { try { Write-TalkCommand 'cancel' } catch {} }
  Remove-TalkArtifacts $script:talkLastId -Closing
  $navigationFeedbackTimer.Stop()
  End-CompanionGeometry
  $animationTimer.Stop(); $statusTimer.Stop()
  [Windows.Threading.Dispatcher]::CurrentDispatcher.BeginInvokeShutdown([Windows.Threading.DispatcherPriority]::Background)
})
# EnsureHandle creates the passive but hidden HWND. Readiness is available even
# if the very first workspace signal is focused, without displaying a duplicate.
$script:windowHandle = [Windows.Interop.WindowInteropHelper]::new($window).EnsureHandle()
if ($script:windowHandle -eq [IntPtr]::Zero) { throw 'Could not create the desktop companion window.' }
Apply-Presence ($initial.workspaceFocused -and -not $initialStale)
[IO.File]::WriteAllText($readyPath, 'display-ready-v1', [Text.Encoding]::ASCII)
$statusTimer.Start()
[Windows.Threading.Dispatcher]::Run()
