using BodyMap.Web;
using BodyMap.Web.Components;

var builder = WebApplication.CreateBuilder(args);

builder.WebHost.ConfigureKestrel(kestrel => kestrel.AddServerHeader = false);

// Static server rendering only: no interactive render modes, so no circuit and no WebAssembly runtime.
builder.Services.AddRazorComponents();

// For the HTML document. Static assets are compressed at publish time. The page holds no secrets or
// user input, so compressing it over HTTPS does not expose anything (BREACH).
builder.Services.AddResponseCompression(options => options.EnableForHttps = true);

builder.Services.AddHealthChecks();

var behindProxy = builder.AddForwardedHeaders();

var app = builder.Build();

// First, so that everything after it sees the visitor's own address and scheme.
if (behindProxy) app.UseForwardedHeaders();

// Before the redirect to HTTPS: a load balancer asks over plain HTTP and expects 200.
app.UseHealthChecks("/health");

if (!app.Environment.IsDevelopment())
{
    app.UseExceptionHandler("/error", createScopeForErrors: true);
    app.UseHsts();
}

app.UseHttpsRedirection();
app.UseSecurityHeaders();
app.UseHtmlRevalidation();
app.UseResponseCompression();
app.UseStatusCodePagesWithReExecute("/not-found", createScopeForStatusCodePages: true);

// The site has no forms, but the endpoints from MapRazorComponents refuse to run without this middleware.
app.UseAntiforgery();

// fonts.css refers to the fonts by plain name, so they do not get the fingerprinted URL that MapStaticAssets caches for a year.
// They are cached the same way here: a changed font file needs a new name.
if (!app.Environment.IsDevelopment())
{
    app.Use((context, next) =>
    {
        if (context.Request.Path.Value?.EndsWith(".woff2", StringComparison.OrdinalIgnoreCase) == true)
        {
            context.Response.OnStarting(() =>
            {
                if (context.Response.StatusCode is StatusCodes.Status200OK or StatusCodes.Status304NotModified)
                    context.Response.Headers.CacheControl = "max-age=31536000, immutable";
                return Task.CompletedTask;
            });
        }
        return next(context);
    });
}

app.MapStaticAssets();
app.MapRazorComponents<App>();

app.Run();
