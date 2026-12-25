using System.Text.RegularExpressions;

namespace BodyMap.Maui;

/// <summary>The folder for the log, the window position and the browser profile: local app data, or Temp where that cannot be written.</summary>
internal static class DataFolder
{
    private static readonly Lazy<string?> Found = new(() => new[]
    {
        Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData),
        System.IO.Path.GetTempPath(),
    }.Where(parent => parent.Length > 0).Select(parent => System.IO.Path.Combine(parent, "BodyMap")).FirstOrDefault(IsWritable));

    /// <summary>Null when no folder can be written.</summary>
    public static string? Path => Found.Value;

    public static string? File(string name) => Path is { } folder ? System.IO.Path.Combine(folder, name) : null;

    private static bool IsWritable(string folder)
    {
        try
        {
            Directory.CreateDirectory(folder);
            using var probe = new FileStream(System.IO.Path.Combine(folder, Guid.NewGuid().ToString("N") + ".tmp"), FileMode.CreateNew,
                FileAccess.Write, FileShare.None, 1, FileOptions.DeleteOnClose);
            return true;
        }
        catch (Exception e) when (e is IOException or UnauthorizedAccessException)
        {
            return false;
        }
    }
}

/// <summary>A small text log of start-up steps and errors. It stays on this PC, holds at most two files of 256 KB and no user names.</summary>
internal static partial class Log
{
    private const int MaxFileBytes = 256 * 1024, MaxEntryChars = 8 * 1024;
    private static readonly Lock Gate = new();

    public static void Write(string what, Exception? error = null)
    {
        if (DataFolder.File("bodymap.log") is not { } path) return;
        var entry = Clean(error is null ? what : $"{what}: {error}");
        try
        {
            lock (Gate)
            {
                var file = new FileInfo(path);
                if (file.Exists && file.Length > MaxFileBytes) file.MoveTo(System.IO.Path.ChangeExtension(path, ".old.log"), overwrite: true);
                File.AppendAllText(path, $"{DateTime.UtcNow:yyyy-MM-dd HH:mm:ss}Z {entry}{Environment.NewLine}");
            }
        }
        catch (Exception e) when (e is IOException or UnauthorizedAccessException)
        {
            // A log that cannot be written must not stop the app.
        }
    }

    /// <summary>Runs something the app can do without; a failure is only logged.</summary>
    public static void Guard(string what, Action action)
    {
        try { action(); }
        catch (Exception e) { Write(what, e); }
    }

    /// <summary>Takes out the names of user folders and cuts very long text.</summary>
    internal static string Clean(string text)
    {
        text = UserFolder().Replace(text, "${root}(user)");
        return text.Length <= MaxEntryChars ? text : text[..MaxEntryChars] + " (cut)";
    }

    [GeneratedRegex("""(?<root>[\\/](Users|Documents and Settings)[\\/])[^\\/:*?"'<>|\r\n]+""", RegexOptions.IgnoreCase)]
    private static partial Regex UserFolder();
}
