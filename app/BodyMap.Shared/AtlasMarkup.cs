using System.Text.RegularExpressions;

namespace BodyMap.Shared;

/// <summary>The page markup generated from src/index.html, with <c>{{asset:NAME}}</c> where a mesh pack URL belongs.</summary>
internal static partial class AtlasMarkup
{
    private const string ResourceName = "BodyMap.Shared.atlas.html";

    // Literal text at even positions, asset names at odd ones.
    private static readonly Lazy<string[]> Segments = new(Load);

    /// <summary>Returns the markup with every asset token replaced by the URL that <paramref name="resolve"/> gives for its path.</summary>
    public static string Render(Func<string, string> resolve) =>
        string.Concat(Segments.Value.Select((text, i) => i % 2 == 0 ? text : resolve(AtlasAssets.Root + text)));

    private static string[] Load()
    {
        using var stream = typeof(AtlasMarkup).Assembly.GetManifestResourceStream(ResourceName)
            ?? throw new InvalidOperationException($"The embedded resource '{ResourceName}' is missing. Rebuild BodyMap.Shared.");
        using var reader = new StreamReader(stream);
        return AssetToken().Split(reader.ReadToEnd());
    }

    [GeneratedRegex(@"\{\{asset:([^{}]+)\}\}")]
    private static partial Regex AssetToken();
}
