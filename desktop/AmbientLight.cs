// Windows desktop illumination for the transparent companion.
// Input is the companion HWND, then one newline per sample. No images,
// individual pixel colors, filenames or desktop coordinates leave this process.
using System;
using System.Runtime.InteropServices;

internal static class AmbientLight
{
    [StructLayout(LayoutKind.Sequential)]
    struct Rect { public int Left, Top, Right, Bottom; }
    [StructLayout(LayoutKind.Sequential)]
    struct MonitorInfo { public int Size; public Rect Monitor, Work; public int Flags; }

    [DllImport("user32.dll")] static extern bool SetProcessDpiAwarenessContext(IntPtr value);
    [DllImport("user32.dll")] static extern bool GetWindowRect(IntPtr hwnd, out Rect rect);
    [DllImport("user32.dll")] static extern bool IsWindowVisible(IntPtr hwnd);
    [DllImport("user32.dll")] static extern bool IsIconic(IntPtr hwnd);
    [DllImport("user32.dll")] static extern IntPtr MonitorFromWindow(IntPtr hwnd, int flags);
    [DllImport("user32.dll", CharSet=CharSet.Unicode)] static extern bool GetMonitorInfo(IntPtr monitor, ref MonitorInfo info);
    [DllImport("user32.dll")] static extern IntPtr GetDC(IntPtr hwnd);
    [DllImport("user32.dll")] static extern int ReleaseDC(IntPtr hwnd, IntPtr dc);
    [DllImport("gdi32.dll")] static extern uint GetPixel(IntPtr dc, int x, int y);

    static string Sample(IntPtr hwnd)
    {
        Rect r;
        var info = new MonitorInfo { Size=Marshal.SizeOf(typeof(MonitorInfo)) };
        if (!IsWindowVisible(hwnd) || IsIconic(hwnd) || !GetWindowRect(hwnd, out r) ||
            !GetMonitorInfo(MonitorFromWindow(hwnd, 2), ref info)) return "-";
        int width=r.Right-r.Left, height=r.Bottom-r.Top;
        if (width<=0 || height<=0) return "-";
        // Work in physical pixels on the current monitor. Never clamp a
        // sample onto the character, another monitor, or the taskbar.
        int pad=Math.Max(6, Math.Min(width,height)/32);
        Rect work=info.Work;
        IntPtr dc=GetDC(IntPtr.Zero);
        if (dc==IntPtr.Zero) return "-";
        int red=0, green=0, blue=0, count=0;
        int[] sides={-1,-1,-1,-1};
        try {
            for (int side=0; side<4; side++) {
                int sum=0,n=0;
                for (int i=1;i<=5;i++) {
                    int x=side==0?r.Left-pad:side==1?r.Right+pad:r.Left+width*i/6;
                    int y=side==2?r.Top-pad:side==3?r.Bottom+pad:r.Top+height*i/6;
                    if (x<work.Left || x>=work.Right || y<work.Top || y>=work.Bottom) continue;
                    uint pixel=GetPixel(dc,x,y);
                    if (pixel==0xffffffffu) continue;
                    int a=(int)(pixel&255),b=(int)((pixel>>8)&255),c=(int)((pixel>>16)&255);
                    red+=a;green+=b;blue+=c;sum+=54*a+183*b+19*c;n++;count++;
                }
                if(n>0)sides[side]=sum/(256*n);
            }
        } finally { ReleaseDC(IntPtr.Zero,dc); }
        // Discard an in-flight sample when a move or DPI change raced it.
        Rect next;
        if (count<4 || !GetWindowRect(hwnd,out next) || next.Left!=r.Left || next.Top!=r.Top ||
            next.Right!=r.Right || next.Bottom!=r.Bottom) return "-";
        int dx=sides[0]>=0 && sides[1]>=0 ? sides[1]-sides[0] : 0;
        int dy=sides[2]>=0 && sides[3]>=0 ? sides[2]-sides[3] : 0;
        return String.Join(" ",new int[]{red/count,green/count,blue/count,dx,dy});
    }

    static int Main(string[] args)
    {
        long handle;
        if (args.Length!=1 || !Int64.TryParse(args[0],out handle) || handle==0) return 2;
        try { if(!SetProcessDpiAwarenessContext(new IntPtr(-4)))return 3; }
        catch(EntryPointNotFoundException) { return 3; }
        var hwnd=new IntPtr(handle);
        try {
            while(Console.ReadLine()!=null) {
                Console.WriteLine(Sample(hwnd));
                Console.Out.Flush();
            }
        } catch(System.IO.IOException) { }
        return 0;
    }
}

