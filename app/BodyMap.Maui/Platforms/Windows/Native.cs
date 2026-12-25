using System.Runtime.InteropServices;
using Windows.Graphics;

namespace BodyMap.Maui.WinUI;

/// <summary>The few Win32 functions that the Windows App SDK has no equivalent for.</summary>
internal static class Native
{
    public const uint IconError = 0x10, SetForeground = 0x10000;                    // MB_
    public const int Restore = 9;                                                   // SW_
    public const uint ShowMaximized = 3, ShowMinimized = 2, RestoreToMaximized = 2; // SW_, SW_, WPF_
    private const int ExtendedFrameBounds = 9, Cloaked = 14;                        // DWMWA_
    private const int ExStyle = -20;                                                // GWL_
    private const long SeeThrough = 0x20 | 0x80 | 0x80000;                          // WS_EX_TRANSPARENT, _TOOLWINDOW, _LAYERED

    [StructLayout(LayoutKind.Sequential)]
    public struct Rect { public int Left, Top, Right, Bottom; }

    [StructLayout(LayoutKind.Sequential)]
    public struct Placement { public uint Length, Flags, ShowCommand; public int MinX, MinY, MaxX, MaxY; public Rect Normal; }

    private delegate bool WindowCallback(nint window, nint parameter);

    [DllImport("user32.dll", CharSet = CharSet.Unicode)] public static extern int MessageBoxW(nint owner, string text, string title, uint type);
    [DllImport("user32.dll")] public static extern bool SetForegroundWindow(nint window);
    [DllImport("user32.dll")] public static extern bool ShowWindowAsync(nint window, int command);
    [DllImport("user32.dll")] public static extern bool IsIconic(nint window);
    [DllImport("user32.dll")] public static extern bool GetWindowPlacement(nint window, ref Placement placement);
    [DllImport("user32.dll")] private static extern bool IsWindowVisible(nint window);
    [DllImport("user32.dll")] private static extern bool EnumWindows(WindowCallback callback, nint parameter);
    [DllImport("user32.dll")] private static extern int GetWindowRgnBox(nint window, out Rect box);
    [DllImport("user32.dll")] private static extern nint GetWindowLongPtrW(nint window, int index);
    [DllImport("dwmapi.dll")] private static extern int DwmGetWindowAttribute(nint window, int attribute, out Rect value, int size);
    [DllImport("dwmapi.dll")] private static extern int DwmGetWindowAttribute(nint window, int attribute, out int value, int size);

    /// <summary>True when nothing of the window can be seen: minimised, on another virtual desktop, or behind other windows.</summary>
    public static bool IsHidden(nint window)
    {
        if (IsIconic(window) || IsCloaked(window)) return true;
        if (Bounds(window) is not { } own) return false;
        List<RectInt32> above = [];
        var reached = false;
        // From the front to the back. A window that may let something show through does not count as cover.
        EnumWindows((other, _) =>
        {
            if (other == window) return !(reached = true);
            if (IsWindowVisible(other) && !IsIconic(other) && ((long)GetWindowLongPtrW(other, ExStyle) & SeeThrough) == 0
                && GetWindowRgnBox(other, out var _) == 0 && !IsCloaked(other) && Bounds(other) is { } bounds) above.Add(bounds);
            return true;
        }, 0);
        return reached && Geometry.IsCovered(own, above);
    }

    private static bool IsCloaked(nint window) => DwmGetWindowAttribute(window, Cloaked, out int value, sizeof(int)) == 0 && value != 0;

    // Without the invisible resize borders that GetWindowRect includes.
    private static RectInt32? Bounds(nint window) =>
        DwmGetWindowAttribute(window, ExtendedFrameBounds, out Rect r, Marshal.SizeOf<Rect>()) == 0
            ? new RectInt32(r.Left, r.Top, r.Right - r.Left, r.Bottom - r.Top)
            : null;
}
