using Microsoft.AspNetCore.Components.WebView.Maui;

namespace BodyMap.Maui;

// WKWebView is part of macOS and hides the page itself when the window is minimised or covered.
public partial class MainPage
{
    private static partial bool CanShowLog => false;
    private static partial void ShowLog() { }
    private static partial Task<Problem?> FindProblemAsync() => Task.FromResult<Problem?>(null);
    private static partial void Close(BlazorWebView view) => view.Handler?.DisconnectHandler();
}
