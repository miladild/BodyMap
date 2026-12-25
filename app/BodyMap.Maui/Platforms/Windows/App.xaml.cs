using Microsoft.UI.Xaml;

namespace BodyMap.Maui.WinUI;

public partial class App : MauiWinUIApplication
{
    public App()
    {
        InitializeComponent();
        UnhandledException += OnUnhandledException;
    }

    protected override MauiApp CreateMauiApp() => MauiProgram.CreateMauiApp();

    protected override void OnLaunched(LaunchActivatedEventArgs args)
    {
        try
        {
            base.OnLaunched(args);
        }
        catch (Exception e)
        {
            Program.Fail(e);
            Environment.Exit(1);
        }
    }

    private static void OnUnhandledException(object sender, Microsoft.UI.Xaml.UnhandledExceptionEventArgs e)
    {
        var error = e.Exception;
        Log.Write("Unhandled error", error);
        if (MainPage.Current is not { } page)
        {
            Program.Fail(error);
            Environment.Exit(1);
            return;
        }
        e.Handled = true;    // there is no user data to damage, so the window stays open and explains it
        Log.Guard("The error could not be shown", () => page.Show(Problem.Unexpected(error)));
    }
}
