const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");
const vm = require("node:vm");

const source = fs.readFileSync(path.resolve(__dirname, "..", "app.js"), "utf8");
const providerList = source.match(/const PLAYER_PROVIDERS[^\r\n]*/)?.[0];
const selectedProvider = source.match(/function selectedPlayerProvider[^\r\n]*/)?.[0];
const definitionsStart = source.indexOf("const PLAYER_PROVIDERS");
const definitionsEnd = source.indexOf("function playbackProgressPercent", definitionsStart);
const providerDefinitions = definitionsStart >= 0 && definitionsEnd > definitionsStart ? source.slice(definitionsStart, definitionsEnd) : null;
const start = source.indexOf("function playerURL");
const end = source.indexOf("function nextPlayerEpisode");
const partyReceiveStart = source.indexOf("function partyReceive(data)");
const partyReceiveEnd = source.indexOf("async function partyStart()", partyReceiveStart);

function buildURLFor(provider, item, progress = 0, autoplayNext = true) {
  if (!providerDefinitions || start === -1 || end === -1) throw new Error("Player URL functions were not found.");
  const context = { URLSearchParams, party:null, currentPreferences:() => ({ playerProvider:provider, autoplayNext }) };
  vm.createContext(context);
  vm.runInContext(`${providerDefinitions}\n${source.slice(start, end)}`, context);
  return context.playerURL(item, progress);
}

function providerContext(savedProvider, activeParty = null) {
  const context = { URLSearchParams, party:activeParty, currentPreferences:() => ({ playerProvider:savedProvider }) };
  vm.createContext(context);
  vm.runInContext(providerDefinitions, context);
  return context;
}

function partyContext(savedProvider) {
  const context = {
    URLSearchParams,
    party:{ code:"room", role:"guest", hostClientId:"host", following:true, followingKey:"movie:550", hostKey:"movie:550", hostProvider:"vidfast", provider:"vidfast", hostPlaying:true, guestPlaying:true, didInitialSync:true, guestTime:60 },
    currentPreferences:() => ({ playerProvider:savedProvider }),
    partyPositionAt:() => 60,
    partyTouchMember:() => {},
    partyPlayerKey:() => "movie:550",
    partyNeedsHostFollow:() => false,
    partyFollowHost:() => Promise.resolve(),
    partyApplyRemoteControl:() => {},
    renderPartyPanel:() => {},
    render:() => {}
  };
  vm.createContext(context);
  vm.runInContext(`${providerDefinitions}\n${source.slice(partyReceiveStart, partyReceiveEnd)}`, context);
  return context;
}

test("CineSrc and VidFast are the only supported providers", () => {
  assert.deepEqual([...providerList.match(/"([^"]+)"/g)].map(value => value.replaceAll('"', "")), ["cinesrc", "vidfast"]);
  const values = vm.runInNewContext(`${providerDefinitions}; ({ providers:PLAYER_PROVIDERS, labels:PLAYER_PROVIDER_LABELS })`);
  assert.deepEqual(JSON.parse(JSON.stringify(values)), { providers:["cinesrc", "vidfast"], labels:{ cinesrc:"CineSrc 4K", vidfast:"VidFast 4K" } });
});

test("CineSrc is the default provider and unknown settings fall back to it", () => {
  assert.match(source, /playerProvider:"cinesrc"/);
  const url = buildURLFor("dulo", { type:"movie", id:550 });
  assert.match(url, /^https:\/\/cinesrc\.st\/embed\/movie\/550\?/);
});

test("removed saved providers fall back at read time without writing or syncing", () => {
  for (const removed of ["multiembed", "vidsrc", "2embed"]) {
    let writes = 0;
    const context = providerContext(removed);
    context.localStorage = { setItem() { writes++; } };
    context.saveAccount = () => { writes++; };
    assert.equal(context.preferencePlayerProvider(removed), "cinesrc");
    assert.equal(context.selectedPlayerProvider(), "cinesrc");
    const options = context.playerProviderOptionsHTML(removed);
    assert.match(options, /<option value="cinesrc" selected>CineSrc 4K<\/option>/);
    assert.doesNotMatch(options, /multiembed|vidsrc|2embed|value=""/);
    assert.equal(writes, 0);
  }
});

test("account Settings displays removed saved values as the selected default", () => {
  const panelFunction = source.match(/function playbackPreferencesPanel\(account, profile\) \{[^\r\n]+/)?.[0];
  assert.ok(panelFunction, "account playback Settings renderer should exist");
  for (const removed of ["multiembed", "vidsrc", "2embed"]) {
    const context = { URLSearchParams, t:value => value, escapeHTML:value => String(value), startupSoundEnabled:() => false };
    vm.createContext(context);
    const html = vm.runInContext(`${providerDefinitions}\n${panelFunction}\nplaybackPreferencesPanel({ preferences:{ playerProvider:"${removed}" } }, { name:"Joe" })`, context);
    assert.match(html, /<option value="cinesrc" selected>CineSrc 4K<\/option>/);
    assert.doesNotMatch(html, /value="(?:multiembed|vidsrc|2embed)"/);
    assert.equal((html.match(/<option value="[^"]+"/g) || []).length, 2);
  }
});

test("an invalid party provider clears the host override and uses the guest preference", () => {
  const guest = { code:"room", role:"guest", following:true, provider:"vidfast" };
  assert.equal(providerContext("vidfast", guest).selectedPlayerProvider(), "vidfast");
  guest.provider = "cinesrc";
  assert.equal(providerContext("cinesrc", guest).selectedPlayerProvider(), "cinesrc");
  guest.provider = null;
  assert.equal(providerContext("vidfast", guest).selectedPlayerProvider(), "vidfast");
  for (const kind of ["state", "control"]) {
    for (const invalidProvider of ["vidsrc", "multiembed", "unknown-provider", undefined]) {
      const context = partyContext("cinesrc");
      context.partyReceive({ kind, sender:"host", key:"movie:550", action:"sync", position:60, sentAt:Date.now(), provider:invalidProvider });
      assert.equal(context.party.hostProvider, null);
      assert.equal(context.party.provider, null);
      assert.equal(context.selectedPlayerProvider(), "cinesrc");
    }
  }
});

test("CineSrc embeds use TMDB routes, explicit-only next, resume, and brand color", () => {
  const movie = new URL(buildURLFor("cinesrc", { type:"movie", id:550 }, 1712));
  assert.equal(`${movie.origin}${movie.pathname}`, "https://cinesrc.st/embed/movie/550");
  assert.equal(movie.searchParams.get("autoplay"), "true");
  assert.equal(movie.searchParams.get("autonext"), "false", "CineSrc must never auto-advance from its own intro/outro data");
  assert.equal(movie.searchParams.get("t"), "1712");
  assert.equal(movie.searchParams.get("continueprompt"), "false");
  const show = new URL(buildURLFor("cinesrc", { type:"tv", id:71712, season:4, episode:2 }, 0));
  assert.equal(`${show.origin}${show.pathname}`, "https://cinesrc.st/embed/tv/71712");
  assert.equal(show.searchParams.get("s"), "4");
  assert.equal(show.searchParams.get("e"), "2");
  assert.equal(show.searchParams.get("autoskip"), "false", "CineSrc should show its native manual Skip Intro control when timing data exists");
  const optedIn = new URL(buildURLFor("cinesrc", { type:"tv", id:71712, season:4, episode:2 }, 0, true));
  assert.equal(optedIn.searchParams.get("autonext"), "false", "the preference must not re-enable CineSrc's unreliable auto-next");
});

test("the player does not add a page-level skip overlay over CineSrc's native controls", () => {
  assert.doesNotMatch(source, /data-skip-intro|skip-intro-button|api\.theintrodb\.org/);
});

test("VidFast embeds enable autoPlay, the auto-next preference, theme, and startAt resume", () => {
  const movie = new URL(buildURLFor("vidfast", { type:"movie", id:550 }, 640));
  assert.equal(`${movie.origin}${movie.pathname}`, "https://vidfast.vc/movie/550");
  assert.equal(movie.searchParams.get("autoPlay"), "true");
  assert.equal(movie.searchParams.get("autoNext"), "true");
  assert.equal(movie.searchParams.get("startAt"), "640");
  const show = new URL(buildURLFor("vidfast", { type:"tv", id:71712, season:4, episode:2 }));
  assert.equal(show.pathname, "/tv/71712/4/2");
  assert.equal(show.searchParams.has("startAt"), false);
});

test("disabling autoplay next disables VidFast provider-side auto-next", () => {
  assert.match(source, /DEFAULT_PREFERENCES = \{ autoplayNext:false/);
  const vidfast = new URL(buildURLFor("vidfast", { type:"tv", id:71712, season:4, episode:2 }, 0, false));
  assert.equal(vidfast.searchParams.get("autoNext"), "false");
});

test("the player uses the saved start time unless a watch party supplies one", () => {
  assert.match(source, /playerURL\(p, startAt\)/);
  assert.match(source, /party\.code \? Math\.max\(0, Number\(party\.syncPosition\) \|\| 0\) : Math\.max\(0, Number\(p\.startAt\) \|\| 0\)/);
});

test("removed providers are migrated to CineSrc and never reach a playback URL", () => {
  assert.match(source, /\["cinepro", "vidlink", "vidking"\]\.includes\(state\.account\.preferences\.playerProvider\)/);
  const urlFunctions = source.slice(start, end);
  for (const removed of ["multiembed", "vidsrc", "2embed", "cinepro", "vidlink", "vidking", "dulo"]) assert.equal(urlFunctions.includes(removed), false);
});

test("CineSrc progress is polled via getCurrentTime and getDuration commands", () => {
  assert.match(source, /function startPlayerProgressPolling/);
  assert.match(source, /sendPlayerCommand\(provider, "getCurrentTime"\)/);
  assert.match(source, /sendPlayerCommand\(provider, "getDuration"\)/);
  assert.match(source, /type:"cinesrc:command", command, args:command === "seek" && hasValue \? \[Number\(value\)\] : \[\]/);
  assert.match(source, /bindPlayerControlLift\(\); ensurePlayerContext\(p\); startPlayerProgressPolling\(\);/);
  assert.match(source, /if \(state\.route !== "player"\) stopPlayerProgressPolling\(\);/);
  assert.match(source, /function handlePlayerResponse/);
});

test("the existing server fullscreen control receives mobile-compatible permission", () => {
  assert.match(source, /allowfullscreen webkitallowfullscreen mozallowfullscreen/);
  assert.equal(source.includes("data-player-fullscreen"), false);
});
