using Microsoft.AspNetCore.Components.WebView.Maui;
using WebKit;

namespace BodyMap.Maui;

// WKWebView is part of iOS and hides the page itself while the app is in the background.
public partial class MainPage
{
    private bool runs;

    private static partial bool CanShowLog => false;
    private static partial void ShowLog() { }
    private static partial Task<Problem?> FindProblemAsync() => Task.FromResult<Problem?>(null);
    private static partial void Close(BlazorWebView view) => view.Handler?.DisconnectHandler();

    // The page keeps clear of the status bar, the notch and the home indicator. The web view makes room for the keyboard itself.
    partial void Prepare() => SafeAreaEdges = new(SafeAreaRegions.Container);

    partial void Watch(BlazorWebView view)
    {
        runs = false;
        view.BlazorWebViewInitialized += (_, e) => e.WebView.Opaque = false;    // white until its page has painted
    }

    partial void OnPageRuns() => runs = true;

    /// <summary>iOS may end the page's process in the background, which leaves an empty view, so the page is started again on return.</summary>
    internal async void SetPaused(bool on)
    {
        if (on || !runs || web is not { Handler.PlatformView: WKWebView control } view || await HasPageAsync(control) || view != web) return;
        Log.Write("The page was gone after a pause");
        Drop();
        _ = StartAsync();
    }

    private static async Task<bool> HasPageAsync(WKWebView control)
    {
        try
        {
            return (await control.EvaluateJavaScriptAsync("typeof setWindowHidden"))?.ToString() == "function";
        }
        catch (Exception e)
        {
            Log.Write("The page did not answer", e);
            return false;
        }
    }
}
