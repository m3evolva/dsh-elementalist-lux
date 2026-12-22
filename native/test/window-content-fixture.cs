// R34 test-only external active-window content fixture. Launched only by
// active-window-vision-smoke.cjs; never part of Lux's normal runtime.
using System;
using System.Drawing;
using System.Runtime.InteropServices;
using System.Windows.Forms;
internal static class WindowContentFixture {
    [DllImport("user32.dll")] private static extern bool SetForegroundWindow(IntPtr hWnd);
    [DllImport("user32.dll")] private static extern bool BringWindowToTop(IntPtr hWnd);
    [DllImport("user32.dll")] private static extern IntPtr GetForegroundWindow();
    [DllImport("user32.dll")] private static extern uint GetWindowThreadProcessId(IntPtr hWnd, out uint pid);
    [DllImport("user32.dll")] private static extern bool AttachThreadInput(uint a, uint b, bool attach);
    [DllImport("user32.dll")] private static extern IntPtr SetFocus(IntPtr hWnd);
    [DllImport("kernel32.dll")] private static extern uint GetCurrentThreadId();
    [STAThread]
    private static void Main() {
        Application.EnableVisualStyles();
        Application.SetCompatibleTextRenderingDefault(false);
        var form = new Form {
            Text = "R34 Window Content Fixture",
            StartPosition = FormStartPosition.Manual,
            FormBorderStyle = FormBorderStyle.None,
            Bounds = Screen.PrimaryScreen.Bounds,
            BackColor = Color.FromArgb(246, 248, 250),
            TopMost = true,
            ShowInTaskbar = true
        };
        var font = new Font("Microsoft YaHei UI", 48, FontStyle.Bold);
        var body = new Font("Microsoft YaHei UI", 38, FontStyle.Regular);
        var title = new Label { Text = "火星温室实验记录", Font = font, ForeColor = Color.FromArgb(15, 25, 40), AutoSize = true, Location = new Point(180, 170) };
        var text = new Label { Text = "水循环系统检查\r\n罗勒幼苗已经发芽\r\n回收水足够，周五检查光照", Font = body, ForeColor = Color.FromArgb(20, 35, 50), AutoSize = true, Location = new Point(190, 380) };
        form.Controls.Add(title);
        form.Controls.Add(text);
        form.Shown += delegate {
            form.Activate(); form.Focus(); form.TopMost = true;
            uint ignored; uint foregroundThread = GetWindowThreadProcessId(GetForegroundWindow(), out ignored);
            uint current = GetCurrentThreadId();
            AttachThreadInput(current, foregroundThread, true);
            BringWindowToTop(form.Handle); SetForegroundWindow(form.Handle); SetFocus(form.Handle);
            AttachThreadInput(current, foregroundThread, false);
        };
        Application.Run(form);
    }
}
