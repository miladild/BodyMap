using System.Diagnostics;
using System.Runtime.CompilerServices;
using System.Runtime.InteropServices;
using Microsoft.UI.Dispatching;

namespace BodyMap.Maui.WinUI;

/// <summary>The entry point: one window per user, and a message box for errors that come before or after the window.</summary>
internal static class Program
{
    // A module initializer, so that it is in place before the Windows App SDK's own initializer, which fails when its files are missing.
    [ModuleInitializer]
    internal static void WatchErrors()
    {
        AppDomain.CurrentDomain.UnhandledException += (_, e) => Fail((Exception)e.ExceptionObject);
        TaskScheduler.UnobservedTaskException += (_, e) => Log.Write("Unobserved error", e.Exception);
    }

    [STAThread]
    private static int Main()
    {
        using var mutex = Announce(out var first);
        var shown = false;
        if (!first) Log.Guard("The running copy could not be shown", () => shown = ShowRunning());
        if (shown) return 0;
        try
        {
            Log.Write($"Start: version {typeof(Program).Assembly.GetName().Version}, {RuntimeInformation.OSDescription} {RuntimeInformation.OSArchitecture}, {RuntimeInformation.FrameworkDescription}");
            Run();
            Log.Write("End");
            return 0;
        }
        catch (Exception e)
        {
            Fail(e);
            return 1;
        }
    }

    // Kept out of Main, so that a missing WinUI file fails inside its try block. The same steps as in the Main that WinUI generates.
    [MethodImpl(MethodImplOptions.NoInlining)]
    private static void Run()
    {
        WinRT.ComWrappersSupport.InitializeComWrappers();
        Microsoft.UI.Xaml.Application.Start(parameters =>
        {
            SynchronizationContext.SetSynchronizationContext(new DispatcherQueueSynchronizationContext(DispatcherQueue.GetForCurrentThread()));
            new App();
        });
    }

    /// <summary>Logs the error and explains it without the app's own window.</summary>
    public static void Fail(Exception error)
    {
        Log.Write("Fatal error", error);
        Native.MessageBoxW(0, "Fascia body map cannot run.\n\nIf you moved the program, copy its whole folder, not only the .exe file."
            + Problem.Details(error) + (DataFolder.File("bodymap.log") is { } log ? $"\n\nLog file: {log}" : ""),
            "Fascia body map", Native.IconError | Native.SetForeground);
    }

    private static Mutex? Announce(out bool first)
    {
        try { return new Mutex(false, @"Local\io.github.miladild.bodymap", out first); }
        catch (UnauthorizedAccessException)    // the running copy was started as administrator
        {
            first = false;
            return null;
        }
    }

    /// <summary>Brings the running copy to the front. False when it is gone or shows no window in time; two copies can run side by side.</summary>
    private static bool ShowRunning()
    {
        using var self = Process.GetCurrentProcess();
        for (var wait = Stopwatch.StartNew(); wait.Elapsed < TimeSpan.FromSeconds(10); Thread.Sleep(250))
        {
            var others = Process.GetProcessesByName(self.ProcessName).Where(p => p.Id != self.Id && p.SessionId == self.SessionId).ToList();
            if (others.Count == 0) return false;
            if (others.Select(p => p.MainWindowHandle).FirstOrDefault(h => h != 0) is not (not 0 and var window)) continue;
            if (Native.IsIconic(window)) Native.ShowWindowAsync(window, Native.Restore);
            Native.SetForegroundWindow(window);
            return true;
        }
        return false;
    }
}
