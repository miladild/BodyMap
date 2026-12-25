using System.Net;
using Microsoft.AspNetCore.HttpOverrides;

namespace BodyMap.Web;

internal static class ForwardedHeaders
{
    /// <summary>Reads the ForwardedHeaders section of the configuration; appsettings.json explains it. Returns whether it is on.</summary>
    /// <remarks>An address that cannot be parsed stops the start, instead of leaving the proxy silently ignored.</remarks>
    public static bool AddForwardedHeaders(this WebApplicationBuilder builder)
    {
        var section = builder.Configuration.GetSection("ForwardedHeaders");
        if (!section.GetValue<bool>("Enabled")) return false;

        var proxies = section.GetSection("KnownProxies").Get<string[]>() ?? [];
        var networks = section.GetSection("KnownNetworks").Get<string[]>() ?? [];
        builder.Services.Configure<ForwardedHeadersOptions>(options =>
        {
            options.ForwardedHeaders = Microsoft.AspNetCore.HttpOverrides.ForwardedHeaders.XForwardedFor
                | Microsoft.AspNetCore.HttpOverrides.ForwardedHeaders.XForwardedProto;
            // The defaults already contain this machine.
            foreach (var proxy in proxies) options.KnownProxies.Add(IPAddress.Parse(proxy));
            foreach (var network in networks) options.KnownIPNetworks.Add(System.Net.IPNetwork.Parse(network));
        });
        return true;
    }
}
