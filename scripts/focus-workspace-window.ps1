param([Parameter(Mandatory=$true)][ValidateRange(1,65535)][int]$Port)
$ErrorActionPreference = 'Stop'
Add-Type -AssemblyName UIAutomationClient,UIAutomationTypes
$assemblies = @('System.dll', [System.Windows.Automation.AutomationElement].Assembly.Location, [System.Windows.Automation.ControlType].Assembly.Location)
Add-Type -ReferencedAssemblies $assemblies -TypeDefinition @'
using System;
using System.Collections.Generic;
using System.Diagnostics;
using System.Runtime.InteropServices;
using System.Text;
using System.Threading;
using System.Windows.Automation;

public static class SeneschalWorkspaceWindow {
    private delegate bool EnumWindow(IntPtr window, IntPtr unused);
    [DllImport("user32.dll")] private static extern bool EnumWindows(EnumWindow callback, IntPtr unused);
    [DllImport("user32.dll")] private static extern uint GetWindowThreadProcessId(IntPtr window, out uint pid);
    [DllImport("user32.dll")] private static extern bool IsWindowVisible(IntPtr window);
    [DllImport("user32.dll")] private static extern bool IsIconic(IntPtr window);
    [DllImport("user32.dll")] private static extern bool ShowWindowAsync(IntPtr window, int command);
    [DllImport("user32.dll")] private static extern bool SetForegroundWindow(IntPtr window);
    [DllImport("user32.dll", CharSet=CharSet.Unicode)] private static extern int GetWindowText(IntPtr window, StringBuilder text, int limit);
    [DllImport("user32.dll")] private static extern bool FlashWindow(IntPtr window, bool invert);

    private static readonly HashSet<string> Browsers = new HashSet<string>(StringComparer.OrdinalIgnoreCase) { "brave", "chrome", "msedge", "firefox", "chromium", "vivaldi", "opera" };
    private static readonly TreeWalker Chrome = TreeWalker.ControlViewWalker;

    private static bool IsWorkspaceAddress(string value, int port) {
        if (String.IsNullOrEmpty(value)) return false;
        // Chromium can omit the HTTP scheme in the visible address bar.
        if (!value.Contains("://")) value = "http://" + value;
        Uri address;
        return Uri.TryCreate(value, UriKind.Absolute, out address) && address.Scheme == "http" &&
            address.Host == "127.0.0.1" && address.Port == port && address.UserInfo.Length == 0 &&
            (address.AbsolutePath == "/" || address.AbsolutePath == "/index.html");
    }

    private sealed class BrowserControls {
        public readonly List<AutomationElement> Addresses = new List<AutomationElement>();
        public readonly List<AutomationElement> Tabs = new List<AutomationElement>();
        public bool AtWorkspace(int port) {
            foreach (var address in Addresses) {
                object pattern;
                if (address.TryGetCurrentPattern(ValuePattern.Pattern, out pattern) && IsWorkspaceAddress(((ValuePattern)pattern).Current.Value, port)) return true;
            }
            return false;
        }
    }

    private static BrowserControls ReadBrowserControls(IntPtr window) {
        var result = new BrowserControls();
        var nodes = new Queue<AutomationElement>();
        nodes.Enqueue(AutomationElement.FromHandle(window));
        for (int i = 0; i < 180 && nodes.Count != 0; i++) {
            var node = nodes.Dequeue();
            var type = node.Current.ControlType;
            // Only inspect browser controls. Never read or click page content.
            if (type == ControlType.Document) continue;
            if (type == ControlType.Edit && node.Current.IsKeyboardFocusable) result.Addresses.Add(node);
            if (type == ControlType.TabItem) {
                // Chromium can append memory usage or an inactive-tab label.
                // This only nominates a candidate; the address is checked after selecting.
                if (MatchesTitle(node.Current.Name)) result.Tabs.Add(node);
                continue;
            }
            for (var child = Chrome.GetFirstChild(node); child != null && nodes.Count < 180; child = Chrome.GetNextSibling(child)) nodes.Enqueue(child);
        }
        return result;
    }

    private static void BringForward(IntPtr window) {
        if (IsIconic(window)) {
            ShowWindowAsync(window, 9); // SW_RESTORE
            for (int attempt = 0; attempt < 4 && IsIconic(window); attempt++) Thread.Sleep(20);
        }
        if (!SetForegroundWindow(window)) FlashWindow(window, true);
    }

    private static bool HasWorkspaceTitle(IntPtr window) {
        var title = new StringBuilder(160);
        GetWindowText(window, title, title.Capacity);
        return MatchesTitle(title.ToString());
    }

    private static bool MatchesTitle(string title) {
        return title == "Seneschal" || title.StartsWith("Seneschal - ", StringComparison.Ordinal) ||
            title.StartsWith("Seneschal \u2013 ", StringComparison.Ordinal);
    }

    public static bool Focus(int port) {
        var active = new List<IntPtr>();
        var other = new List<IntPtr>();
        EnumWindows(delegate(IntPtr window, IntPtr unused) {
            if (!IsWindowVisible(window)) return true;
            uint id;
            GetWindowThreadProcessId(window, out id);
            try {
                using (var process = Process.GetProcessById((int)id)) {
                    if (!Browsers.Contains(process.ProcessName)) return true;
                }
                var title = new StringBuilder(160);
                if (GetWindowText(window, title, title.Capacity) == 0) return true;
                if (HasWorkspaceTitle(window)) active.Add(window);
                else other.Add(window);
            } catch (ArgumentException) { } catch (InvalidOperationException) { }
            return true;
        }, IntPtr.Zero);
        active.AddRange(other);
        foreach (var window in active) {
            try {
                var controls = ReadBrowserControls(window);
                if (HasWorkspaceTitle(window) && controls.AtWorkspace(port)) { BringForward(window); return true; }
                foreach (var tab in controls.Tabs) {
                    object pattern;
                    if (!tab.TryGetCurrentPattern(SelectionItemPattern.Pattern, out pattern)) continue;
                    var selection = (SelectionItemPattern)pattern;
                    if (selection.Current.IsSelected) continue;
                    var container = selection.Current.SelectionContainer;
                    object originalPattern;
                    var previous = container != null && container.TryGetCurrentPattern(SelectionPattern.Pattern, out originalPattern)
                        ? ((SelectionPattern)originalPattern).Current.GetSelection() : new AutomationElement[0];
                    if (previous.Length != 1) continue;
                    bool found = false;
                    try {
                        selection.Select();
                        for (int attempt = 0; attempt < 6; attempt++) {
                            if (HasWorkspaceTitle(window) && controls.AtWorkspace(port)) { found = true; BringForward(window); return true; }
                            Thread.Sleep(35);
                        }
                    } finally {
                        if (!found && selection.Current.IsSelected && previous[0].TryGetCurrentPattern(SelectionItemPattern.Pattern, out pattern))
                            ((SelectionItemPattern)pattern).Select();
                    }
                }
            } catch (ElementNotAvailableException) { } catch (InvalidOperationException) { } catch (COMException) { }
        }
        return false;
    }
}
'@
if ([SeneschalWorkspaceWindow]::Focus($Port)) { exit 0 }
exit 2
