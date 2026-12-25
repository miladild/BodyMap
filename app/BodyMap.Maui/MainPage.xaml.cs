using Microsoft.AspNetCore.Components.WebView;

namespace BodyMap.Maui;

public partial class MainPage : ContentPage
{
    public MainPage()
    {
        InitializeComponent();
        blazorWebView.UrlLoading += OnUrlLoading;
    }

    // Everything the app needs is local: web links go to the default browser, any other scheme is ignored.
    // Links with target="_blank" do not come through here; BlazorWebView always opens those in the default browser.
    private static void OnUrlLoading(object? sender, UrlLoadingEventArgs e)
    {
        if (e.UrlLoadingStrategy == UrlLoadingStrategy.OpenInWebView) return;
        e.UrlLoadingStrategy = e.Url is { IsAbsoluteUri: true, Scheme: "http" or "https" }
            ? UrlLoadingStrategy.OpenExternally
            : UrlLoadingStrategy.CancelLoad;
    }
}
