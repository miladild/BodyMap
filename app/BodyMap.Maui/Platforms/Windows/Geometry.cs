using Windows.Graphics;

namespace BodyMap.Maui.WinUI;

internal static class Geometry
{
    /// <summary>Shrinks and moves a window until it lies inside the area.</summary>
    public static RectInt32 Fit(RectInt32 window, RectInt32 area)
    {
        int width = Math.Clamp(window.Width, 1, area.Width), height = Math.Clamp(window.Height, 1, area.Height);
        return new(Math.Clamp(window.X, area.X, area.X + area.Width - width), Math.Clamp(window.Y, area.Y, area.Y + area.Height - height), width, height);
    }

    public static RectInt32 Centre(int width, int height, RectInt32 area) =>
        Fit(new(area.X + (area.Width - width) / 2, area.Y + (area.Height - height) / 2, width, height), area);

    /// <summary>True when the covers together hide the whole target.</summary>
    public static bool IsCovered(RectInt32 target, IEnumerable<RectInt32> covers)
    {
        List<RectInt32> open = [target];
        foreach (var cover in covers)
        {
            open = [.. open.SelectMany(part => Subtract(part, cover))];
            if (open.Count == 0) return true;
        }
        return false;
    }

    // What is left of a rectangle: at most a strip above, below, left and right of the cover.
    private static IEnumerable<RectInt32> Subtract(RectInt32 a, RectInt32 b)
    {
        int left = Math.Max(a.X, b.X), right = Math.Min(a.X + a.Width, b.X + b.Width);
        int top = Math.Max(a.Y, b.Y), bottom = Math.Min(a.Y + a.Height, b.Y + b.Height);
        if (left >= right || top >= bottom) { yield return a; yield break; }
        if (top > a.Y) yield return new(a.X, a.Y, a.Width, top - a.Y);
        if (bottom < a.Y + a.Height) yield return new(a.X, bottom, a.Width, a.Y + a.Height - bottom);
        if (left > a.X) yield return new(a.X, top, left - a.X, bottom - top);
        if (right < a.X + a.Width) yield return new(right, top, a.X + a.Width - right, bottom - top);
    }
}
