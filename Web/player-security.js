/* Shared, dependency-free validation for messages received from embedded players. */
(function attachPlayerSecurity(root, factory) {
  const api = factory();
  if (typeof module === "object" && module.exports) module.exports = api;
  root.SEVENPlayerSecurity = api;
})(typeof window === "undefined" ? globalThis : window, function createPlayerSecurity() {
  const PROVIDER_ORIGINS = Object.freeze({
    cinesrc: "https://cinesrc.st",
    vidfast: "https://vidfast.vc"
  });
  const MAX_DURATION_SECONDS = 172800;
  // CineSrc does not identify this release reliably. VidFast resolves its
  // TMDB movie page to Godzilla Minus Zero (1381071).
  const TITLE_PROVIDER_PREFERENCES = Object.freeze({ "movie:1381071": "vidfast" });

  function preferredTitleProvider(item, fallback) {
    return TITLE_PROVIDER_PREFERENCES[`${item?.type}:${Number(item?.id)}`] || fallback;
  }

  function originFor(provider) { return PROVIDER_ORIGINS[provider] || null; }
  function isFiniteNumber(value) { return typeof value === "number" && Number.isFinite(value); }
  function validPlayerEvent(payload) {
    const data = payload?.data;
    return payload?.type === "PLAYER_EVENT"
      && data && typeof data === "object"
      && typeof data.event === "string" && data.event.length > 0 && data.event.length <= 64
      && isFiniteNumber(data.currentTime) && data.currentTime >= 0
      && isFiniteNumber(data.duration) && data.duration > 0 && data.duration <= MAX_DURATION_SECONDS
      && data.currentTime <= data.duration + 5;
  }
  // Providers differ in how they announce progress; normalize everything into the
  // PLAYER_EVENT shape the app already understands.
  function normalizePlayerEvent(data) {
    if (!data || typeof data !== "object") return null;
    const type = String(data.type || "");
    if (type === "PLAYER_EVENT" && data.data && typeof data.data === "object") return data;
    if (type === "MEDIA_DATA" && data.data && typeof data.data === "object") {
      const media = data.data;
      return validPlayerEvent({ type:"PLAYER_EVENT", data:{ event:"timeupdate", currentTime:media.currentTime, duration:media.duration } }) ? { type:"PLAYER_EVENT", data:{ event:"timeupdate", currentTime:media.currentTime, duration:media.duration } } : null;
    }
    if (type.startsWith("cinesrc:")) {
      const event = type.slice("cinesrc:".length);
      if (["play", "pause", "seeking", "seeked", "ended"].includes(event)) return { type:"PLAYER_EVENT", data:{ event, currentTime:0, duration:0 } };
      if (["timeupdate", "loadedmetadata"].includes(event)) return validPlayerEvent({ type:"PLAYER_EVENT", data:{ event, currentTime:data.currentTime, duration:data.duration } }) ? { type:"PLAYER_EVENT", data:{ event, currentTime:data.currentTime, duration:data.duration } } : null;
    }
    return null;
  }

  function episodeNumber(value, minimum, maximum) {
    const number = typeof value === "number" ? value : typeof value === "string" && /^\d{1,4}$/.test(value) ? Number(value) : NaN;
    return Number.isInteger(number) && number >= minimum && number <= maximum ? number : null;
  }
  function normalizePlayerEpisodeChange(payload) {
    if (!payload || typeof payload !== "object") return null;
    const type = String(payload.type || "");
    if (type === "cinesrc:nextepisode") {
      const season = episodeNumber(payload.season, 0, 100), episode = episodeNumber(payload.episode, 1, 1000);
      if (season == null || episode == null) return null;
      const explicit = ["button", "up-next", "episode-selector"].includes(payload.source) || payload.internalNavigation === false;
      return { season, episode, internalNavigation:payload.internalNavigation !== false, source:"cinesrc", explicit };
    }
    if (type !== "PLAYER_EVENT" && type !== "MEDIA_DATA") return null;
    const data = payload.data;
    if (!data || typeof data !== "object") return null;
    const info = data.player_info || data.playerInfo || data.media || data;
    const season = episodeNumber(info.season ?? info.seasonNumber ?? info.season_number, 0, 100);
    const episode = episodeNumber(info.episode ?? info.episodeNumber ?? info.episode_number, 1, 1000);
    const event = String(data.event || payload.event || "").toLowerCase().replace(/[\s_-]/g, "");
    if (season != null && episode != null) {
      const rawId = info.tmdbId ?? info.tmdb_id ?? info.tmdb ?? info.id;
      const showId = rawId == null ? null : typeof rawId === "number" ? rawId : typeof rawId === "string" && /^\d{1,9}$/.test(rawId) ? Number(rawId) : NaN;
      if (rawId != null && (!Number.isInteger(showId) || showId < 1 || showId > 100000000)) return null;
      // Episode metadata is only published after the provider itself has moved
      // to that episode; provider auto-next is disabled in the player URL.
      return { season, episode, showId, internalNavigation:true, source:type === "MEDIA_DATA" ? "vidfast-media" : "vidfast", explicit:true };
    }
    if (type === "PLAYER_EVENT" && ["nextepisode", "episodechange", "episodechanged"].includes(event)) return { next:true, internalNavigation:true, source:"vidfast", explicit:true };
    return null;
  }
  function normalizePlayerControlEvent(payload, provider) {
    let event, rawTime;
    if (provider === "cinesrc") {
      const type = String(payload?.type || "");
      if (!type.startsWith("cinesrc:")) return null;
      event = type.slice("cinesrc:".length);
      rawTime = payload.currentTime;
    } else if (provider === "vidfast" && payload?.type === "PLAYER_EVENT" && payload.data && typeof payload.data === "object") {
      event = String(payload.data.event || "");
      rawTime = payload.data.currentTime;
    } else return null;

    const action = event === "play" ? "play"
      : event === "pause" || event === "ended" ? "pause"
      : event === "seeked" ? "seek" : null;
    if (!action) return null;
    const time = typeof rawTime === "number" && Number.isFinite(rawTime) && rawTime >= 0 && rawTime <= MAX_DURATION_SECONDS ? rawTime : null;
    if (provider === "vidfast" && (time == null || !validPlayerEvent(payload))) return null;
    return { action, time, event };
  }
  function isTrustedPlayerEpisodeChange(event, iframe, provider) {
    return Boolean(normalizePlayerEpisodeChange(event?.data))
      && (provider === "cinesrc" || provider === "vidfast")
      && Boolean(iframe?.contentWindow)
      && event?.source === iframe.contentWindow
      && event?.origin === originFor(provider);
  }

  function isTrustedPlayerControlMessage(event, iframe, provider) {
    return Boolean(normalizePlayerControlEvent(event?.data, provider))
      && Boolean(iframe?.contentWindow)
      && event?.source === iframe.contentWindow
      && event?.origin === originFor(provider);
  }

  function isTrustedPlayerMessage(event, iframe, provider) {
    const normalized = normalizePlayerEvent(event?.data);
    return Boolean(normalized)
      && Boolean(iframe?.contentWindow)
      && event?.source === iframe.contentWindow
      && event?.origin === originFor(provider)
      && validPlayerEvent(normalized);
  }
  // Only follow an embedded player's episode change when it came from an
  // explicit control, or when auto-next is enabled and playback really ended.
  // A provider that announces a new episode mid-playback is ignored.
  function shouldAdoptPlayerEpisodeChange(change, options = {}) {
    if (!change) return false;
    if (change.explicit === true) return true;
    if (options.autoplayNext !== true) return false;
    const progress = options.lastProgress;
    if (!progress || !isFiniteNumber(progress.duration) || progress.duration <= 0) return false;
    const now = Number.isFinite(options.now) ? options.now : Date.now();
    if (now - Number(progress.at || 0) > 15000) return false;
    const currentTime = Number(progress.currentTime);
    if (!Number.isFinite(currentTime) || currentTime < 0) return false;
    if (progress.event === "ended") return true;
    return currentTime >= progress.duration - 5 && currentTime >= progress.duration * 0.98;
  }
  // CineSrc answers command getters (getCurrentTime, getDuration) with a
  // cinesrc:response postMessage. Validate those replies so the progress poller
  // only consumes numbers from the real player frame.
  function validPlayerResponse(data) {
    return data?.type === "cinesrc:response"
      && typeof data.command === "string" && data.command.length > 0 && data.command.length <= 64
      && isFiniteNumber(data.result) && data.result >= 0 && data.result <= MAX_DURATION_SECONDS;
  }
  function playerCommandFrame(provider) {
    return provider === "cinesrc" || provider === "vidfast" ? originFor(provider) : null;
  }

  return { PROVIDER_ORIGINS, preferredTitleProvider, originFor, validPlayerEvent, normalizePlayerEvent, normalizePlayerControlEvent, normalizePlayerEpisodeChange, shouldAdoptPlayerEpisodeChange, isTrustedPlayerMessage, isTrustedPlayerControlMessage, isTrustedPlayerEpisodeChange, validPlayerResponse, playerCommandFrame };
});
