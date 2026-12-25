namespace BodyMap.Maui;

public class App : Application
{
    public App() => UserAppTheme = AppTheme.Dark;

    protected override Window CreateWindow(IActivationState? activationState) => new(new MainPage())
    {
        Title = "Fascia body map",
        Width = 1440,
        Height = 900,
        // Below 900 CSS px the page drops to its one-column phone layout.
        MinimumWidth = 960,
        MinimumHeight = 560,
    };
}
