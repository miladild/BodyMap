namespace BodyMap.Shared;

/// <summary>
/// Paths of the atlas files, relative to the app root. Pass them through <c>Assets[...]</c> in a Razor component to get the
/// fingerprinted URL where the host provides one.
/// </summary>
public static class AtlasAssets
{
    /// <summary>The folder that holds every generated atlas file.</summary>
    public const string Root = "_content/BodyMap.Shared/atlas/";

    /// <summary>The three.js app. It starts itself when loaded and needs the markup of <see cref="Atlas"/> to exist.</summary>
    public const string Script = Root + "app.js";

    /// <summary>The page styles.</summary>
    public const string Styles = Root + "app.css";

    /// <summary>The local font faces; load before <see cref="Styles"/>.</summary>
    public const string Fonts = Root + "fonts.css";
}
