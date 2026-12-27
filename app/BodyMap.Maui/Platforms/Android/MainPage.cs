using System.Text.RegularExpressions;
using Android.Webkit;
using Microsoft.AspNetCore.Components.WebView.Maui;
using Microsoft.Maui.Controls.PlatformConfiguration.AndroidSpecific;
using Microsoft.Maui.Platform;
using AndroidApplication = Microsoft.Maui.Controls.PlatformConfiguration.AndroidSpecific.Application;
using WebView = Android.Webkit.WebView;

namespace BodyMap.Maui;

public partial class MainPage
{
    private const int OldestVersion = 111;    // for color-mix() in the page's styles, as in Platforms/Windows/WebViewSetup.cs
    private const string StorePage = "https://play.google.com/store/apps/details?id=com.google.android.webview";
    private static readonly TimeSpan AnswerTime = TimeSpan.FromSeconds(3);

    private static partial bool CanShowLog => false;
    private static partial void ShowLog() { }
    private static partial void Close(BlazorWebView view) => view.Handler?.DisconnectHandler();

    // The page keeps clear of the system bars, the camera cut-out and the keyboard. MAUI's default, Pan, would push it up instead.
    partial void Prepare()
    {
        SafeAreaEdges = SafeAreaEdges.All;
        if (Microsoft.Maui.Controls.Application.Current is { } app)
            AndroidApplication.SetWindowSoftInputModeAdjust(app, WindowSoftInputModeAdjust.Resize);
    }

    // A WebView is white until its page has painted.
    partial void Watch(BlazorWebView view) =>
        view.BlazorWebViewInitialized += (_, e) => e.WebView.SetBackgroundColor(BackgroundColor.ToPlatform());

    /// <summary>The user agent names the Chromium version, whoever made the WebView; asking for it fails when there is none.</summary>
    private static partial Task<Problem?> FindProblemAsync()
    {
        try
        {
            var agent = WebSettings.GetDefaultUserAgent(Platform.AppContext) ?? "";
            Log.Write($"WebView {agent}");
            return Task.FromResult(int.TryParse(ChromeVersion().Match(agent).Groups[1].Value, out var major) && major < OldestVersion
                ? new Problem("Android System WebView is too old", $"This device has version {major}; the atlas needs version {OldestVersion} or later. Update it in the Play Store, then choose Try again.", "Open the Play Store", StorePage)
                : null);
        }
        catch (Exception e)
        {
            Log.Write("There is no usable WebView", e);
            return Task.FromResult<Problem?>(new("Android System WebView is missing",
                "The atlas is drawn by Android System WebView, which is missing or switched off on this device. Install it or switch it on, then choose Try again.", "Open the Play Store", StorePage));
        }
    }

    [GeneratedRegex(@"Chrome/(\d+)")]
    private static partial Regex ChromeVersion();

    /// <summary>Paused, the web view reports the page as hidden, and the page then stops drawing (see src/viewer.ts).</summary>
    internal void SetPaused(bool on)
    {
        if (web?.Handler?.PlatformView is not WebView control) return;
        if (on) control.OnPause();
        else control.OnResume();
    }

    // MAUI wants to know at once whether the button was used, but the page answers later. So the page always takes it, and leaves the app itself.
    protected override bool OnBackButtonPressed()
    {
        _ = GoBackAsync();
        return true;
    }

    private async Task GoBackAsync()
    {
        try
        {
            if (shown is { CanContinue: true }) Hide();
            else if (shown is not null || await AskAsync("goBack()") != "true") Platform.CurrentActivity?.MoveTaskToBack(true);
        }
        catch (Exception e)
        {
            Log.Write("Going back failed", e);
        }
    }

    /// <summary>Runs a script and returns its result as JSON; null when the page does not answer in time.</summary>
    private async Task<string?> AskAsync(string script)
    {
        if (web?.Handler?.PlatformView is not WebView control) return null;
        var answer = new TaskCompletionSource<string?>();
        control.EvaluateJavascript(script, new Answer(answer));
        return await Task.WhenAny(answer.Task, Task.Delay(AnswerTime)) == answer.Task ? await answer.Task : null;
    }

    private sealed class Answer(TaskCompletionSource<string?> result) : Java.Lang.Object, IValueCallback
    {
        public void OnReceiveValue(Java.Lang.Object? value) => result.TrySetResult(value?.ToString());
    }
}
