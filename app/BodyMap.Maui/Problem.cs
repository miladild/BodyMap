namespace BodyMap.Maui;

/// <summary>Something that went wrong, as the window explains it.</summary>
/// <param name="CanContinue">The page behind the message still runs, so the message can be closed.</param>
internal sealed record Problem(string Title, string Text, string? LinkText = null, string? Link = null, bool CanContinue = false)
{
    public static Problem Slow { get; } = new("This is taking longer than usual",
        "The atlas has not opened yet. The first start can be slow, so you can keep waiting: this message goes away by itself. If nothing happens, choose Try again.",
        CanContinue: true);

    public static Problem NotResponding { get; } = new("The atlas is not responding",
        "The page has been busy for a while. This message goes away when it answers again. You can also start it again.", CanContinue: true);

    public static Problem Crashed { get; } = new("The atlas keeps stopping",
        "The part that draws the page stopped twice in a short time, so it was not started again. An outdated graphics driver is a common cause: update the driver or restart the PC, then choose Try again.");

    public static Problem PageFailed(Exception error) => new("The atlas could not start",
#if ANDROID || IOS
        "Choose Try again. If that does not help, install the app again."
#else
        "A program file may be missing or damaged. Copy the whole program folder again, not only the .exe file, then choose Try again."
#endif
        + Details(error));

    public static Problem Unexpected(Exception error) => new("Something went wrong",
        "The program hit an unexpected error. You can continue, or start the atlas again." + Details(error), CanContinue: true);

    public static string Details(Exception error) => $"\n\nDetails: {Log.Clean(error.Message)} (0x{error.HResult:X8})";
}
