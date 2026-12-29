using BodyMap.Shared;
using Microsoft.AspNetCore.Components.WebView;
using Microsoft.AspNetCore.Components.WebView.Maui;

namespace BodyMap.Maui;

/// <summary>Holds the web view, and explains in the window when it cannot start or stops.</summary>
public partial class MainPage : ContentPage
{
    private static readonly TimeSpan SlowStart = TimeSpan.FromSeconds(30);
    private static readonly TimeSpan CrashWindow = TimeSpan.FromMinutes(10);

    private BlazorWebView? web;
    private Problem? shown;
    private DateTime lastCrash;

    public MainPage()
    {
        InitializeComponent();
        Prepare();
        _ = StartAsync();
    }

    private async Task StartAsync()
    {
        try
        {
            Drop();
            Hide();
            if (await FindProblemAsync() is { } problem)
            {
                Show(problem);
                return;
            }

            Drop();    // a second click on Try again may have been faster
            var view = web = new BlazorWebView { HostPage = "wwwroot/index.html", BackgroundColor = BackgroundColor };
            var started = false;
            view.RootComponents.Add(new RootComponent
            {
                Selector = "#app",
                ComponentType = typeof(Atlas),
                Parameters = new Dictionary<string, object?>
                {
                    [nameof(Atlas.Started)] = (Action<Exception?>)(error =>
                    {
                        if (view != web) return;
                        started = true;
                        OnStarted(error);
                    }),
                },
            });
            view.UrlLoading += OnUrlLoading;
            Watch(view);
            stage.Content = view;

            // Some failures inside the web view are never reported, so silence is a problem too.
            await Task.Delay(SlowStart);
            if (view == web && !started && shown is null) Show(Problem.Slow);
        }
        catch (Exception e)
        {
            Log.Write("The start failed", e);
            Drop();
            Show(Problem.PageFailed(e));
        }
    }

    private void OnStarted(Exception? error)
    {
        if (error is null)
        {
            Log.Write("The page runs");
            Hide(Problem.Slow);
            OnPageRuns();
        }
        else
        {
            Log.Write("The page script failed", error);
            Drop();
            Show(Problem.PageFailed(error));
        }
    }

    /// <summary>Starts the page again after a crash, but only once: a crash loop would keep the graphics card busy.</summary>
    private void Recover()
    {
        var again = DateTime.UtcNow - lastCrash < CrashWindow;
        lastCrash = DateTime.UtcNow;
        Drop();
        if (again) Show(Problem.Crashed);
        else _ = StartAsync();
    }

    private void Drop()
    {
        if (web is not { } view) return;
        web = null;
        stage.Content = null;
        Close(view);
    }

    internal void Show(Problem problem)
    {
        Log.Write($"Shown: {problem.Title}. {problem.Text}");
        shown = problem;
        panelTitle.Text = problem.Title;
        panelText.Text = problem.Text;
        linkButton.Text = problem.LinkText;
        linkButton.IsVisible = problem.Link is not null;
        continueButton.IsVisible = problem.CanContinue;
        logButton.IsVisible = CanShowLog;
        panel.IsVisible = true;
        Log.Guard("The message was not announced", () => SemanticScreenReader.Announce($"{problem.Title}. {problem.Text}"));
    }

    /// <summary>Closes the message, or only the given one.</summary>
    private void Hide(Problem? only = null)
    {
        if (only is not null && shown != only) return;
        shown = null;
        panel.IsVisible = false;
    }

    private void OnRetry(object? sender, EventArgs e) => _ = StartAsync();

    private void OnContinue(object? sender, EventArgs e) => Hide();

    private async void OnLink(object? sender, EventArgs e)
    {
        try { await Launcher.OpenAsync(shown?.Link ?? ""); }
        catch (Exception error) { Log.Write("The link did not open", error); }
    }

    private void OnShowLog(object? sender, EventArgs e) => Log.Guard("The log folder did not open", ShowLog);

    // Everything the app needs is local: web links go to the default browser, any other scheme is ignored.
    // Links with target="_blank" do not come through here; BlazorWebView always opens those in the default browser.
    private static void OnUrlLoading(object? sender, UrlLoadingEventArgs e)
    {
        if (e.UrlLoadingStrategy == UrlLoadingStrategy.OpenInWebView) return;
        e.UrlLoadingStrategy = e.Url is { IsAbsoluteUri: true, Scheme: "http" or "https" }
            ? UrlLoadingStrategy.OpenExternally
            : UrlLoadingStrategy.CancelLoad;
    }

    // Per platform: Platforms/*/MainPage.cs.
    private static partial bool CanShowLog { get; }
    private static partial void ShowLog();
    private static partial Task<Problem?> FindProblemAsync();
    private static partial void Close(BlazorWebView view);
    partial void Prepare();
    partial void Watch(BlazorWebView view);
    partial void OnPageRuns();
}
