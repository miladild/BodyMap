using Microsoft.AspNetCore.Components.WebView.Maui;
using Microsoft.Maui.LifecycleEvents;
using Microsoft.Maui.Platform;
using Microsoft.UI.Windowing;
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

    // Runs on the UI thread after MAUI has filled and sized the window, just before it is shown. None of this is worth failing the start.
    private static void OnWindowCreated(Microsoft.UI.Xaml.Window window)
    {
        Log.Guard("The window colours could not be set", () =>
        {
            // MAUI draws the title bar over this panel; its text is light because Platforms/Windows/App.xaml asks for the dark theme.
            if (window.Content is Microsoft.UI.Xaml.Controls.Panel root) root.Background = new Microsoft.UI.Xaml.Media.SolidColorBrush(Ink);
            if (AppWindowTitleBar.IsCustomizationSupported()) StyleCaptionButtons(window.AppWindow.TitleBar);
        });
        Log.Guard("The window could not be placed", () => Place(window));
        Log.Guard("The window is not watched", () => Watch(window));
        Log.Write("The window is ready");
    }

    // Their normal background stays transparent, as MAUI sets it. Not available on older Windows 10 versions.
    private static void StyleCaptionButtons(AppWindowTitleBar bar)
    {
        bar.ButtonForegroundColor = bar.ButtonHoverForegroundColor = bar.ButtonPressedForegroundColor = Bone;
        bar.ButtonInactiveForegroundColor = Muted;
        bar.ButtonHoverBackgroundColor = bar.ButtonPressedBackgroundColor = Hover;
    }

    // Where the window was last time, or centred; always inside the visible part of a screen.
    private static void Place(Microsoft.UI.Xaml.Window window)
    {
        var app = window.AppWindow;
        var saved = WindowPlacement.Load();
        var area = (saved is null
            ? DisplayArea.GetFromWindowId(app.Id, DisplayAreaFallback.Nearest)
            : DisplayArea.GetFromRect(saved.Bounds, DisplayAreaFallback.Nearest)).WorkArea;
        var bounds = saved is null ? Geometry.Centre(app.Size.Width, app.Size.Height, area) : Geometry.Fit(saved.Bounds, area);

        app.MoveAndResize(bounds);
        // The minimum size of App.cs does not fit on a small screen with large scaling.
        if (window.GetWindow() is Window { } page)
        {
            var density = window.GetDisplayDensity();
            page.MinimumWidth = Math.Min(page.MinimumWidth, area.Width / density);
            page.MinimumHeight = Math.Min(page.MinimumHeight, area.Height / density);
        }
        app.MoveAndResize(bounds);    // again: Windows rescales a window that arrives on a screen with other scaling
        if (saved?.Maximised == true && app.Presenter is OverlappedPresenter presenter) presenter.Maximize();
    }

    // The page stops drawing while its window cannot be seen. WinUI reports only a minimised window, so while another window is
    // active this looks once a second whether something is left to see.
    private static void Watch(Microsoft.UI.Xaml.Window window)
    {
        var handle = window.GetWindowHandle();
        var timer = window.DispatcherQueue.CreateTimer();
        timer.Interval = TimeSpan.FromSeconds(1);
        timer.Tick += (_, _) => MainPage.Current?.SetHidden(Native.IsHidden(handle));
        window.Activated += (_, e) =>
        {
            if (e.WindowActivationState == Microsoft.UI.Xaml.WindowActivationState.Deactivated)
            {
                timer.Start();
                Log.Guard("The window position could not be saved", () => WindowPlacement.Save(handle));
            }
            else
            {
                timer.Stop();
                MainPage.Current?.SetHidden(false, always: true);
            }
        };
        window.Closed += (_, _) =>
        {
            timer.Stop();
            Log.Guard("The window position could not be saved", () => WindowPlacement.Save(handle));
        };
    }
}
