// Test-only external fullscreen application fixture for R29. It is not part of
// Lux and is launched only by fullscreen-minimize-smoke.cjs then killed.
using System;
using System.Drawing;
using System.Windows.Forms;
internal static class FullscreenFixture {
    [STAThread]
    private static void Main() {
        Application.EnableVisualStyles();
        Application.SetCompatibleTextRenderingDefault(false);
        var screen = Screen.PrimaryScreen.Bounds;
        var form = new Form {
            Text = "Lux R29 fullscreen game fixture",
            FormBorderStyle = FormBorderStyle.None,
            StartPosition = FormStartPosition.Manual,
            Bounds = screen,
            BackColor = Color.FromArgb(18, 25, 38),
            ShowInTaskbar = true,
            TopMost = true
        };
        form.Shown += delegate { form.Activate(); form.Focus(); };
        Application.Run(form);
    }
}
