// Tiny stdin/stdout helper used only for dragging the verified native runtime.
// Keeping this outside lux-native-runtime.exe preserves the sealed visual build.
using System;
using System.Globalization;
using System.Runtime.InteropServices;

internal static class Program
{
    [StructLayout(LayoutKind.Sequential)]
    private struct Rect { public int Left, Top, Right, Bottom; }
    private struct Point { public int X, Y; }
    [StructLayout(LayoutKind.Sequential)]
    private struct MonitorInfo { public int Size; public Rect Monitor; public Rect Work; public uint Flags; }
    [DllImport("user32.dll", SetLastError = true)]
    private static extern bool SetWindowPos(IntPtr hWnd, IntPtr insertAfter, int x, int y, int cx, int cy, uint flags);
    [DllImport("user32.dll", SetLastError = true)]
    private static extern bool GetWindowRect(IntPtr hWnd, out Rect rect);
    [DllImport("user32.dll")]
    private static extern bool SetProcessDPIAware();
    [DllImport("user32.dll")]
    private static extern bool EnableWindow(IntPtr hWnd, bool enable);
    [DllImport("user32.dll")]
    private static extern bool IsWindowEnabled(IntPtr hWnd);
    [DllImport("user32.dll")]
    private static extern bool IsWindowVisible(IntPtr hWnd);
    [DllImport("user32.dll")]
    private static extern bool IsIconic(IntPtr hWnd);
    [DllImport("user32.dll")]
    private static extern bool ShowWindow(IntPtr hWnd, int command);
    [DllImport("gdi32.dll")]
    private static extern IntPtr CreateRectRgn(int l, int t, int r, int b);
    [DllImport("user32.dll")]
    private static extern int GetWindowRgn(IntPtr hWnd, IntPtr hRgn);
    [DllImport("gdi32.dll")]
    private static extern int GetRgnBox(IntPtr hRgn, out Rect rect);
    [DllImport("gdi32.dll")]
    private static extern bool DeleteObject(IntPtr hObject);
    [DllImport("user32.dll")]
    private static extern IntPtr WindowFromPoint(Point point);
    [DllImport("user32.dll")]
    private static extern IntPtr GetAncestor(IntPtr hWnd, uint flags);
    [DllImport("user32.dll")]
    private static extern uint GetWindowThreadProcessId(IntPtr hWnd, out uint pid);
    [DllImport("user32.dll", CharSet = CharSet.Unicode)]
    private static extern int GetClassName(IntPtr hWnd, System.Text.StringBuilder value, int count);
    [DllImport("user32.dll")]
    private static extern IntPtr GetForegroundWindow();
    [DllImport("user32.dll")]
    private static extern bool GetCursorPos(out Point point);
    [DllImport("user32.dll")]
    private static extern int GetSystemMetrics(int index);
    [DllImport("user32.dll")]
    private static extern IntPtr MonitorFromWindow(IntPtr hWnd, uint flags);
    [DllImport("user32.dll", CharSet = CharSet.Unicode)]
    private static extern bool GetMonitorInfo(IntPtr monitor, ref MonitorInfo info);
    [DllImport("user32.dll", CharSet = CharSet.Unicode)]
    private static extern int GetWindowTextLength(IntPtr hWnd);
    [DllImport("user32.dll", CharSet = CharSet.Unicode)]
    private static extern int GetWindowText(IntPtr hWnd, System.Text.StringBuilder value, int count);
    [DllImport("user32.dll")]
    private static extern IntPtr SendMessage(IntPtr hWnd, uint msg, IntPtr wParam, IntPtr lParam);
    [DllImport("user32.dll", EntryPoint = "GetWindowLongPtrW")]
    private static extern IntPtr GetWindowLongPtr(IntPtr hWnd, int index);
    [DllImport("user32.dll", EntryPoint = "SetWindowLongPtrW", SetLastError = true)]
    private static extern IntPtr SetWindowLongPtr(IntPtr hWnd, int index, IntPtr value);
    [DllImport("user32.dll", SetLastError = true)]
    private static extern bool SetLayeredWindowAttributes(IntPtr hWnd, uint colorKey, byte alpha, uint flags);
    // R23: Electron/Node's 16ms motion timer was being rounded to mostly
    // 31ms callbacks, producing 15px stair-steps at haste speed. Keep 1ms
    // timer resolution only while this production window helper is alive so
    // both native and overlay windows follow the authored stride at 60Hz.
    [DllImport("winmm.dll")]
    private static extern uint timeBeginPeriod(uint milliseconds);
    [DllImport("winmm.dll")]
    private static extern uint timeEndPeriod(uint milliseconds);
    private static string JsonText(string value)
    {
        var b = new System.Text.StringBuilder();
        foreach (char ch in value ?? "")
        {
            if (ch == '\\') b.Append("\\\\");
            else if (ch == '"') b.Append("\\\"");
            else if (ch == '\r') b.Append("\\r");
            else if (ch == '\n') b.Append("\\n");
            else if (ch == '\t') b.Append("\\t");
            else if (ch < 32) b.Append("\\u").Append(((int)ch).ToString("x4"));
            else b.Append(ch);
        }
        return b.ToString();
    }

    private static int Main()
    {
        SetProcessDPIAware();
        timeBeginPeriod(1);
        string line;
        while ((line = Console.ReadLine()) != null)
        {
            try
            {
                string[] p = line.Trim().Split(' ');
                if (p.Length >= 4 && p[0] == "move")
                {
                    IntPtr hwnd = new IntPtr(long.Parse(p[1], CultureInfo.InvariantCulture));
                    int x = int.Parse(p[2], CultureInfo.InvariantCulture);
                    int y = int.Parse(p[3], CultureInfo.InvariantCulture);
                    bool ok = SetWindowPos(hwnd, IntPtr.Zero, x, y, 0, 0, 0x0001 | 0x0004 | 0x0010);
                    Console.WriteLine("{\"ok\":" + (ok ? "true" : "false") + ",\"move\":true,\"hwnd\":" + hwnd.ToInt64() + ",\"x\":" + x + ",\"y\":" + y + "}");
                    Console.Out.Flush();
                }
                else if (p.Length >= 2 && p[0] == "disable")
                {
                    IntPtr hwnd = new IntPtr(long.Parse(p[1], CultureInfo.InvariantCulture));
                    EnableWindow(hwnd, false);
                    bool disabled = !IsWindowEnabled(hwnd);
                    Console.WriteLine("{\"ok\":" + (disabled ? "true" : "false") + ",\"disabled\":" + (disabled ? "true" : "false") + "}");
                    Console.Out.Flush();
                }
                else if (p.Length >= 2 && p[0] == "passive")
                {
                    IntPtr hwnd = new IntPtr(long.Parse(p[1], CultureInfo.InvariantCulture));
                    long before = GetWindowLongPtr(hwnd, -20).ToInt64();
                    // DirectComposition is composed above the redirection surface.
                    // WS_EX_LAYERED makes its transparent pixels participate in DWM's
                    // per-pixel hit testing; WS_EX_TRANSPARENT defers to underlying
                    // applications; disabling removes keyboard/mouse activation.
                    long desired = before | 0x20L | 0x80000L | 0x08000000L;
                    IntPtr old = SetWindowLongPtr(hwnd, -20, new IntPtr(desired));
                    // LWA_ALPHA=255 made the zero-redirection surface an opaque
                    // black rectangle above the character. Use pure-black color
                    // keying instead: transparent DComp pixels stay transparent
                    // and click-through, while rendered character/VFX pixels remain.
                    bool keyed = SetLayeredWindowAttributes(hwnd, 0, 0, 1);
                    EnableWindow(hwnd, false);
                    long after = GetWindowLongPtr(hwnd, -20).ToInt64();
                    bool ok = after != before && (after & 0x20L) != 0 && (after & 0x80000L) != 0 && !IsWindowEnabled(hwnd);
                    Console.WriteLine("{\"ok\":" + (ok ? "true" : "false") + ",\"passive\":true,\"before\":" + before + ",\"after\":" + after + ",\"disabled\":" + (!IsWindowEnabled(hwnd) ? "true" : "false") + ",\"layered\":" + ((after & 0x80000L) != 0 ? "true" : "false") + ",\"transparent\":" + ((after & 0x20L) != 0 ? "true" : "false") + ",\"colorKeyed\":" + (keyed ? "true" : "false") + "}");
                    Console.Out.Flush();
                }
                else if (p.Length >= 2 && p[0] == "rect")
                {
                    Rect r;
                    IntPtr hwnd = new IntPtr(long.Parse(p[1], CultureInfo.InvariantCulture));
                    bool ok = GetWindowRect(hwnd, out r);
                    Console.WriteLine("{\"ok\":" + (ok ? "true" : "false") + ",\"x\":" + r.Left + ",\"y\":" + r.Top + ",\"width\":" + (r.Right - r.Left) + ",\"height\":" + (r.Bottom - r.Top) + "}");
                    Console.Out.Flush();
                }
                else if (p.Length >= 2 && p[0] == "region")
                {
                    IntPtr hwnd = new IntPtr(long.Parse(p[1], CultureInfo.InvariantCulture));
                    IntPtr rgn = CreateRectRgn(0, 0, 0, 0);
                    int type = GetWindowRgn(hwnd, rgn);
                    Rect r;
                    int got = GetRgnBox(rgn, out r);
                    DeleteObject(rgn);
                    bool ok = type != 0 && got != 0;
                    long regionId = p.Length >= 3 ? long.Parse(p[2], CultureInfo.InvariantCulture) : 0;
                    Console.WriteLine("{\"ok\":" + (ok ? "true" : "false") + ",\"region\":true,\"id\":" + regionId + ",\"type\":" + type + ",\"x\":" + r.Left + ",\"y\":" + r.Top + ",\"width\":" + (r.Right - r.Left) + ",\"height\":" + (r.Bottom - r.Top) + "}");
                    Console.Out.Flush();
                }
                else if (p.Length >= 3 && p[0] == "hit")
                {
                    Point point; point.X = int.Parse(p[1], CultureInfo.InvariantCulture); point.Y = int.Parse(p[2], CultureInfo.InvariantCulture);
                    IntPtr hit = WindowFromPoint(point);
                    uint pid = 0; if (hit != IntPtr.Zero) GetWindowThreadProcessId(hit, out pid);
                    IntPtr root = hit == IntPtr.Zero ? IntPtr.Zero : GetAncestor(hit, 2);
                    var cls = new System.Text.StringBuilder(128); if (hit != IntPtr.Zero) GetClassName(hit, cls, 128);
                    long nc = root == IntPtr.Zero ? -999 : SendMessage(root, 0x84, IntPtr.Zero, new IntPtr(((point.Y & 0xffff) << 16) | (point.X & 0xffff))).ToInt64();
                    Console.WriteLine("{\"ok\":true,\"hit\":" + (hit != IntPtr.Zero ? "true" : "false") + ",\"hwnd\":" + hit.ToInt64() + ",\"root\":" + root.ToInt64() + ",\"rootNcHitTest\":" + nc + ",\"pid\":" + pid + ",\"enabled\":" + (hit != IntPtr.Zero && IsWindowEnabled(hit) ? "true" : "false") + ",\"class\":\"" + cls.ToString().Replace("\"", "'") + "\"}");
                    Console.Out.Flush();
                }
                else if (p[0] == "observe")
                {
                    // R28 curiosity: read-only local context. Never captures
                    // pixels, keystrokes or audio; returns only cursor, screen
                    // metrics and the foreground window's rect/title/class.
                    long requestId = p.Length >= 2 ? long.Parse(p[1], CultureInfo.InvariantCulture) : 0;
                    Point cursor; bool cursorOk = GetCursorPos(out cursor);
                    IntPtr fg = GetForegroundWindow();
                    Rect wr = new Rect(); bool rectOk = fg != IntPtr.Zero && GetWindowRect(fg, out wr);
                    IntPtr mon = fg != IntPtr.Zero ? MonitorFromWindow(fg, 2) : IntPtr.Zero;
                    MonitorInfo mi = new MonitorInfo(); mi.Size = Marshal.SizeOf(typeof(MonitorInfo));
                    bool monitorOk = mon != IntPtr.Zero && GetMonitorInfo(mon, ref mi);
                    long style = fg != IntPtr.Zero ? GetWindowLongPtr(fg, -16).ToInt64() : 0;
                    var title = new System.Text.StringBuilder(512);
                    if (fg != IntPtr.Zero) GetWindowText(fg, title, title.Capacity);
                    var cls = new System.Text.StringBuilder(128);
                    if (fg != IntPtr.Zero) GetClassName(fg, cls, cls.Capacity);
                    uint pid = 0; if (fg != IntPtr.Zero) GetWindowThreadProcessId(fg, out pid);
                    int sw = GetSystemMetrics(0), sh = GetSystemMetrics(1);
                    Console.WriteLine("{\"ok\":" + (cursorOk || rectOk ? "true" : "false") + ",\"observe\":true,\"id\":" + requestId
                        + ",\"cursorOk\":" + (cursorOk ? "true" : "false") + ",\"cursorX\":" + cursor.X + ",\"cursorY\":" + cursor.Y
                        + ",\"foreground\":" + fg.ToInt64() + ",\"pid\":" + pid + ",\"title\":\"" + JsonText(title.ToString()) + "\",\"class\":\"" + JsonText(cls.ToString()) + "\""
                        + ",\"style\":" + style + ",\"monitorOk\":" + (monitorOk ? "true" : "false") + ",\"window\":{\"left\":" + wr.Left + ",\"top\":" + wr.Top + ",\"right\":" + wr.Right + ",\"bottom\":" + wr.Bottom + "}"
                        + ",\"monitor\":{\"left\":" + mi.Monitor.Left + ",\"top\":" + mi.Monitor.Top + ",\"right\":" + mi.Monitor.Right + ",\"bottom\":" + mi.Monitor.Bottom + "}"
                        + ",\"screen\":{\"width\":" + sw + ",\"height\":" + sh + "}}");
                    Console.Out.Flush();
                }
                else if (p.Length >= 2 && (p[0] == "hidewin" || p[0] == "showwin" || p[0] == "windowstate"))
                {
                    IntPtr hwnd = new IntPtr(long.Parse(p[1], CultureInfo.InvariantCulture));
                    bool changed = true;
                    if (p[0] == "hidewin") ShowWindow(hwnd, 0);
                    else if (p[0] == "showwin") ShowWindow(hwnd, 8); // SW_SHOWNA: never steal focus from a game
                    else changed = false;
                    Console.WriteLine("{\"ok\":true,\"windowstate\":true,\"changed\":" + (changed ? "true" : "false") + ",\"hwnd\":" + hwnd.ToInt64() + ",\"visible\":" + (IsWindowVisible(hwnd) ? "true" : "false") + ",\"minimized\":" + (IsIconic(hwnd) ? "true" : "false") + "}");
                    Console.Out.Flush();
                }
            }
            catch (Exception e)
            {
                Console.WriteLine("{\"ok\":false,\"error\":\"" + e.Message.Replace("\"", "'") + "\"}");
                Console.Out.Flush();
            }
        }
        timeEndPeriod(1);
        return 0;
    }
}
