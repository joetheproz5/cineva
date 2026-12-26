const assert = require("node:assert/strict");
const test = require("node:test");
const security = require("../player-security.js");

const validPayload = { type:"PLAYER_EVENT", data:{ event:"timeupdate", currentTime:42, duration:120 } };

test("prefers the source that identifies Godzilla Minus Zero and preserves other titles", () => {
  assert.equal(security.preferredTitleProvider({ type:"movie", id:1381071 }, "cinesrc"), "vidfast");
  assert.equal(security.preferredTitleProvider({ type:"movie", id:940721 }, "cinesrc"), "cinesrc");
  assert.equal(security.preferredTitleProvider({ type:"tv", id:1381071 }, "cinesrc"), "cinesrc");
  assert.equal(security.preferredTitleProvider(null, "vidfast"), "vidfast");
});

test("accepts a well-formed player progress event", () => {
  assert.equal(security.validPlayerEvent(validPayload), true);
});

test("rejects malformed or impossible player progress", () => {
  assert.equal(security.validPlayerEvent({ type:"PLAYER_EVENT", data:{ event:"timeupdate", currentTime:"42", duration:120 } }), false);
  assert.equal(security.validPlayerEvent({ type:"PLAYER_EVENT", data:{ event:"timeupdate", currentTime:126, duration:120 } }), false);
  assert.equal(security.validPlayerEvent({ type:"OTHER_EVENT", data:validPayload.data }), false);
});

test("rejects a message from the wrong provider origin or frame", () => {
  const activeWindow = {}, otherWindow = {}, iframe = { contentWindow:activeWindow };
  assert.equal(security.isTrustedPlayerMessage({ origin:"https://cinesrc.st", source:activeWindow, data:validPayload }, iframe, "cinesrc"), true);
  assert.equal(security.isTrustedPlayerMessage({ origin:"https://attacker.invalid", source:activeWindow, data:validPayload }, iframe, "cinesrc"), false);
  assert.equal(security.isTrustedPlayerMessage({ origin:"https://cinesrc.st", source:otherWindow, data:validPayload }, iframe, "cinesrc"), false);
});

test("only CineSrc and VidFast provider origins are registered", () => {
  assert.equal(security.originFor("cinesrc"), "https://cinesrc.st");
  assert.equal(security.originFor("vidfast"), "https://vidfast.vc");
  for (const provider of ["multiembed", "vidsrc", "2embed"]) assert.equal(security.originFor(provider), null);
});

test("CineSrc timeupdate events are normalized into PLAYER_EVENT progress", () => {
  const message = { type:"cinesrc:timeupdate", currentTime:42, duration:120 };
  const normalized = security.normalizePlayerEvent(message);
  assert.deepEqual(normalized, { type:"PLAYER_EVENT", data:{ event:"timeupdate", currentTime:42, duration:120 } });
  assert.equal(security.validPlayerEvent(normalized), true);
  const iframe = { contentWindow:{} };
  assert.equal(security.isTrustedPlayerMessage({ origin:"https://cinesrc.st", source:iframe.contentWindow, data:message }, iframe, "cinesrc"), true);
  assert.equal(security.isTrustedPlayerMessage({ origin:"https://cinesrc.st", source:iframe.contentWindow, data:{ type:"cinesrc:timeupdate", currentTime:"42", duration:120 } }, iframe, "cinesrc"), false);
  assert.equal(security.isTrustedPlayerMessage({ origin:"https://attacker.invalid", source:iframe.contentWindow, data:message }, iframe, "cinesrc"), false);
});

test("CineSrc lifecycle events normalize with safe placeholder times", () => {
  assert.deepEqual(security.normalizePlayerEvent({ type:"cinesrc:ended" }), { type:"PLAYER_EVENT", data:{ event:"ended", currentTime:0, duration:0 } });
  assert.equal(security.normalizePlayerEvent({ type:"cinesrc:volumechange", volume:0.5 }), null);
});

test("party playback controls accept only trusted CineSrc and VidFast play, pause, and seek events", () => {
  const iframe = { contentWindow:{} }, pause = { type:"cinesrc:pause" };
  assert.deepEqual(security.normalizePlayerControlEvent(pause, "cinesrc"), { action:"pause", time:null, event:"pause" });
  assert.equal(security.isTrustedPlayerControlMessage({ origin:"https://cinesrc.st", source:iframe.contentWindow, data:pause }, iframe, "cinesrc"), true);
  assert.equal(security.isTrustedPlayerControlMessage({ origin:"https://attacker.invalid", source:iframe.contentWindow, data:pause }, iframe, "cinesrc"), false);
  const seek = { type:"PLAYER_EVENT", data:{ event:"seeked", currentTime:84, duration:300 } };
  assert.deepEqual(security.normalizePlayerControlEvent(seek, "vidfast"), { action:"seek", time:84, event:"seeked" });
  assert.equal(security.isTrustedPlayerControlMessage({ origin:"https://vidfast.vc", source:iframe.contentWindow, data:seek }, iframe, "vidfast"), true);
  assert.equal(security.normalizePlayerControlEvent({ type:"PLAYER_EVENT", data:{ event:"pause", currentTime:400, duration:300 } }, "vidfast"), null);
  assert.equal(security.normalizePlayerControlEvent({ type:"cinesrc:volumechange" }, "cinesrc"), null);
});

test("CineSrc native next-episode messages expose validated episode coordinates", () => {
  const message = { type:"cinesrc:nextepisode", season:5, episode:1, internalNavigation:true, source:"button" };
  const iframe = { contentWindow:{} };
  assert.deepEqual(security.normalizePlayerEpisodeChange(message), { season:5, episode:1, internalNavigation:true, source:"cinesrc", explicit:true });
  assert.equal(security.isTrustedPlayerEpisodeChange({ origin:"https://cinesrc.st", source:iframe.contentWindow, data:message }, iframe, "cinesrc"), true);
  assert.equal(security.isTrustedPlayerEpisodeChange({ origin:"https://attacker.invalid", source:iframe.contentWindow, data:message }, iframe, "cinesrc"), false);
  assert.equal(security.normalizePlayerEpisodeChange({ ...message, episode:"next" }), null);
  assert.equal(security.normalizePlayerEpisodeChange({ type:"cinesrc:nextepisode", season:5, episode:2, internalNavigation:true }).explicit, false);
  for (const source of ["episode-selector", "up-next"]) {
    assert.equal(security.normalizePlayerEpisodeChange({ type:"cinesrc:nextepisode", season:5, episode:2, internalNavigation:true, source }).explicit, true);
  }
  assert.equal(security.normalizePlayerEpisodeChange({ type:"cinesrc:nextepisode", season:5, episode:2, internalNavigation:true, source:"auto" }).explicit, false);
});

test("provider episode changes are only adopted on an explicit control or a validated end", () => {
  const automatic = { season:5, episode:2, internalNavigation:true, source:"cinesrc", explicit:false };
  const explicit = { season:5, episode:2, internalNavigation:true, source:"cinesrc", explicit:true };
  assert.equal(security.shouldAdoptPlayerEpisodeChange(explicit, { autoplayNext:false }), true);
  assert.equal(security.shouldAdoptPlayerEpisodeChange(automatic, { autoplayNext:false }), false);
  assert.equal(security.shouldAdoptPlayerEpisodeChange(automatic, { autoplayNext:true }), false, "no progress means no validated end");
  const nearEnd = { currentTime:2396, duration:2400, event:"timeupdate", at:1000 };
  assert.equal(security.shouldAdoptPlayerEpisodeChange(automatic, { autoplayNext:true, lastProgress:nearEnd, now:5000 }), true);
  assert.equal(security.shouldAdoptPlayerEpisodeChange(automatic, { autoplayNext:true, lastProgress:{ ...nearEnd, currentTime:1200 }, now:5000 }), false);
  assert.equal(security.shouldAdoptPlayerEpisodeChange(automatic, { autoplayNext:true, lastProgress:nearEnd, now:20000 }), false);
  assert.equal(security.shouldAdoptPlayerEpisodeChange(automatic, { autoplayNext:false, lastProgress:nearEnd, now:5000 }), false);
});

test("VidFast episode metadata and explicit next events normalize without accepting unknown origins", () => {
  const iframe = { contentWindow:{} };
  const message = { type:"PLAYER_EVENT", data:{ event:"timeupdate", season:4, episode:20, tmdbId:71712, currentTime:45, duration:120 } };
  assert.deepEqual(security.normalizePlayerEpisodeChange(message), { season:4, episode:20, showId:71712, internalNavigation:true, source:"vidfast", explicit:true });
  assert.equal(security.isTrustedPlayerEpisodeChange({ origin:"https://vidfast.vc", source:iframe.contentWindow, data:message }, iframe, "vidfast"), true);
  assert.equal(security.isTrustedPlayerEpisodeChange({ origin:"https://attacker.invalid", source:iframe.contentWindow, data:message }, iframe, "vidfast"), false);
  assert.deepEqual(security.normalizePlayerEpisodeChange({ type:"PLAYER_EVENT", data:{ event:"next_episode" } }), { next:true, internalNavigation:true, source:"vidfast", explicit:true });
  assert.equal(security.normalizePlayerEpisodeChange({ type:"PLAYER_EVENT", data:{ event:"timeupdate", season:"4", episode:"20", tmdbId:"bad" } }), null);
});

test("VidFast PLAYER_EVENT and MEDIA_DATA payloads are accepted", () => {
  const vidfastEvent = { type:"PLAYER_EVENT", data:{ event:"timeupdate", currentTime:30, duration:100, tmdbId:550, mediaType:"movie" } };
  assert.equal(security.normalizePlayerEvent(vidfastEvent), vidfastEvent);
  const mediaData = { type:"MEDIA_DATA", data:{ currentTime:30, duration:100 } };
  assert.deepEqual(security.normalizePlayerEvent(mediaData), { type:"PLAYER_EVENT", data:{ event:"timeupdate", currentTime:30, duration:100 } });
  assert.equal(security.normalizePlayerEvent({ type:"MEDIA_DATA", data:{ currentTime:999, duration:100 } }), null);
});

test("CineSrc command responses are validated for the progress poller", () => {
  assert.equal(security.validPlayerResponse({ type:"cinesrc:response", command:"getCurrentTime", result:613.4 }), true);
  assert.equal(security.validPlayerResponse({ type:"cinesrc:response", command:"getDuration", result:5400 }), true);
  assert.equal(security.validPlayerResponse({ type:"cinesrc:response", command:"getCurrentTime", result:"613" }), false);
  assert.equal(security.validPlayerResponse({ type:"cinesrc:response", command:"getCurrentTime", result:-4 }), false);
  assert.equal(security.validPlayerResponse({ type:"cinesrc:response", command:"getCurrentTime" }), false);
  assert.equal(security.validPlayerResponse({ type:"PLAYER_EVENT", command:"getCurrentTime", result:5 }), false);
});

test("CineSrc and VidFast expose validated postMessage command targets", () => {
  assert.equal(security.playerCommandFrame("cinesrc"), "https://cinesrc.st");
  assert.equal(security.playerCommandFrame("vidfast"), "https://vidfast.vc");
  for (const provider of ["vidsrc", "2embed", "multiembed"]) assert.equal(security.playerCommandFrame(provider), null);
});
