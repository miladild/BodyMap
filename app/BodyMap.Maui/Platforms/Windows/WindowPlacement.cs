using System.Runtime.InteropServices;
using System.Text.Json;
using Microsoft.UI.Windowing;
using Windows.Graphics;

namespace BodyMap.Maui.WinUI;

/// <summary>Remembers where the window was, in screen pixels.</summary>
internal sealed record WindowPlacement(int X, int Y, int Width, int Height, bool Maximised)
{
    private static WindowPlacement? saved;

    public RectInt32 Bounds => new(X, Y, Width, Height);

    public static WindowPlacement? Load()
    {
        if (DataFolder.File("window.json") is not { } path || !File.Exists(path)) return null;
        try
        {
            saved = JsonSerializer.Deserialize<WindowPlacement>(File.ReadAllText(path));
            return saved is { Width: > 0, Height: > 0 } ? saved : null;
        }
        catch (Exception e) when (e is JsonException or IOException or UnauthorizedAccessException)
        {
            Log.Write("The window position could not be read", e);
            return null;
        }
    }

    public static void Save(nint window)
    {
        var now = new Native.Placement { Length = (uint)Marshal.SizeOf<Native.Placement>() };
        if (DataFolder.File("window.json") is not { } path || !Native.GetWindowPlacement(window, ref now)) return;
        // The size to restore to is relative to the primary screen's work area, which matters when the taskbar is at the top or left.
        var primary = DisplayArea.Primary;
        int dx = primary.WorkArea.X - primary.OuterBounds.X, dy = primary.WorkArea.Y - primary.OuterBounds.Y;
        var r = now.Normal;
        var maximised = now.ShowCommand == Native.ShowMaximized
            || (now.ShowCommand == Native.ShowMinimized && (now.Flags & Native.RestoreToMaximized) != 0);
        var placement = new WindowPlacement(r.Left + dx, r.Top + dy, r.Right - r.Left, r.Bottom - r.Top, maximised);
        if (placement == saved) return;
        File.WriteAllText(path, JsonSerializer.Serialize(placement));
        saved = placement;
    }
}
