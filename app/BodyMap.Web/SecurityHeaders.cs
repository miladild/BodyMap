namespace BodyMap.Web;

internal static class SecurityHeaders
{
    /// <summary>Adds the security headers, including the Content-Security-Policy, to every response.</summary>
    /// <remarks>Register it after the exception handler, which clears the headers before it runs the pipeline again.</remarks>
    public static IApplicationBuilder UseSecurityHeaders(this WebApplication app)
    {
        // Hot reload and Browser Link open a WebSocket on another local port.
        var connect = app.Environment.IsDevelopment() ? "'self' ws://localhost:* wss://localhost:* http://localhost:*" : "'self'";
        var policy = string.Join("; ",
            "default-src 'none'",
            "script-src 'self'",
            "worker-src blob:",                // the mesh worker is bundled into app.js and started from a Blob URL
            "style-src 'self'",
            "style-src-attr 'unsafe-inline'",  // the panel markup carries per-line colours in style attributes
            "img-src 'self' data:",
            "font-src 'self'",
            $"connect-src {connect}",
            "base-uri 'self'",
            "form-action 'none'",
            "frame-ancestors 'none'");

        return app.Use((context, next) =>
        {
            var headers = context.Response.Headers;
            headers.ContentSecurityPolicy = policy;
            headers.XContentTypeOptions = "nosniff";
            headers["Referrer-Policy"] = "strict-origin-when-cross-origin";
            headers["Cross-Origin-Opener-Policy"] = "same-origin";
            headers["Cross-Origin-Resource-Policy"] = "same-origin";
            headers["Permissions-Policy"] = "camera=(), geolocation=(), microphone=(), payment=(), usb=()";
            return next(context);
        });
    }
}
