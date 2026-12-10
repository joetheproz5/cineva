using System.Diagnostics;
using System.IO;
using System.Runtime.InteropServices;
using System.Text.Json;
using System.Windows;
using System.Windows.Controls;
using System.Windows.Input;
using System.Windows.Interop;
using System.Windows.Media;
using System.Windows.Shell;
using System.Windows.Threading;
using Microsoft.Web.WebView2.Core;

namespace Seven.Desktop;

public partial class MainWindow : Window
{
    private const string AppUrl = "https://seven-9fm.pages.dev/";
    private const string AppHost = "seven-9fm.pages.dev";
    private const string WebViewRuntimeUrl = "https://developer.microsoft.com/microsoft-edge/webview2/";
    private const uint MonitorDefaultToNearest = 2;
    private const uint SetWindowPosNoSize = 0x0001;
    private const uint SetWindowPosNoZOrder = 0x0004;
    private const uint SetWindowPosNoActivate = 0x0010;
    private const uint SetWindowPosFrameChanged = 0x0020;
    private const uint SetWindowPosShowWindow = 0x0040;
    private static readonly IntPtr HwndTopmost = new(-1);
    private static readonly string WindowPlacementPath = System.IO.Path.Combine(
        Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData),
        "SEVEN",
        "window-placement.json");
    private static readonly string ContentBlockerExtensionIdPath = System.IO.Path.Combine(
        Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData),
        "SEVEN",
        "ubol-extension-id.txt");
    private static readonly string ContentBlockerLogPath = System.IO.Path.Combine(
        Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData),
        "SEVEN",
        "adblock-setup.log");
    private CoreWebView2BrowserExtension? _contentBlockerExtension;
    private CoreWebView2? _webViewCore;
    private WebViewAudioShareBridge? _webViewAudioShareBridge;
    private readonly DispatcherTimer _webViewAudioBridgeMonitor = new() { Interval = TimeSpan.FromMilliseconds(750) };
    private bool _webViewAudioBridgeStarting;
    private bool _webViewAudioBridgeAttemptedForPlayback;
    private int _webViewAudioBridgeRetryCount;
    private DateTime _webViewAudioBridgeRetryAfterUtc = DateTime.MinValue;
    private bool _isClosing;
    private MediaPlayer? _splashPlayer;
    private string? _startupOAuthCallback;
    private string? _pendingOAuthCallback;
    private bool _webPageReady;
    private string? _contentBlockerVersion;
    private string? _contentBlockerError;
    private bool _browserExtensionsAvailable;
    private readonly MenuItem _adBlockingMenuItem = new()
    {
        Header = "uBlock Origin Lite",
        IsCheckable = true,
        IsEnabled = false,
    };
    private readonly MenuItem _adBlockingStatusMenuItem = new()
    {
        Header = "uBlock Origin Lite: waiting for browser",
        IsEnabled = false,
    };
    private readonly MenuItem _adBlockingRetryMenuItem = new()
    {
        Header = "Retry uBlock installation",
        IsEnabled = false,
    };
    private readonly DispatcherTimer _placementSaveTimer;
    private bool _restoringPlacement = true;
    private bool _isPlayerFullscreen;
    private Rect? _fullscreenRestoreBounds;
    private WindowState _fullscreenRestoreState;
    private bool _fullscreenRestoreTopmost;

    public MainWindow(string? startupOAuthCallback = null)
    {
        _startupOAuthCallback = startupOAuthCallback;
        InitializeComponent();
        _adBlockingMenuItem.Click += AdBlockingMenuItem_Click;
        _adBlockingRetryMenuItem.Click += AdBlockingRetryMenuItem_Click;
        var captionMenu = new ContextMenu();
        captionMenu.Items.Add(_adBlockingMenuItem);
        captionMenu.Items.Add(_adBlockingRetryMenuItem);
        captionMenu.Items.Add(new Separator());
        captionMenu.Items.Add(_adBlockingStatusMenuItem);
        CaptionBar.ContextMenu = captionMenu;
        _placementSaveTimer = new DispatcherTimer { Interval = TimeSpan.FromMilliseconds(500) };
        _placementSaveTimer.Tick += PlacementSaveTimer_Tick;
        _webViewAudioBridgeMonitor.Tick += WebViewAudioBridgeMonitor_Tick;
        RestoreWindowPlacement();
        _restoringPlacement = false;
        LocationChanged += (_, _) => ScheduleWindowPlacementSave();
        SizeChanged += (_, _) => ScheduleWindowPlacementSave();
    }

    internal static bool IsNativeOAuthCallback(string? raw)
    {
        if (!Uri.TryCreate(raw, UriKind.Absolute, out var uri)
            || !uri.Scheme.Equals("tv.seven.app", StringComparison.OrdinalIgnoreCase)
            || !uri.IdnHost.Equals("oauth", StringComparison.OrdinalIgnoreCase)
            || !uri.AbsolutePath.Equals("/callback", StringComparison.Ordinal)) return false;
        return uri.Query.Contains("code=", StringComparison.OrdinalIgnoreCase)
            || uri.Query.Contains("error=", StringComparison.OrdinalIgnoreCase)
            || uri.Query.Contains("error_code=", StringComparison.OrdinalIgnoreCase);
    }

    internal async void ReceiveNativeOAuthCallback(string callback)
    {
        if (!IsNativeOAuthCallback(callback)) return;
        var core = _webViewCore;
        if (core is null || !_webPageReady)
        {
            _pendingOAuthCallback = callback;
            return;
        }
        var serialized = JsonSerializer.Serialize(callback);
        try { await core.ExecuteScriptAsync($"window.SEVENNativeAuthCallback?.({serialized});"); }
        catch { _pendingOAuthCallback = callback; return; }
        WindowState = WindowState == WindowState.Minimized ? WindowState.Normal : WindowState;
        Activate();
    }

    private void RestoreWindowPlacement()
    {
        var workArea = SystemParameters.WorkArea;
        if (workArea.IsEmpty || workArea.Width <= 0 || workArea.Height <= 0)
        {
            return;
        }

        MinWidth = Math.Min(820, workArea.Width);
        MinHeight = Math.Min(580, workArea.Height);
        Width = Math.Min(1440, Math.Max(MinWidth, workArea.Width - 48));
        Height = Math.Min(920, Math.Max(MinHeight, workArea.Height - 48));
        Left = workArea.Left + (workArea.Width - Width) / 2;
        Top = workArea.Top + (workArea.Height - Height) / 2;
        var virtualArea = new Rect(
            SystemParameters.VirtualScreenLeft,
            SystemParameters.VirtualScreenTop,
            SystemParameters.VirtualScreenWidth,
            SystemParameters.VirtualScreenHeight);
        if (virtualArea.IsEmpty || virtualArea.Width <= 0 || virtualArea.Height <= 0)
        {
            virtualArea = workArea;
        }

        try
        {
            var placement = JsonSerializer.Deserialize<WindowPlacement>(File.ReadAllText(WindowPlacementPath));
            if (placement is null
                || !double.IsFinite(placement.Left)
                || !double.IsFinite(placement.Top)
                || !double.IsFinite(placement.Width)
                || !double.IsFinite(placement.Height)
                || placement.Width <= 0
                || placement.Height <= 0)
            {
                return;
            }

            Width = Math.Clamp(placement.Width, MinWidth, Math.Max(MinWidth, virtualArea.Width));
            Height = Math.Clamp(placement.Height, MinHeight, Math.Max(MinHeight, virtualArea.Height));
            Left = Math.Clamp(placement.Left, virtualArea.Left, Math.Max(virtualArea.Left, virtualArea.Right - Width));
            Top = Math.Clamp(placement.Top, virtualArea.Top, Math.Max(virtualArea.Top, virtualArea.Bottom - Height));
            if (placement.WasMaximized)
            {
                WindowState = System.Windows.WindowState.Maximized;
            }
        }
        catch (Exception)
        {
            // Missing or malformed window preferences should never block startup.
        }
    }

    private async void Window_Loaded(object sender, RoutedEventArgs e)
    {
        Dispatcher.BeginInvoke(DispatcherPriority.Background, (Action)KeepRestoredWindowOnScreen);

        try
        {
            var dataFolder = System.IO.Path.Combine(
                Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData),
                "SEVEN",
                "WebView2");
            CoreWebView2Environment environment;
            try
            {
                var environmentOptions = new CoreWebView2EnvironmentOptions
                {
                    AreBrowserExtensionsEnabled = true,
                };
                environment = await CoreWebView2Environment.CreateAsync(null, dataFolder, environmentOptions);
                _browserExtensionsAvailable = true;
            }
            catch (Exception exception)
            {
                // Keep the app usable with older or already-running WebView2
                // environments, but make the unavailable blocker visible.
                _contentBlockerError = $"WebView2 extensions unavailable ({exception.GetType().Name})";
                Trace.TraceError("SEVEN could not enable WebView2 extensions: {0}", exception);
                LogContentBlockerFailure("Enable WebView2 extensions", exception);
                environment = await CoreWebView2Environment.CreateAsync(null, dataFolder);
            }

            await Browser.EnsureCoreWebView2Async(environment);

            var core = Browser.CoreWebView2;
            _webViewCore = core;
            core.IsDocumentPlayingAudioChanged += (_, _) => SyncWebViewAudioShareBridge();
            if (_browserExtensionsAvailable)
            {
                try
                {
                    await EnsureContentBlockerWithRetryAsync(core);
                }
                catch (Exception exception)
                {
                    _contentBlockerError = DescribeContentBlockerFailure(exception);
                }
            }
            UpdateAdBlockingMenu();
            core.Settings.AreDevToolsEnabled = false;
            core.Settings.IsZoomControlEnabled = false;
            core.Settings.IsStatusBarEnabled = false;
            var reduceMotion = (!SystemParameters.ClientAreaAnimation).ToString().ToLowerInvariant();
            await core.AddScriptToExecuteOnDocumentCreatedAsync($"window.SEVEN_REDUCED_MOTION = {reduceMotion};");
            core.NavigationStarting += Browser_NavigationStarting;
            core.NavigationCompleted += async (_, args) =>
            {
                if (!args.IsSuccess) return;
                _webPageReady = true;
                if (_pendingOAuthCallback is { } pending)
                {
                    _pendingOAuthCallback = null;
                    await core.ExecuteScriptAsync($"window.SEVENNativeAuthCallback?.({JsonSerializer.Serialize(pending)});");
                    WindowState = WindowState == WindowState.Minimized ? WindowState.Normal : WindowState;
                    Activate();
                }
            };
            core.WebMessageReceived += Browser_WebMessageReceived;
            core.NewWindowRequested += Browser_NewWindowRequested;
            if (_startupOAuthCallback is not null)
            {
                var callbackScript = $"window.addEventListener('DOMContentLoaded',()=>window.SEVENNativeAuthCallback?.({JsonSerializer.Serialize(_startupOAuthCallback)}),{{once:true}});";
                await core.AddScriptToExecuteOnDocumentCreatedAsync(callbackScript);
            }
            core.ContainsFullScreenElementChanged += (_, _) =>
            {
                var containsFullscreenElement = core.ContainsFullScreenElement;
                Dispatcher.BeginInvoke(DispatcherPriority.Send,
                    (Action)(() => SetPlayerFullscreen(containsFullscreenElement)));
            };
            Browser.Source = new Uri(AppUrl);
            _webViewAudioBridgeMonitor.Start();
        }
        catch (Exception)
        {
            Browser.Visibility = Visibility.Collapsed;
            RuntimeHelp.Visibility = Visibility.Visible;
        }
    }

    private void Window_ContentRendered(object? sender, EventArgs e)
    {
        Opacity = 1;
    }

    private void Browser_WebMessageReceived(object? sender, CoreWebView2WebMessageReceivedEventArgs e)
    {
        if (!Uri.TryCreate(e.Source, UriKind.Absolute, out var source)
            || !source.Scheme.Equals(Uri.UriSchemeHttps, StringComparison.OrdinalIgnoreCase)
            || !source.IdnHost.Equals(AppHost, StringComparison.OrdinalIgnoreCase)) return;
        try
        {
            using var message = JsonDocument.Parse(e.WebMessageAsJson);
            if (!message.RootElement.TryGetProperty("type", out var type)) return;
            switch (type.GetString())
            {
                case "playSplashSting":
                    PlaySplashStingIfAvailable();
                    break;
                case "startOAuth":
                {
                    var requestId = message.RootElement.TryGetProperty("requestId", out var id)
                        && id.ValueKind == JsonValueKind.String
                        ? id.GetString()
                        : null;
                    var authorizeUrl = message.RootElement.TryGetProperty("url", out var url)
                        && url.ValueKind == JsonValueKind.String
                        ? url.GetString()
                        : null;
                    var authorizeUrlIsAllowed = authorizeUrl is not null && IsNativeOAuthAuthorizeUrl(authorizeUrl);
                    var launchSucceeded = authorizeUrlIsAllowed && OpenExternal(new Uri(authorizeUrl!));
                    var launchError = launchSucceeded
                        ? null
                        : authorizeUrlIsAllowed
                            ? "Could not open the sign-in window. Check that a default browser is installed, then try again."
                            : "SEVEN rejected the sign-in return address. Update the app and try again.";
                    if (requestId is { Length: > 0 and <= 100 } && _webViewCore is { } webViewCore)
                    {
                        webViewCore.PostWebMessageAsJson(JsonSerializer.Serialize(new
                        {
                            type = "oauthLaunchResult",
                            requestId,
                            success = launchSucceeded,
                            error = launchError,
                        }));
                    }
                    else if (!launchSucceeded)
                    {
                        var callback = JsonSerializer.Serialize("tv.seven.app://oauth/callback?error=launch_failed");
                        _ = _webViewCore?.ExecuteScriptAsync($"window.SEVENNativeAuthCallback?.({callback});");
                    }
                    break;
                }
            }
        }
        catch (JsonException)
        {
            // Ignore messages from the page that do not use the splash bridge format.
        }
    }

    private static bool IsNativeOAuthAuthorizeUrl(string? raw)
    {
        if (!Uri.TryCreate(raw, UriKind.Absolute, out var uri)
            || !uri.Scheme.Equals(Uri.UriSchemeHttps, StringComparison.OrdinalIgnoreCase)
            || !uri.IdnHost.EndsWith(".supabase.co", StringComparison.OrdinalIgnoreCase)
            || !uri.AbsolutePath.Equals("/auth/v1/authorize", StringComparison.Ordinal)) return false;
        var values = ParseQuery(uri.Query);
        if (!values.TryGetValue("provider", out var provider)
            || provider is not ("google" or "discord")
            || !values.TryGetValue("redirect_to", out var redirectRaw)
            || !Uri.TryCreate(redirectRaw, UriKind.Absolute, out var redirect)) return false;
        var nativeCallback = redirect.Scheme.Equals("tv.seven.app", StringComparison.OrdinalIgnoreCase)
            && redirect.IdnHost.Equals("oauth", StringComparison.OrdinalIgnoreCase)
            && redirect.AbsolutePath.Equals("/callback", StringComparison.Ordinal);
        var hostedCallback = redirect.Scheme.Equals(Uri.UriSchemeHttps, StringComparison.OrdinalIgnoreCase)
            && redirect.IdnHost.Equals("seven-9fm.pages.dev", StringComparison.OrdinalIgnoreCase)
            && redirect.IsDefaultPort
            && redirect.UserInfo.Length == 0
            && redirect.AbsolutePath.Equals("/oauth-callback.html", StringComparison.Ordinal)
            && redirect.Query.Length == 0
            && redirect.Fragment.Length == 0;
        return nativeCallback || hostedCallback;
    }

    private static Dictionary<string, string> ParseQuery(string query)
    {
        var result = new Dictionary<string, string>(StringComparer.OrdinalIgnoreCase);
        foreach (var pair in query.TrimStart('?').Split('&', StringSplitOptions.RemoveEmptyEntries))
        {
            var parts = pair.Split('=', 2);
            var key = Uri.UnescapeDataString(parts[0].Replace('+', ' '));
            var value = parts.Length == 2 ? Uri.UnescapeDataString(parts[1].Replace('+', ' ')) : string.Empty;
            result.TryAdd(key, value);
        }
        return result;
    }

    private void PlaySplashStingIfAvailable()
    {
        var file = System.IO.Path.Combine(AppContext.BaseDirectory, "Assets", "audio", "splash_sting.wav");
        if (!File.Exists(file)) return;
        try
        {
            var player = new MediaPlayer { Volume = 0.251 };
            player.MediaOpened += (_, _) => player.Play();
            player.Open(new Uri(file, UriKind.Absolute));
            _splashPlayer = player;
        }
        catch (Exception exception)
        {
            Trace.TraceWarning("SEVEN could not play its optional splash sting: {0}", exception.GetType().Name);
        }
    }

    private void Browser_NavigationStarting(object? sender, CoreWebView2NavigationStartingEventArgs e)
    {
        if (!Uri.TryCreate(e.Uri, UriKind.Absolute, out var target))
        {
            e.Cancel = true;
            return;
        }

        if (target.Scheme.Equals(Uri.UriSchemeHttps, StringComparison.OrdinalIgnoreCase)
            && target.IdnHost.Equals(AppHost, StringComparison.OrdinalIgnoreCase))
        {
            return;
        }

        e.Cancel = true;
        OpenExternal(target);
    }

    private void Browser_NewWindowRequested(object? sender, CoreWebView2NewWindowRequestedEventArgs e)
    {
        e.Handled = true;
        if (!e.IsUserInitiated
            || !Uri.TryCreate(e.OriginalSourceFrameInfo.Source, UriKind.Absolute, out var source)
            || !source.IdnHost.Equals(AppHost, StringComparison.OrdinalIgnoreCase)
            || !Uri.TryCreate(e.Uri, UriKind.Absolute, out var target))
        {
            return;
        }

        OpenExternal(target);
    }

    private static bool OpenExternal(Uri target)
    {
        if (target.Scheme is not ("http" or "https"))
        {
            return false;
        }

        try
        {
            Process.Start(new ProcessStartInfo(target.AbsoluteUri) { UseShellExecute = true });
            return true;
        }
        catch
        {
            // A missing browser association should not bring down the desktop shell.
            return false;
        }
    }

    private async void AdBlockingMenuItem_Click(object sender, RoutedEventArgs e)
    {
        if (_contentBlockerExtension is not { } extension)
        {
            return;
        }

        _adBlockingMenuItem.IsEnabled = false;
        try
        {
            await extension.EnableAsync(_adBlockingMenuItem.IsChecked);
            _contentBlockerError = null;
        }
        catch (Exception exception)
        {
            _contentBlockerError = $"Could not update state ({exception.GetType().Name})";
            Trace.TraceError("SEVEN could not change uBlock Origin Lite state: {0}", exception);
        }

        UpdateAdBlockingMenu();
    }

    private async void AdBlockingRetryMenuItem_Click(object sender, RoutedEventArgs e)
    {
        if (!_browserExtensionsAvailable || _webViewCore is not { } core)
        {
            return;
        }

        _adBlockingRetryMenuItem.IsEnabled = false;
        _contentBlockerError = null;
        try
        {
            await EnsureContentBlockerWithRetryAsync(core);
        }
        catch (Exception exception)
        {
            _contentBlockerError = DescribeContentBlockerFailure(exception);
        }

        UpdateAdBlockingMenu();
    }

    private void UpdateAdBlockingMenu()
    {
        var extension = _contentBlockerExtension;
        _adBlockingMenuItem.IsEnabled = extension is not null;
        _adBlockingMenuItem.IsChecked = extension?.IsEnabled ?? false;
        _adBlockingRetryMenuItem.IsEnabled = _browserExtensionsAvailable && extension is null;
        _adBlockingStatusMenuItem.Header = _contentBlockerError is not null
            ? $"Unavailable · {_contentBlockerError}"
            : extension is null
                ? "Unavailable · extension not installed"
                : extension.IsEnabled
                ? $"Enabled · version {_contentBlockerVersion} · uBlock + EasyList + EasyPrivacy"
                    : $"Disabled · version {_contentBlockerVersion}";
    }

    private async Task EnsureContentBlockerWithRetryAsync(CoreWebView2 core)
    {
        const int maxAttempts = 3;
        for (var attempt = 1; ; attempt++)
        {
            try
            {
                await EnsureContentBlockerAsync(core);
                return;
            }
            catch (Exception exception)
            {
                Trace.TraceError("SEVEN could not install uBlock Origin Lite (attempt {0}/{1}): {2}", attempt, maxAttempts, exception);
                LogContentBlockerFailure($"Install uBlock Origin Lite, attempt {attempt}/{maxAttempts}", exception);
                if (attempt >= maxAttempts)
                {
                    throw;
                }

                await Task.Delay(TimeSpan.FromMilliseconds(500 * attempt));
            }
        }
    }

    private async Task EnsureContentBlockerAsync(CoreWebView2 core)
    {
        var processPath = Environment.ProcessPath;
        var applicationDirectory = string.IsNullOrWhiteSpace(processPath)
            ? AppContext.BaseDirectory
            : System.IO.Path.GetDirectoryName(processPath) ?? AppContext.BaseDirectory;
        var extensionPath = System.IO.Path.Combine(applicationDirectory, "Extensions", "uBOLite");
        var manifestPath = System.IO.Path.Combine(extensionPath, "manifest.json");
        if (!File.Exists(manifestPath))
        {
            throw new FileNotFoundException("The bundled uBlock Origin Lite files are missing.", manifestPath);
        }

        using var manifest = JsonDocument.Parse(File.ReadAllText(manifestPath));
        _contentBlockerVersion = manifest.RootElement.GetProperty("version").GetString() ?? "unknown";

        var installedExtensions = await core.Profile.GetBrowserExtensionsAsync();
        var savedExtensionId = ReadContentBlockerExtensionId();
        _contentBlockerExtension = savedExtensionId is null
            ? null
            : installedExtensions.FirstOrDefault(extension =>
                extension.Id.Equals(savedExtensionId, StringComparison.OrdinalIgnoreCase));
        _contentBlockerExtension ??= installedExtensions.FirstOrDefault(extension =>
            extension.Name.Contains("uBlock Origin Lite", StringComparison.OrdinalIgnoreCase));
        if (_contentBlockerExtension is null)
        {
            _contentBlockerExtension = await core.Profile.AddBrowserExtensionAsync(extensionPath);
            if (!_contentBlockerExtension.IsEnabled)
            {
                await _contentBlockerExtension.EnableAsync(true);
            }
        }
        SaveContentBlockerExtensionId(_contentBlockerExtension.Id);
        _contentBlockerError = null;
    }

    private static string DescribeContentBlockerFailure(Exception exception)
    {
        var remedy = exception is FileNotFoundException
            ? "Blocker files missing; reinstall SEVEN"
            : "Setup failed";
        return $"{remedy} · {exception.GetType().Name} · 0x{exception.HResult:X8} · see adblock-setup.log";
    }

    private static void LogContentBlockerFailure(string action, Exception exception)
    {
        try
        {
            Directory.CreateDirectory(System.IO.Path.GetDirectoryName(ContentBlockerLogPath)!);
            File.AppendAllText(
                ContentBlockerLogPath,
                $"[{DateTimeOffset.Now:O}] {action}{Environment.NewLine}{exception}{Environment.NewLine}{Environment.NewLine}");
        }
        catch
        {
            // Diagnostic logging must never prevent the streaming app from opening.
        }
    }

    private static string? ReadContentBlockerExtensionId()
    {
        try
        {
            var extensionId = File.ReadAllText(ContentBlockerExtensionIdPath).Trim();
            return extensionId.Length == 0 ? null : extensionId;
        }
        catch (FileNotFoundException)
        {
            return null;
        }
        catch (DirectoryNotFoundException)
        {
            return null;
        }
        catch (Exception exception)
        {
            Trace.TraceError("SEVEN could not read the uBlock Origin Lite ID: {0}", exception);
            return null;
        }
    }

    private static void SaveContentBlockerExtensionId(string extensionId)
    {
        try
        {
            Directory.CreateDirectory(System.IO.Path.GetDirectoryName(ContentBlockerExtensionIdPath)!);
            File.WriteAllText(ContentBlockerExtensionIdPath, extensionId);
        }
        catch (Exception exception)
        {
            Trace.TraceError("SEVEN could not save the uBlock Origin Lite ID: {0}", exception);
        }
    }

    private void Minimize_Click(object sender, RoutedEventArgs e) => SystemCommands.MinimizeWindow(this);

    private void MaximizeRestore_Click(object sender, RoutedEventArgs e)
    {
        if (WindowState == System.Windows.WindowState.Maximized)
        {
            SystemCommands.RestoreWindow(this);
            return;
        }

        SystemCommands.MaximizeWindow(this);
    }

    private void Window_StateChanged(object? sender, EventArgs e)
    {
        if (_restoringPlacement || _isPlayerFullscreen)
        {
            return;
        }

        if (WindowState == System.Windows.WindowState.Normal)
        {
            Dispatcher.BeginInvoke(DispatcherPriority.Background, (Action)KeepRestoredWindowOnScreen);
        }

        ScheduleWindowPlacementSave();
    }

    private void KeepRestoredWindowOnScreen()
    {
        if (WindowState != System.Windows.WindowState.Normal)
        {
            return;
        }

        var windowHandle = new WindowInteropHelper(this).Handle;
        var monitorHandle = MonitorFromWindow(windowHandle, MonitorDefaultToNearest);
        var monitor = new NativeMonitorInfo { Size = Marshal.SizeOf<NativeMonitorInfo>() };
        if (monitorHandle == IntPtr.Zero || !GetMonitorInfo(monitorHandle, ref monitor) || !GetWindowRect(windowHandle, out var bounds))
        {
            return;
        }

        var width = bounds.Right - bounds.Left;
        var height = bounds.Bottom - bounds.Top;
        var maxLeft = Math.Max(monitor.Work.Right - width, monitor.Work.Left);
        var maxTop = Math.Max(monitor.Work.Bottom - height, monitor.Work.Top);
        var left = Math.Clamp(bounds.Left, monitor.Work.Left, maxLeft);
        var top = Math.Clamp(bounds.Top, monitor.Work.Top, maxTop);

        if (left != bounds.Left || top != bounds.Top)
        {
            SetWindowPos(windowHandle, IntPtr.Zero, left, top, 0, 0,
                SetWindowPosNoSize | SetWindowPosNoZOrder | SetWindowPosNoActivate);
        }
    }

    private void SetPlayerFullscreen(bool isFullscreen)
    {
        if (_isPlayerFullscreen == isFullscreen)
        {
            return;
        }

        if (isFullscreen)
        {
            EnterPlayerFullscreen();
        }
        else
        {
            ExitPlayerFullscreen();
        }
    }

    private void EnterPlayerFullscreen()
    {
        _fullscreenRestoreState = WindowState;
        _fullscreenRestoreBounds = WindowState == System.Windows.WindowState.Maximized
            ? RestoreBounds
            : new Rect(Left, Top, Width, Height);
        _fullscreenRestoreTopmost = Topmost;
        _isPlayerFullscreen = true;

        CaptionRow.Height = new GridLength(0);
        if (WindowState != System.Windows.WindowState.Normal)
        {
            WindowState = System.Windows.WindowState.Normal;
        }
        Topmost = true;
        Dispatcher.BeginInvoke(DispatcherPriority.Loaded, (Action)CoverCurrentMonitor);
    }

    private void CoverCurrentMonitor()
    {
        if (!_isPlayerFullscreen)
        {
            return;
        }

        var windowHandle = new WindowInteropHelper(this).Handle;
        var monitorHandle = MonitorFromWindow(windowHandle, MonitorDefaultToNearest);
        var monitor = new NativeMonitorInfo { Size = Marshal.SizeOf<NativeMonitorInfo>() };
        if (monitorHandle == IntPtr.Zero || !GetMonitorInfo(monitorHandle, ref monitor))
        {
            return;
        }

        var bounds = monitor.Monitor;
        SetWindowPos(windowHandle, HwndTopmost,
            bounds.Left, bounds.Top,
            bounds.Right - bounds.Left, bounds.Bottom - bounds.Top,
            SetWindowPosNoActivate | SetWindowPosFrameChanged | SetWindowPosShowWindow);
    }

    private void ExitPlayerFullscreen()
    {
        var restoreBounds = _fullscreenRestoreBounds;
        var restoreState = _fullscreenRestoreState;
        var restoreTopmost = _fullscreenRestoreTopmost;

        CaptionRow.Height = new GridLength(42);
        WindowState = System.Windows.WindowState.Normal;
        if (restoreBounds is { } bounds && !bounds.IsEmpty)
        {
            Left = bounds.Left;
            Top = bounds.Top;
            Width = bounds.Width;
            Height = bounds.Height;
        }
        Topmost = restoreTopmost;
        if (restoreState == System.Windows.WindowState.Maximized)
        {
            WindowState = System.Windows.WindowState.Maximized;
        }

        _isPlayerFullscreen = false;
        _fullscreenRestoreBounds = null;
        Dispatcher.BeginInvoke(DispatcherPriority.Background, (Action)KeepRestoredWindowOnScreen);
        ScheduleWindowPlacementSave();
    }

    [StructLayout(LayoutKind.Sequential)]
    private struct NativeRect
    {
        public int Left;
        public int Top;
        public int Right;
        public int Bottom;
    }

    [StructLayout(LayoutKind.Sequential)]
    private struct NativeMonitorInfo
    {
        public int Size;
        public NativeRect Monitor;
        public NativeRect Work;
        public uint Flags;
    }

    [DllImport("user32.dll")]
    private static extern IntPtr MonitorFromWindow(IntPtr windowHandle, uint flags);

    [DllImport("user32.dll", EntryPoint = "GetMonitorInfoW", SetLastError = true, CharSet = CharSet.Unicode)]
    [return: MarshalAs(UnmanagedType.Bool)]
    private static extern bool GetMonitorInfo(IntPtr monitorHandle, ref NativeMonitorInfo monitorInfo);

    [DllImport("user32.dll", SetLastError = true)]
    [return: MarshalAs(UnmanagedType.Bool)]
    private static extern bool GetWindowRect(IntPtr windowHandle, out NativeRect bounds);

    [DllImport("user32.dll", SetLastError = true)]
    [return: MarshalAs(UnmanagedType.Bool)]
    private static extern bool SetWindowPos(IntPtr windowHandle, IntPtr insertAfter, int x, int y, int width, int height, uint flags);

    private void Close_Click(object sender, RoutedEventArgs e) => Close();

    private void Window_Closing(object? sender, System.ComponentModel.CancelEventArgs e)
    {
        _isClosing = true;
        _placementSaveTimer.Stop();
        _webViewAudioBridgeMonitor.Stop();
        StopWebViewAudioShareBridge();
        SaveWindowPlacement();
    }

    private void WebViewAudioBridgeMonitor_Tick(object? sender, EventArgs e) => SyncWebViewAudioShareBridge();

    private void SyncWebViewAudioShareBridge()
    {
        if (_isClosing) return;
        var core = _webViewCore;
        if (core is null) return;

        if (!core.IsDocumentPlayingAudio)
        {
            _webViewAudioBridgeAttemptedForPlayback = false;
            _webViewAudioBridgeRetryCount = 0;
            _webViewAudioBridgeRetryAfterUtc = DateTime.MinValue;
            StopWebViewAudioShareBridge();
            return;
        }

        if (DateTime.UtcNow < _webViewAudioBridgeRetryAfterUtc) return;
        if (_webViewAudioShareBridge is not null || _webViewAudioBridgeStarting || _webViewAudioBridgeAttemptedForPlayback)
            return;

        _webViewAudioBridgeAttemptedForPlayback = true;
        _ = StartWebViewAudioShareBridgeAsync(core);
    }

    private async Task StartWebViewAudioShareBridgeAsync(CoreWebView2 core)
    {
        _webViewAudioBridgeStarting = true;
        try
        {
            var (bridge, retry) = await WebViewAudioShareBridge.TryStartAsync(core);
            if (_isClosing || !ReferenceEquals(_webViewCore, core) || !core.IsDocumentPlayingAudio)
            {
                bridge?.Dispose();
                return;
            }

            _webViewAudioShareBridge = bridge;
            if (bridge is not null)
            {
                _webViewAudioBridgeRetryCount = 0;
                _webViewAudioBridgeRetryAfterUtc = DateTime.MinValue;
            }
            else if (retry)
            {
                ScheduleWebViewAudioBridgeRetry();
                _webViewAudioBridgeAttemptedForPlayback = false;
            }
        }
        catch (Exception exception)
        {
            Trace.TraceWarning("SEVEN could not route WebView audio through the app audio session: {0}", exception.Message);
            ScheduleWebViewAudioBridgeRetry();
            _webViewAudioBridgeAttemptedForPlayback = false;
        }
        finally
        {
            _webViewAudioBridgeStarting = false;
        }
    }

    private void ScheduleWebViewAudioBridgeRetry()
    {
        _webViewAudioBridgeRetryCount = Math.Min(_webViewAudioBridgeRetryCount + 1, 5);
        var delaySeconds = Math.Min(15, 1 << (_webViewAudioBridgeRetryCount - 1));
        _webViewAudioBridgeRetryAfterUtc = DateTime.UtcNow.AddSeconds(delaySeconds);
    }

    private void StopWebViewAudioShareBridge()
    {
        _webViewAudioShareBridge?.Dispose();
        _webViewAudioShareBridge = null;
    }

    private void PlacementSaveTimer_Tick(object? sender, EventArgs e)
    {
        _placementSaveTimer.Stop();
        SaveWindowPlacement();
    }

    private void ScheduleWindowPlacementSave()
    {
        if (_restoringPlacement || _isPlayerFullscreen)
        {
            return;
        }

        _placementSaveTimer.Stop();
        _placementSaveTimer.Start();
    }

    private void SaveWindowPlacement()
    {
        try
        {
            var bounds = _isPlayerFullscreen && _fullscreenRestoreBounds is { } fullscreenBounds
                ? fullscreenBounds
                : WindowState == System.Windows.WindowState.Normal
                    ? new Rect(Left, Top, Width, Height)
                    : RestoreBounds;
            if (bounds.IsEmpty || !double.IsFinite(bounds.Left) || !double.IsFinite(bounds.Top)
                || !double.IsFinite(bounds.Width) || !double.IsFinite(bounds.Height)
                || bounds.Width <= 0 || bounds.Height <= 0)
            {
                return;
            }

            Directory.CreateDirectory(System.IO.Path.GetDirectoryName(WindowPlacementPath)!);
            var wasMaximized = _isPlayerFullscreen
                ? _fullscreenRestoreState == System.Windows.WindowState.Maximized
                : WindowState == System.Windows.WindowState.Maximized;
            var placement = new WindowPlacement(bounds.Left, bounds.Top, bounds.Width, bounds.Height, wasMaximized);
            File.WriteAllText(WindowPlacementPath, JsonSerializer.Serialize(placement));
        }
        catch (Exception)
        {
            // Window geometry is a convenience; a read-only profile folder must not stop exit.
        }
    }

    private sealed record WindowPlacement(double Left, double Top, double Width, double Height, bool WasMaximized);

    private void InstallRuntime_Click(object sender, RoutedEventArgs e) => OpenExternal(new Uri(WebViewRuntimeUrl));

    private void Window_PreviewKeyDown(object sender, KeyEventArgs e)
    {
        if ((Keyboard.Modifiers & ModifierKeys.Alt) != 0 && e.Key == Key.Left && Browser.CoreWebView2?.CanGoBack == true)
        {
            Browser.CoreWebView2.GoBack();
            e.Handled = true;
        }
        else if ((Keyboard.Modifiers & ModifierKeys.Alt) != 0 && e.Key == Key.Right && Browser.CoreWebView2?.CanGoForward == true)
        {
            Browser.CoreWebView2.GoForward();
            e.Handled = true;
        }
    }
}
