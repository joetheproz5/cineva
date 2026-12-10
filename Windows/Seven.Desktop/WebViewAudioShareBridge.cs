using Microsoft.Web.WebView2.Core;
using NAudio.CoreAudioApi;
using NAudio.CoreAudioApi.Interfaces;
using NAudio.Wave;

namespace Seven.Desktop;

/// <summary>
/// Mirrors WebView2's child-process audio through the SEVEN process audio session so
/// Windows application-window capture can include it. The source is muted only after
/// process-loopback capture proves it has audible samples, so a failed probe leaves
/// normal playback untouched.
/// </summary>
internal sealed class WebViewAudioShareBridge : IDisposable
{
    private static readonly TimeSpan AudioProbeTimeout = TimeSpan.FromMilliseconds(450);

    private readonly WasapiRecorder _recorder;
    private readonly WasapiPlayer _player;
    private readonly BufferedWaveProvider _buffer;
    private readonly List<SourceAudioSession> _sourceSessions;
    private int _hasAudibleSamples;
    private bool _disposed;

    private WebViewAudioShareBridge(
        WasapiRecorder recorder,
        WasapiPlayer player,
        BufferedWaveProvider buffer,
        List<SourceAudioSession> sourceSessions)
    {
        _recorder = recorder;
        _player = player;
        _buffer = buffer;
        _sourceSessions = sourceSessions;
    }

    public static async Task<(WebViewAudioShareBridge? Bridge, bool Retry)> TryStartAsync(CoreWebView2 webView)
    {
        if (!OperatingSystem.IsWindowsVersionAtLeast(10, 0, 19041)
            || webView.BrowserProcessId <= 0)
        {
            return (null, false);
        }

        WasapiRecorder? recorder = null;
        WasapiPlayer? player = null;
        var sourceSessions = FindSourceAudioSessions(webView);
        if (sourceSessions is null) return (null, true);

        WebViewAudioShareBridge? bridge = null;

        try
        {
            recorder = await new WasapiRecorderBuilder()
                .WithProcessLoopback((uint)webView.BrowserProcessId, ProcessLoopbackMode.IncludeTargetProcessTree)
                .BuildAsync();

            var buffer = new BufferedWaveProvider(recorder.WaveFormat)
            {
                DiscardOnBufferOverflow = true,
            };

            player = new WasapiPlayerBuilder().Build();
            player.Init(buffer);
            bridge = new WebViewAudioShareBridge(recorder, player, buffer, sourceSessions);
            recorder.DataAvailable += bridge.Recorder_DataAvailable;

            player.Play();
            recorder.StartRecording();
            // Prove process-loopback capture is receiving the WebView's audio
            // before muting the source sessions. Muting first can mute the
            // loopback samples too, leaving Discord with silence.
            await Task.Delay(AudioProbeTimeout);
            if (Volatile.Read(ref bridge._hasAudibleSamples) == 0)
            {
                bridge.Dispose();
                return (null, true);
            }

            bridge.MuteSourceSessions();
            return (bridge, false);
        }
        catch
        {
            bridge?.Dispose();
            if (bridge is null)
            {
                try { recorder?.StopRecording(); } catch { }
                recorder?.Dispose();
                try { player?.Stop(); } catch { }
                player?.Dispose();
                DisposeSourceSessions(sourceSessions);
            }

            return (null, true);
        }
    }

    public void Dispose()
    {
        if (_disposed) return;
        _disposed = true;

        _recorder.DataAvailable -= Recorder_DataAvailable;
        try { _recorder.StopRecording(); } catch { }
        _recorder.Dispose();
        try { _player.Stop(); } catch { }
        _player.Dispose();

        RestoreSourceSessions(_sourceSessions);
    }

    private void MuteSourceSessions()
    {
        foreach (var sourceSession in _sourceSessions)
        {
            sourceSession.Session.SimpleAudioVolume.Mute = true;
            sourceSession.MutedByBridge = true;
        }
    }

    private static List<SourceAudioSession>? FindSourceAudioSessions(CoreWebView2 webView)
    {
        var processIds = webView.Environment.GetProcessInfos()
            .Select(process => (uint)process.ProcessId)
            .ToHashSet();
        processIds.Add(webView.BrowserProcessId);
        var matches = new List<SourceAudioSession>();

        try
        {
            using var enumerator = new MMDeviceEnumerator();
            using var devices = enumerator.EnumerateAudioEndPoints(DataFlow.Render, DeviceState.Active);
            for (var deviceIndex = 0; deviceIndex < devices.Count; deviceIndex++)
            {
                using var device = devices[deviceIndex];
                using var manager = device.AudioSessionManager;
                using var sessions = manager.Sessions;
                for (var sessionIndex = 0; sessionIndex < sessions.Count; sessionIndex++)
                {
                    var session = sessions[sessionIndex];
                    try
                    {
                        if (!processIds.Contains(session.GetProcessID)
                            || session.State != AudioSessionState.AudioSessionStateActive)
                        {
                            session.Dispose();
                            continue;
                        }

                        var volume = session.SimpleAudioVolume;
                        if (volume.Mute || volume.Volume <= 0)
                        {
                            session.Dispose();
                            continue;
                        }

                        matches.Add(new SourceAudioSession(session));
                    }
                    catch
                    {
                        session.Dispose();
                    }
                }
            }

            if (matches.Count == 0)
                return null;

            return matches;
        }
        catch
        {
            DisposeSourceSessions(matches);
            return null;
        }
    }

    private static void RestoreSourceSessions(IEnumerable<SourceAudioSession> sessions)
    {
        foreach (var sourceSession in sessions)
        {
            try
            {
                if (sourceSession.MutedByBridge && sourceSession.Session.SimpleAudioVolume.Mute)
                    sourceSession.Session.SimpleAudioVolume.Mute = false;
            }
            catch
            {
                // The WebView2 audio session may have already expired.
            }
            finally
            {
                sourceSession.Session.Dispose();
            }
        }
    }

    private static void DisposeSourceSessions(IEnumerable<SourceAudioSession> sessions)
    {
        foreach (var sourceSession in sessions)
            sourceSession.Session.Dispose();
    }

    private sealed class SourceAudioSession(AudioSessionControl session)
    {
        public AudioSessionControl Session { get; } = session;
        public bool MutedByBridge { get; set; }
    }

    private void Recorder_DataAvailable(
        ReadOnlySpan<byte> samples,
        AudioClientBufferFlags flags,
        long devicePosition,
        long qpcPosition)
    {
        if (_disposed || samples.IsEmpty) return;

        if ((flags & AudioClientBufferFlags.Silent) == 0)
        {
            _buffer.AddSamples(samples.ToArray(), 0, samples.Length);
            if (ContainsAudibleFloatSample(samples))
                Volatile.Write(ref _hasAudibleSamples, 1);
        }
    }

    private static bool ContainsAudibleFloatSample(ReadOnlySpan<byte> samples)
    {
        var floatBytes = samples.Length - samples.Length % sizeof(float);
        var values = System.Runtime.InteropServices.MemoryMarshal.Cast<byte, float>(samples[..floatBytes]);
        foreach (var value in values)
        {
            if (float.IsFinite(value) && Math.Abs(value) >= 0.00001f)
                return true;
        }

        return false;
    }
}
