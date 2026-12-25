using Microsoft.AspNetCore.Components.WebView.Maui;
using Microsoft.Maui.LifecycleEvents;
using Microsoft.UI.Windowing;
using Windows.Graphics;
using Color = Windows.UI.Color;

namespace BodyMap.Maui.WinUI;

/// <summary>Dark from the first frame: window, title bar and web view all start in the page's ink colour.</summary>
internal static class WindowSetup
{
    private static readonly Color Ink = Color.FromArgb(255, 0x0A, 0x0E, 0x16);
    private static readonly Color Hover = Color.FromArgb(255, 0x1B, 0x24, 0x35);
    private static readonly Color Bone = Color.FromArgb(255, 0xEF, 0xE6, 0xD6);
    private static readonly Color Muted = Color.FromArgb(255, 0x93, 0x9C, 0xAB);

    public static void Configure(MauiAppBuilder builder)
    {
        BlazorWebViewHandler.BlazorWebViewMapper.AppendToMapping("InkBackground",
            static (handler, _) => handler.PlatformView.DefaultBackgroundColor = Ink);
        builder.ConfigureLifecycleEvents(static events =>
            events.AddWindows(static windows => windows.OnWindowCreated(OnWindowCreated)));
    }

    // Runs on the UI thread after MAUI has filled and sized the window, just before it is shown.
    private static void OnWindowCreated(Microsoft.UI.Xaml.Window window)
    {
        // MAUI draws the title bar over this panel; its text is light because Platforms/Windows/App.xaml asks for the dark theme.
        if (window.Content is Microsoft.UI.Xaml.Controls.Panel root) root.Background = new Microsoft.UI.Xaml.Media.SolidColorBrush(Ink);
        if (AppWindowTitleBar.IsCustomizationSupported()) StyleCaptionButtons(window.AppWindow.TitleBar);
        FitToScreen(window.AppWindow);
    }

    // Their normal background stays transparent, as MAUI sets it. Not available on older Windows 10 versions.
    private static void StyleCaptionButtons(AppWindowTitleBar bar)
    {
        bar.ButtonForegroundColor = bar.ButtonHoverForegroundColor = bar.ButtonPressedForegroundColor = Bone;
        bar.ButtonInactiveForegroundColor = Muted;
        bar.ButtonHoverBackgroundColor = bar.ButtonPressedBackgroundColor = Hover;
    }

    // Centres the window, and shrinks it where the default size does not fit, as on a small laptop screen.
    private static void FitToScreen(AppWindow window)
    {
        var area = DisplayArea.GetFromWindowId(window.Id, DisplayAreaFallback.Nearest).WorkArea;
        int width = Math.Min(window.Size.Width, area.Width), height = Math.Min(window.Size.Height, area.Height);
        window.MoveAndResize(new RectInt32(area.X + (area.Width - width) / 2, area.Y + (area.Height - height) / 2, width, height));
    }
}
