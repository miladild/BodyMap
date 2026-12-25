using System.Diagnostics;
using BodyMap.Maui.WinUI;
using Microsoft.AspNetCore.Components.WebView.Maui;
using Microsoft.UI.Xaml.Controls;
using Microsoft.Web.WebView2.Core;

namespace BodyMap.Maui;

public partial class MainPage
{
    private const int MaxPageErrors = 20;    // an error in the frame loop would fill the log

    // True when the figure's graphics context is gone; see src/viewer.ts.
    private const string ContextLost = "document.getElementById('gl')?.getContext('webgl2')?.isContextLost() === true";

    private int silent, pageErrors;
    private bool hidden;

    internal static MainPage? Current => Microsoft.Maui.Controls.Application.Current?.Windows is [{ Page: MainPage page }, ..] ? page : null;

    private static partial bool CanShowLog => DataFolder.Path is not null;

    private static partial void ShowLog() => Process.Start(new ProcessStartInfo(DataFolder.Path!) { UseShellExecute = true })?.Dispose();

    private static partial Task<Problem?> FindProblemAsync() => WebViewSetup.FindProblemAsync();

    private static partial void Close(BlazorWebView view) => Log.Guard("The web view did not close cleanly", () =>
    {
        var control = view.Handler?.PlatformView as WebView2;
        view.Handler?.DisconnectHandler();
        control?.Close();
    });

    /// <summary>Tells the page that its window cannot be seen (see wwwroot/index.html). Its picture stays, so nothing flashes on return.</summary>
    internal void SetHidden(bool on, bool always = false)
    {
        if (on == hidden && !always) return;
        hidden = on;
        _ = AskAsync($"setWindowHidden({(on ? "true" : "false")})");
    }

    partial void OnPageRuns()
    {
        if (hidden) SetHidden(true, always: true);
    }

    partial void Watch(BlazorWebView view)
    {
        silent = pageErrors = 0;
        view.HandlerChanged += (_, _) =>
        {
            if (view.Handler?.PlatformView is not WebView2 control) return;
            // MAUI does not look at this error and would leave the window empty.
            control.CoreWebView2Initialized += (_, e) =>
            {
                if (e.Exception is not { } error || view != web) return;
                Log.Write("The web view could not be created", error);
                Dispatcher.Dispatch(() =>
                {
                    if (view != web) return;
                    Drop();
                    Show(WebViewSetup.CannotStart(error));
                });
            };
            control.CoreProcessFailed += (sender, e) =>
            {
                var kind = e.ProcessFailedKind;
                Log.Guard("Process failure without details", () => Log.Write($"WebView2 {kind}: {e.Reason}, exit code 0x{e.ExitCode:X8}"));
                // Not from inside the event: the control is still busy with the failure.
                Dispatcher.Dispatch(() => { if (view == web) OnProcessFailedAsync(view, kind).ContinueWith(
                    t => Log.Write("Recovery failed", t.Exception), TaskContinuationOptions.OnlyOnFaulted); });
            };
        };
        view.BlazorWebViewInitialized += (_, e) => Log.Guard("The web view settings could not be set", () =>
        {
            var core = e.WebView.CoreWebView2;
            core.Settings.IsReputationCheckingRequired = false;    // only local files are shown, so there is nothing to look up online
            core.Settings.IsSwipeNavigationEnabled = false;
            core.WebMessageReceived += OnPageMessage;
        });
    }

    private async Task OnProcessFailedAsync(BlazorWebView view, CoreWebView2ProcessFailedKind kind)
    {
        switch (kind)
        {
            case CoreWebView2ProcessFailedKind.BrowserProcessExited or CoreWebView2ProcessFailedKind.RenderProcessExited:
                Recover();
                break;
            case CoreWebView2ProcessFailedKind.GpuProcessExited:
                // WebView2 starts it again and the page restores the figure itself, which keeps the view. Reload only if that fails.
                await Task.Delay(TimeSpan.FromSeconds(5));
                if (view == web && await AskAsync(ContextLost) == "true" && view == web) Recover();
                break;
            case CoreWebView2ProcessFailedKind.RenderProcessUnresponsive when silent++ == 0:
                await AskAsync("0");    // answered as soon as the page runs again
                if (view != web) break;
                silent = 0;
                Hide(Problem.NotResponding);
                break;
            case CoreWebView2ProcessFailedKind.RenderProcessUnresponsive when shown is null && silent == 2:
                Show(Problem.NotResponding);    // the event repeats about every 15 seconds
                break;
        }
    }

    // Errors of the page, sent by wwwroot/index.html. Blazor's own messages have another prefix.
    private void OnPageMessage(CoreWebView2 sender, CoreWebView2WebMessageReceivedEventArgs e) => Log.Guard("Unreadable page message", () =>
    {
        const string prefix = "bodymap-error:";
        if (e.TryGetWebMessageAsString() is { } text && text.StartsWith(prefix, StringComparison.Ordinal) && pageErrors++ < MaxPageErrors)
            Log.Write("Page error: " + text[prefix.Length..]);
    });

    private async Task<string?> AskAsync(string script)
    {
        try
        {
            return (web?.Handler?.PlatformView as WebView2)?.CoreWebView2 is { } core ? await core.ExecuteScriptAsync(script) : null;
        }
        catch (Exception e)
        {
            Log.Write("The page did not take a command", e);
            return null;
        }
    }
}
