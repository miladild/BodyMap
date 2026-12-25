namespace BodyMap.Maui.WinUI;

/// <summary>
/// WebView2 options, set through its standard environment variables: on Windows, MAUI's BlazorWebView creates the control without the
/// options given to its BlazorWebViewInitializing event. A variable that is already set wins. Browser arguments are left alone, so
/// WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS works as documented and no debugging port is open by default.
/// </summary>
internal static class WebViewSetup
{
    public static void Configure()
    {
        // The default folder is next to the .exe, which is read-only under Program Files.
        SetDefault("WEBVIEW2_USER_DATA_FOLDER", Path.Combine(FileSystem.AppDataDirectory, "WebView2"));
        // AARRGGBB, the same as WindowSetup.Ink. The DefaultBackgroundColor property alone can still flash white at startup.
        SetDefault("WEBVIEW2_DEFAULT_BACKGROUND_COLOR", "FF0A0E16");
    }

    private static void SetDefault(string name, string value)
    {
        if (string.IsNullOrEmpty(Environment.GetEnvironmentVariable(name))) Environment.SetEnvironmentVariable(name, value);
    }
}
