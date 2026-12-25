using Microsoft.Web.WebView2.Core;

namespace BodyMap.Maui.WinUI;

/// <summary>
/// WebView2 options, set through its standard environment variables: on Windows, MAUI's BlazorWebView creates the control without the
/// options given to its BlazorWebViewInitializing event. A variable that is already set wins. Browser arguments are left alone, so
/// WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS works as documented and no debugging port is open by default.
/// </summary>
internal static class WebViewSetup
{
    private const int OldestVersion = 111;    // for color-mix() in the page's styles
    private const string DownloadPage = "https://developer.microsoft.com/microsoft-edge/webview2/consumer/";

    public static void Configure()
    {
        // The default folder is next to the .exe, which is read-only under Program Files.
        if (DataFolder.File("WebView2") is { } folder) SetDefault("WEBVIEW2_USER_DATA_FOLDER", folder);
        // AARRGGBB, the same as WindowSetup.Ink. The DefaultBackgroundColor property alone can still flash white at startup.
        SetDefault("WEBVIEW2_DEFAULT_BACKGROUND_COLOR", "FF0A0E16");
    }

    /// <summary>Tries the steps that MAUI takes without reporting their errors. Creating the environment does not start the browser yet.</summary>
    public static async Task<Problem?> FindProblemAsync()
    {
        if (DataFolder.Path is null)
            return new("There is no folder to write to", "The program keeps its browser data in your local app data folder or the Temp folder, and it can write to neither. Check that the disk is not full and that you have access to those folders.");
        try
        {
            var version = CoreWebView2Environment.GetAvailableBrowserVersionString();
            if (string.IsNullOrEmpty(version)) return Missing;
            Log.Write($"WebView2 Runtime {version}");
            if (int.TryParse(version.Split('.')[0], out var major) && major < OldestVersion)
                return new("The WebView2 Runtime is too old", $"This PC has version {version}; the atlas needs version {OldestVersion} or later. Get the current one from Microsoft, then choose Try again.", "Open Microsoft's download page", DownloadPage);
            await CoreWebView2Environment.CreateWithOptionsAsync(null, null, null);
            return null;
        }
        catch (FileNotFoundException)
        {
            return Missing;
        }
        catch (Exception e)
        {
            Log.Write("The WebView2 environment could not be created", e);
            return CannotStart(e);
        }
    }

    public static Problem CannotStart(Exception error) => new("The WebView2 Runtime could not start", (uint)error.HResult switch
    {
        0x8007139F => "Another copy of this program seems to run with other rights, for example as administrator. Close it, then choose Try again.",
        0x80070005 or 0x800700B7 or 0x80070050 => $"It cannot write to its data folder, {Environment.GetEnvironmentVariable("WEBVIEW2_USER_DATA_FOLDER")}. Close the program, delete or rename that folder, and start again.",
        0x80070070 => "The disk is full, or an update of the runtime waits for a restart of the PC.",
        _ => "Restart the PC and try again. If that does not help, install the runtime again from Microsoft.",
    } + Problem.Details(error), "Open Microsoft's download page", DownloadPage);

    private static Problem Missing { get; } = new("The WebView2 Runtime is missing",
        "The atlas is drawn by Microsoft's WebView2 Runtime. It is part of Windows 11 and most Windows 10 PCs, but it is not installed here. Get it from Microsoft (it is free), then choose Try again.",
        "Open Microsoft's download page", DownloadPage);

    private static void SetDefault(string name, string value)
    {
        if (string.IsNullOrEmpty(Environment.GetEnvironmentVariable(name))) Environment.SetEnvironmentVariable(name, value);
    }
}
