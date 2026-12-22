// Read-only helper for Windows Explorer's desktop icon list.
// Usage: DeskIcons.exe --locate <filename>  -> name, icon bounds and item bounds in screen pixels
//        DeskIcons.exe --list               -> all visible desktop items, tab separated
// No shell automation, file opening, or changes to the desktop are performed.
using System;
using System.Collections.Generic;
using System.Runtime.InteropServices;
using System.Text;

class DeskIcons
{
    [DllImport("user32.dll", CharSet = CharSet.Unicode)]
    static extern IntPtr FindWindow(string cls, string title);
    [DllImport("user32.dll", CharSet = CharSet.Unicode)]
    static extern IntPtr FindWindowEx(IntPtr parent, IntPtr after, string cls, string title);
    delegate bool EnumWindowsProc(IntPtr hwnd, IntPtr lParam);
    [DllImport("user32.dll")]
    static extern bool EnumWindows(EnumWindowsProc cb, IntPtr lParam);
    [DllImport("user32.dll")]
    static extern IntPtr SendMessage(IntPtr hWnd, uint msg, IntPtr wParam, IntPtr lParam);
    [DllImport("user32.dll")]
    static extern bool ClientToScreen(IntPtr hWnd, ref POINT point);
    [DllImport("user32.dll")]
    static extern bool SetProcessDpiAwarenessContext(IntPtr value);
    [DllImport("kernel32.dll")]
    static extern IntPtr OpenProcess(uint access, bool inherit, uint pid);
    [DllImport("kernel32.dll")]
    static extern IntPtr VirtualAllocEx(IntPtr hp, IntPtr addr, UIntPtr size, uint type, uint protect);
    [DllImport("kernel32.dll")]
    static extern bool VirtualFreeEx(IntPtr hp, IntPtr addr, UIntPtr size, uint type);
    [DllImport("kernel32.dll")]
    static extern bool ReadProcessMemory(IntPtr hp, IntPtr addr, byte[] buf, int size, out IntPtr read);
    [DllImport("kernel32.dll")]
    static extern bool WriteProcessMemory(IntPtr hp, IntPtr addr, byte[] buf, int size, out IntPtr written);
    [DllImport("kernel32.dll")]
    static extern bool CloseHandle(IntPtr h);
    [DllImport("user32.dll")]
    static extern uint GetWindowThreadProcessId(IntPtr h, out uint pid);

    [StructLayout(LayoutKind.Sequential)]
    struct POINT { public int X; public int Y; }
    [StructLayout(LayoutKind.Sequential, CharSet = CharSet.Unicode)]
    struct LVITEM
    {
        public uint mask; public int iItem; public int iSubItem; public uint state; public uint stateMask;
        public IntPtr pszText; public int cchTextMax; public int iImage; public IntPtr lParam;
        public int iIndent; public int iGroupId; public uint cColumns; public IntPtr puColumns;
        public IntPtr piColFmt; public int iGroup;
    }

    const uint LVM_GETITEMCOUNT = 0x1004;
    const uint LVM_GETITEMRECT = 0x100E;
    const uint LVM_GETITEMPOSITION = 0x1010;
    const uint LVM_GETITEMTEXTW = 0x1073;
    const uint LVIF_TEXT = 1;
    const uint LVIR_BOUNDS = 0;
    const uint LVIR_ICON = 1;

    static IntPtr DesktopList()
    {
        IntPtr def = IntPtr.Zero;
        IntPtr prog = FindWindow("Progman", null);
        if (prog != IntPtr.Zero) def = FindWindowEx(prog, IntPtr.Zero, "SHELLDLL_DefView", null);
        if (def == IntPtr.Zero)
        {
            EnumWindows(delegate(IntPtr h, IntPtr l)
            {
                IntPtr d = FindWindowEx(h, IntPtr.Zero, "SHELLDLL_DefView", null);
                if (d != IntPtr.Zero) { def = d; return false; }
                return true;
            }, IntPtr.Zero);
        }
        return def == IntPtr.Zero ? IntPtr.Zero : FindWindowEx(def, IntPtr.Zero, "SysListView32", null);
    }

    static bool ReadRect(IntPtr hp, IntPtr remote, IntPtr hwnd, int index, uint kind, out int l, out int t, out int r, out int b)
    {
        l = t = r = b = 0;
        byte[] code = BitConverter.GetBytes(kind); IntPtr written;
        if (!WriteProcessMemory(hp, remote, code, code.Length, out written)) return false;
        SendMessage(hwnd, LVM_GETITEMRECT, (IntPtr)index, remote);
        byte[] buf = new byte[16]; IntPtr read;
        if (!ReadProcessMemory(hp, remote, buf, buf.Length, out read)) return false;
        l = BitConverter.ToInt32(buf, 0); t = BitConverter.ToInt32(buf, 4);
        r = BitConverter.ToInt32(buf, 8); b = BitConverter.ToInt32(buf, 12);
        POINT p = new POINT(); p.X = l; p.Y = t; ClientToScreen(hwnd, ref p);
        r = p.X + (r - l);
        b = p.Y + (b - t);
        l = p.X; t = p.Y;
        return true;
    }

    static List<string> Items(IntPtr hwnd)
    {
        List<string> result = new List<string>();
        uint pid; GetWindowThreadProcessId(hwnd, out pid);
        IntPtr hp = OpenProcess(0x1F0FF, false, pid);
        if (hp == IntPtr.Zero) return result;
        IntPtr mem = VirtualAllocEx(hp, IntPtr.Zero, (UIntPtr)4096, 0x3000, 4);
        if (mem == IntPtr.Zero) { CloseHandle(hp); return result; }
        try
        {
            int count = (int)SendMessage(hwnd, LVM_GETITEMCOUNT, IntPtr.Zero, IntPtr.Zero);
            int size = Marshal.SizeOf(typeof(LVITEM));
            IntPtr itemRemote = mem;
            IntPtr textRemote = IntPtr.Add(mem, size + 32);
            IntPtr widgetRemote = IntPtr.Add(mem, 2200);
            for (int i = 0; i < count; i++)
            {
                LVITEM item = new LVITEM(); item.mask = LVIF_TEXT; item.iItem = i; item.pszText = textRemote; item.cchTextMax = 260;
                byte[] data = new byte[size]; IntPtr lp = Marshal.AllocHGlobal(size); Marshal.StructureToPtr(item, lp, false); Marshal.Copy(lp, data, 0, size); Marshal.FreeHGlobal(lp);
                IntPtr written; if (!WriteProcessMemory(hp, itemRemote, data, data.Length, out written)) continue;
                SendMessage(hwnd, LVM_GETITEMTEXTW, (IntPtr)i, itemRemote);
                byte[] txt = new byte[600]; IntPtr read; if (!ReadProcessMemory(hp, textRemote, txt, txt.Length, out read)) continue;
                string name = Encoding.Unicode.GetString(txt); int z = name.IndexOf('\0'); if (z >= 0) name = name.Substring(0, z);
                int il, it, ir, ib, bl, bt, br, bb;
                bool okIcon = ReadRect(hp, widgetRemote, hwnd, i, LVIR_ICON, out il, out it, out ir, out ib);
                bool okBounds = ReadRect(hp, widgetRemote, hwnd, i, LVIR_BOUNDS, out bl, out bt, out br, out bb);
                result.Add(name + "\t" + il + "\t" + it + "\t" + (ir - il) + "\t" + (ib - it) + "\t" + bl + "\t" + bt + "\t" + (br - bl) + "\t" + (bb - bt));
            }
        }
        finally { VirtualFreeEx(hp, mem, (UIntPtr)4096, 0x8000); CloseHandle(hp); }
        return result;
    }

    static int Main(string[] args)
    {
        Console.OutputEncoding = new UTF8Encoding(false);
        try { SetProcessDpiAwarenessContext(new IntPtr(-4)); } catch { }
        IntPtr hwnd = DesktopList();
        if (hwnd == IntPtr.Zero) { Console.Error.WriteLine("desktop list unavailable"); return 3; }
        List<string> items = Items(hwnd);
        if (args.Length >= 2 && args[0] == "--locate")
        {
            string want = args[1];
            foreach (string row in items)
            {
                string name = row.Substring(0, row.IndexOf('\t'));
                if (string.Equals(name, want, StringComparison.OrdinalIgnoreCase)
                    || string.Equals(name + ".lnk", want, StringComparison.OrdinalIgnoreCase)
                    || (want.StartsWith(name + ".", StringComparison.OrdinalIgnoreCase) && name.Length > 0))
                { Console.WriteLine(row); return 0; }
            }
            return 2;
        }
        if (args.Length >= 1 && args[0] == "--list") { foreach (string row in items) Console.WriteLine(row); return 0; }
        Console.WriteLine("usage: DeskIcons.exe --locate <filename> | --list"); return 1;
    }
}
