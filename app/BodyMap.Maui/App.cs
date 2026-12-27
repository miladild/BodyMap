namespace BodyMap.Maui;

public class App : Application
{
    public App() => UserAppTheme = AppTheme.Dark;

    protected override Window CreateWindow(IActivationState? activationState)
    {
        var page = new MainPage();
        var window = new Window(page) { Title = "Fascia body map" };
#if ANDROID || IOS
        window.Stopped += (_, _) => page.SetPaused(true);
        window.Resumed += (_, _) => page.SetPaused(false);
#else
        window.Width = 1440;
        window.Height = 900;
        // Below 900 CSS px the page drops to its one-column phone layout.
        window.MinimumWidth = 960;
        window.MinimumHeight = 560;
#endif
        return window;
    }
}
