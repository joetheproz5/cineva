const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");
const vm = require("node:vm");

const app = fs.readFileSync(path.resolve(__dirname, "..", "app.js"), "utf8");

function extract(name) {
  const inline = app.match(new RegExp(`(?:async )?function ${name}\\([^\\n]*\\) \\{[^\\n]*\\}`));
  if (inline) return inline[0];
  const block = app.match(new RegExp(`(?:async )?function ${name}\\([^\\n]*\\)[\\s\\S]*?\\n\\}`));
  if (block) return block[0];
  const arrow = app.match(new RegExp(`const ${name} = [^\\n]*`));
  if (arrow) return arrow[0];
  throw new Error(`Could not extract ${name}`);
}

function storage(initial = {}) {
  const value = {};
  for (const [key, item] of Object.entries(initial)) value[key] = typeof item === "string" ? item : JSON.stringify(item);
  for (const name of ["getItem", "setItem", "removeItem", "key"]) {
    Object.defineProperty(value, name, {
      enumerable: false,
      value: name === "getItem" ? key => Object.prototype.hasOwnProperty.call(value, key) ? value[key] : null
        : name === "setItem" ? (key, item) => { value[key] = String(item); }
        : name === "removeItem" ? key => { delete value[key]; }
        : index => Object.keys(value)[index]
    });
  }
  Object.defineProperty(value, "length", { enumerable: false, get: () => Object.keys(value).length });
  return value;
}

function run(functions, extra = {}) {
  const context = { localStorage:storage(), state:{}, activeProfileId:() => "p-main", contentAllowed:() => true, progressKeyVisible:() => true, console, ...extra };
  vm.createContext(context);
  vm.runInContext(`${functions.join("\n")}\nglobalThis.watchKey = typeof watchKey === "undefined" ? globalThis.watchKey : watchKey;`, context);
  return context;
}

function record(overrides = {}) {
  return { type:"tv", id:71712, season:1, episode:1, title:"Episode", currentTime:0, duration:2400, progress:0, watched:false, lastWatchedAt:"2026-01-01T00:00:00.000Z", ...overrides };
}

function epochContext() {
  const context = {
    localStorage: storage(),
    state: {
      player: { type:"tv", id:7, season:1, episode:1, title:"Episode 1", posterPath:"/poster.jpg", genreIds:[18] },
      pendingEpisodeCompletion: null,
      route: "player"
    },
    activeProfileId: () => "p-main",
    progressKeyVisible: () => true,
    party: { role:"host" },
    samplePlaybackWatchTime: () => {},
    queueProgressSync: () => {},
    shouldConfirmPreviousEpisode: () => false,
    markEpisodeWatched: () => {},
    isDirectNextEpisode: () => false,
    syncPlayerEpisodeDisplay: () => {},
    document: { querySelector: () => null },
    lastPlayerProgress: null,
    playbackEpoch: 0,
    playbackEpochState: null,
    cineSrcPoll: { timer:null, currentTime:null, duration:null, requestEpoch:0 },
    PLAYBACK_SETTLE_MS: 1500,
    PLAYBACK_MIN_DURATION: 60,
    PLAYBACK_SAMPLE_GAP_MS: 2000,
    PLAYBACK_DURATION_RATIO: 0.15,
    PLAYBACK_DURATION_ABSOLUTE: 60,
    console
  };
  vm.createContext(context);
  vm.runInContext(`${extract("playbackDurationMatches")}\n${extract("beginPlaybackEpoch")}\n${extract("capturePlaybackEpoch")}\n${extract("watchKey")}\n${extract("savedProgress")}\n${extract("watchedAfterProgress")}\n${extract("recordPlaybackEvent")}\n${extract("handlePlaybackEnded")}\nglobalThis.watchKey = watchKey;`, context);
  return context;
}

function outboxContext(handler) {
  const context = {
    localStorage: storage(),
    state:{ user:{ id:"acct-a" }, session:{ access_token:"token-a" } },
    progressOutbox:{ items:null, timer:null, sending:false, paused401:false, lastError:null, lastSuccessAt:0 },
    PROGRESS_OUTBOX_KEY:"seven.progress.outbox.v1",
    PROGRESS_OUTBOX_LIMIT:500,
    PROGRESS_OUTBOX_BACKOFF:[2000, 5000, 15000, 60000, 300000],
    authorizedHeaders:() => ({ Authorization:"Bearer token-a" }),
    localAPI:handler,
    setTimeout:(callback, delay) => { const timer = setTimeout(callback, Math.min(delay, 1)); timer.unref?.(); return timer; },
    clearTimeout,
    console,
    Date
  };
  vm.createContext(context);
  vm.runInContext(`${extract("progressOutboxUser")}\n${extract("loadProgressOutbox")}\n${extract("saveProgressOutbox")}\n${extract("clearProgressOutbox")}\n${extract("scheduleProgressOutbox")}\n${extract("enqueueProgressOutbox")}\n${extract("outboxBackoff")}\n${extract("sendProgressOutboxEntry")}\n${extract("flushProgressOutbox")}\n${extract("resumeProgressOutbox")}\n${extract("progressSyncState")}`, context);
  return context;
}

test("AUDIT 1a: built-in profile ids are not account-scoped", () => {
  const context = run([extract("defaultAccount")], {
    state:{ user:null },
    DEFAULT_PREFERENCES:{}
  });
  assert.equal(context.defaultAccount().profiles[0].id, "main");
  assert.doesNotMatch(context.defaultAccount().profiles[0].id, /[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}/i);
});

test("AUDIT 1b: progress storage is scoped by profile only, not account", () => {
  const context = run([extract("watchKey")]);
  assert.equal(context.watchKey({ type:"tv", id:7, season:1, episode:2 }), "seven-progress-p-main-tv-7-1-2");
  assert.doesNotMatch(context.watchKey({ type:"tv", id:7, season:1, episode:2 }), /acct|user|owner/);
});

test("AUDIT 1c: crossing to another account clears local progress before load", () => {
  assert.match(app, /if \(owner && incomingUser && owner !== incomingUser\)[\s\S]*?key\.startsWith\("seven-progress-"\)[\s\S]*?localStorage\.removeItem\(key\)/);
  assert.match(app, /function clearSession\(\)[\s\S]*?key\.startsWith\("seven-progress-"\)[\s\S]*?localStorage\.removeItem\(key\)/);
});

test("AUDIT 1c2: an owner change keeps progress only for the guest-import prompt and clears My List", () => {
  const context = run([extract("guestImportStorageKey"), extract("readPendingGuestImport"), extract("savePendingGuestImport"), extract("persistSession")], {
    state:{ session:{ access_token:"fake-a" }, user:{ id:"acct-a" }, watchlistPending:new Set() },
    ACCOUNT_OWNER_KEY:"seven.account.owner",
    MY_LIST_KEY:"seven.my-list",
    SESSION_KEY:"seven.session",
    GUEST_IMPORT_POLICY:"ask",
    GUEST_IMPORT_STORAGE_PREFIX:"seven.progress.guest-import.",
    sessionStartedAt:() => 0,
    sessionAuthGeneration:0,
    clearTimeout:() => {},
    setTimeout:() => 1,
    showGuestImportPrompt:() => {},
    flushProfileWatchStats:() => {},
    flushWatchTypeChange:() => {},
    clearWatchlistCache:() => {},
    reportAccountVisit:() => {},
    window:{ SEVENDevices:{ start() {} } }
  });
  context.localStorage.setItem("seven.account.owner", "acct-a");
  context.localStorage.setItem("seven-progress-p-main-tv-7-1-1", JSON.stringify(record()));
  context.localStorage.setItem("seven.my-list", "[]");
  context.persistSession({ access_token:"fake-b", user:{ id:"acct-b" }, expires_at:9999999999 });
  assert.ok(context.localStorage.getItem("seven-progress-p-main-tv-7-1-1"));
  assert.ok(context.state.guestImportPending);
  assert.equal(context.localStorage.getItem("seven.my-list"), null);
});

test("AUDIT 1e: guest intro reads retained account settings, so sign-out must keep them", () => {
  const context = run([extract("launchIntroEnabled")], {
    localStorage:storage(),
    ACCOUNT_KEY:"seven.account.settings",
    SESSION_KEY:"seven.session",
    ACCOUNT_OWNER_KEY:"seven.account.owner",
    ACTIVE_PROFILE_CHOICE_PREFIX:"seven.active-profile-choice.",
    window:{ SplashSpec:{ soundStorageKey:"seven.startup.sound" } }
  });
  context.localStorage.setItem("seven.account.settings", JSON.stringify({ preferences:{ introEnabled:false }, profiles:[] }));
  context.localStorage.setItem("seven.account.owner", "acct-a");
  assert.equal(context.launchIntroEnabled(), false);
});

test("AUDIT 1d: Add enqueues guest progress and Discard deletes it", () => {
  const context = run([
    extract("watchedAfterProgress"), extract("playbackProgressPercent"), extract("progressPayloadFromRecord"), extract("guestImportStorageKey"), extract("resolveGuestImport")
  ], {
    state:{ guestImportPending:{ userId:"acct-a", keys:new Set(["seven-progress-p-main-tv-7-1-1"]), owner:null }, guestImportPromptShown:false, accountProgress:[] },
    localStorage:storage(),
    GUEST_IMPORT_STORAGE_PREFIX:"seven.progress.guest-import.",
    document:{ querySelector:() => null },
    enqueueProgressOutbox:entry => { context.enqueued.push(entry); return true; },
    loadCloudProgress:() => Promise.resolve(),
    activeProfileId:() => "p-main"
  });
  context.enqueued = [];
  context.localStorage.setItem("seven-progress-p-main-tv-7-1-1", JSON.stringify(record({ currentTime:600 })));
  context.resolveGuestImport("add");
  assert.equal(context.enqueued.length, 1);
  assert.ok(context.localStorage.getItem("seven-progress-p-main-tv-7-1-1"));
  context.state.guestImportPending = { userId:"acct-a", keys:new Set(["seven-progress-p-main-tv-7-1-1"]), owner:null };
  context.resolveGuestImport("discard");
  assert.equal(context.localStorage.getItem("seven-progress-p-main-tv-7-1-1"), null);
});

test("AUDIT 1g: account B sees none of A's records before choosing", () => {
  const context = run([extract("guestImportStorageKey"), extract("readPendingGuestImport"), extract("savePendingGuestImport"), extract("persistSession"), extract("progressEntries")], {
    state:{ session:{ access_token:"fake-a" }, user:{ id:"acct-a" }, watchlistPending:new Set() },
    ACCOUNT_OWNER_KEY:"seven.account.owner", MY_LIST_KEY:"seven.my-list", SESSION_KEY:"seven.session",
    GUEST_IMPORT_POLICY:"ask", GUEST_IMPORT_STORAGE_PREFIX:"seven.progress.guest-import.", sessionStartedAt:() => 0, sessionAuthGeneration:0,
    clearTimeout:() => {}, setTimeout:() => 1, showGuestImportPrompt:() => {},
    flushProfileWatchStats:() => {}, flushWatchTypeChange:() => {}, clearWatchlistCache:() => {},
    reportAccountVisit:() => {}, window:{ SEVENDevices:{ start() {} } }
  });
  context.localStorage.setItem("seven.account.owner", "acct-a");
  context.localStorage.setItem("seven-progress-p-main-tv-7-1-1", JSON.stringify(record()));
  context.persistSession({ access_token:"fake-b", user:{ id:"acct-b" }, expires_at:9999999999 });
  context.progressKeyVisible = key => !context.state.guestImportPending?.keys?.has(key);
  assert.deepEqual(Array.from(context.progressEntries()), []);
});

test("AUDIT 1h: the guest-import bottom sheet is shown once per pending import", () => {
  let created = 0;
  const control = { onclick:null };
  const overlay = { className:"", innerHTML:"", querySelector:() => control, remove() {}, addEventListener() {} };
  const context = run([extract("showGuestImportPrompt")], {
    state:{ guestImportPending:{ userId:"acct-a", keys:new Set(["seven-progress-p-main-tv-7-1-1"]), owner:null }, guestImportPromptShown:false, guestImportPromptOpen:false },
    GUEST_IMPORT_POLICY:"ask",
    document:{ querySelector:() => null, createElement:() => { created += 1; return overlay; }, body:{ append() {} }, activeElement:null },
    window:{ SEVENBottomSheet:{ open:() => ({ close() {} }) } }
  });
  context.showGuestImportPrompt();
  context.showGuestImportPrompt();
  assert.equal(created, 1);
  assert.equal(context.state.guestImportPromptShown, true);
});

test("AUDIT 1f: pending guest-import records are hidden from signed-in reads", () => {
  const context = run([extract("progressEntries")], { state:{}, progressKeyVisible:() => false });
  context.localStorage.setItem("seven-progress-p-main-tv-7-1-1", JSON.stringify(record()));
  assert.deepEqual(Array.from(context.progressEntries()), []);
});

test("AUDIT 3c: local-newer progress is the only merge-time push candidate", () => {
  const context = run([extract("progressNeedsPush")]);
  const key = { lastWatchedAt:"2026-01-02T00:00:00.000Z" };
  assert.equal(context.progressNeedsPush(key, { lastWatchedAt:"2026-01-01T00:00:00.000Z" }), true);
  assert.equal(context.progressNeedsPush(key, { lastWatchedAt:"2026-01-03T00:00:00.000Z" }), false);
  assert.equal(context.progressNeedsPush(key, null), true);
});

test("watchedAfterProgress is monotonic and uses the 90% threshold", () => {
  const context = run([extract("watchedAfterProgress")]);
  assert.equal(context.watchedAfterProgress({ watched:true, progress:0 }, 0), true);
  assert.equal(context.watchedAfterProgress({ watched:false, progress:89.9 }, 89.9), false);
  assert.equal(context.watchedAfterProgress({ watched:false, progress:90 }, 90), true);
});

test("savedStart resumes only between 5 seconds and duration minus 5", () => {
  const context = run([extract("watchKey"), extract("savedStart")]);
  const key = context.watchKey({ type:"tv", id:7, season:1, episode:1 });
  const at = value => { context.localStorage.setItem(key, JSON.stringify(value)); return context.savedStart({ type:"tv", id:7, season:1, episode:1 }); };
  assert.equal(at({ currentTime:0, duration:2400 }), 0);
  assert.equal(at({ currentTime:4, duration:2400 }), 0);
  assert.equal(at({ currentTime:5, duration:2400 }), 5);
  assert.equal(at({ currentTime:2395, duration:2400 }), 0);
  assert.equal(at({ currentTime:2394, duration:2400 }), 2394);
  assert.equal(at({ currentTime:30, duration:0 }), 30);
});

test("next-episode handoff is 50% previous and 25% successor", () => {
  const context = run([
    extract("isDirectNextEpisode"),
    extract("playbackProgressPercent"),
    extract("shouldConfirmPreviousEpisode")
  ], { PREVIOUS_EPISODE_WATCHED_PERCENT:50, NEXT_EPISODE_CONFIRMATION_PERCENT:25 });
  const previous = { type:"tv", id:71712, season:1, episode:1 };
  const next = { type:"tv", id:71712, season:1, episode:2 };
  assert.equal(context.shouldConfirmPreviousEpisode(previous, next, { currentTime:1200, duration:2400 }, 25), true);
  assert.equal(context.shouldConfirmPreviousEpisode(previous, next, { currentTime:1199, duration:2400 }, 25), false);
  assert.equal(context.shouldConfirmPreviousEpisode(previous, next, { currentTime:1200, duration:2400 }, 24.9), false);
  assert.equal(context.shouldConfirmPreviousEpisode(previous, { ...next, episode:3 }, { currentTime:1200, duration:2400 }, 60), false);
});

test("Continue Watching keeps a 22-minute episode exactly at 12 minutes", () => {
  const context = run([
    extract("watchedAfterProgress"),
    extract("playbackProgressPercent"),
    extract("continueWatching")
  ], { state:{ session:{ access_token:"fake" }, accountProgress:[] } });
  const item = { key:"seven-progress-p-main-tv-7-1-1", type:"tv", id:7, title:"Episode", duration:1320, currentTime:720, progress:54.5, watched:false, lastWatchedAt:"2026-01-01T00:00:00.000Z" };
  context.state.accountProgress = [item];
  assert.equal(context.continueWatching().length, 1);
  item.currentTime = 900;
  context.state.accountProgress = [item];
  assert.equal(context.continueWatching().length, 0);
  item.currentTime = 1140;
  context.state.accountProgress = [item];
  assert.equal(context.continueWatching().length, 0);
});

test("Continue Watching drops a finished 45-minute episode and a 91% movie", () => {
  const context = run([
    extract("watchedAfterProgress"),
    extract("playbackProgressPercent"),
    extract("continueWatching")
  ], { state:{ session:{ access_token:"fake" }, accountProgress:[] } });
  const episode = { key:"seven-progress-p-main-tv-7-1-1", type:"tv", id:7, title:"Finished", duration:2700, currentTime:2700, progress:100, watched:true, lastWatchedAt:"2026-01-01T00:00:00.000Z" };
  const movie80 = { key:"seven-progress-p-main-movie-8-0-0", type:"movie", id:8, title:"Movie 80", duration:9000, currentTime:7200, progress:80, watched:false, lastWatchedAt:"2026-01-01T00:00:00.000Z" };
  const movie91 = { key:"seven-progress-p-main-movie-9-0-0", type:"movie", id:9, title:"Movie 91", duration:9000, currentTime:8190, progress:91, watched:true, lastWatchedAt:"2026-01-01T00:00:00.000Z" };
  context.state.accountProgress = [episode, movie80, movie91];
  assert.deepEqual(Array.from(context.continueWatching(), item => item.title), ["Movie 80"]);
});

test("mergeProfileProgress is newest-wins and ignores another profile", () => {
  const context = run([extract("mergeProfileProgress")]);
  const old = record({ currentTime:600, progress:25, lastWatchedAt:"2026-01-01T00:00:00.000Z" });
  const newer = record({ currentTime:1800, progress:75, lastWatchedAt:"2026-01-02T00:00:00.000Z" });
  const other = record({ id:8, lastWatchedAt:"2026-01-03T00:00:00.000Z" });
  const rows = context.mergeProfileProgress("p-main", [{ ...old, key:"seven-progress-p-main-tv-71712-1-1" }], [{ ...newer, key:"seven-progress-p-main-tv-71712-1-1" }, { ...other, key:"seven-progress-kids-tv-8-1-1" }]);
  assert.equal(rows.length, 1);
  assert.equal(rows[0].currentTime, 1800);
});

test("AUDIT 4a: a newer false record wins over an older true record", { todo:"AUDIT 4a: confirmed risk - no server timestamp or is_watched monotonic merge" }, () => {
  const context = run([extract("mergeProfileProgress")]);
  const rows = context.mergeProfileProgress("p-main",
    [{ ...record({ watched:true, progress:100, lastWatchedAt:"2026-01-01T00:00:00.000Z" }), key:"seven-progress-p-main-tv-71712-1-1" }],
    [{ ...record({ watched:false, progress:10, lastWatchedAt:"2026-01-02T00:00:00.000Z" }), key:"seven-progress-p-main-tv-71712-1-1" }]);
  assert.equal(rows[0].watched, true);
});

test("AUDIT 4b: a local row reappears when the cloud row was deleted", { todo:"AUDIT 4b: confirmed bug - no tombstone/deleted_at" }, () => {
  const context = run([extract("mergeProfileProgress")]);
  const rows = context.mergeProfileProgress("p-main", [{ ...record(), key:"seven-progress-p-main-tv-71712-1-1" }]);
  assert.equal(rows.length, 0);
});

test("AUDIT 7: seriesTracking excludes season 0 and never exceeds the total", () => {
  const context = run([
    extract("watchedAfterProgress"),
    extract("playbackProgressPercent"),
    extract("progressEntries"),
    extract("seasonZeroEpisodeCount"),
    extract("releasedEpisode"),
    extract("seriesTracking")
  ], { state:{ episodes:null, episodesSeason:null, episodesSeriesId:null } });
  const series = { id:7, number_of_episodes:2 };
  for (const [key, season, episode] of [["seven-progress-p-main-tv-7-1-1",1,1],["seven-progress-p-main-tv-7-1-2",1,2],["seven-progress-p-main-tv-7-0-1",0,1]]) {
    context.localStorage.setItem(key, JSON.stringify(record({ id:7, season, episode, currentTime:2400, duration:2400, progress:100, watched:true })));
  }
  const tracking = context.seriesTracking(series);
  assert.equal(tracking.watched, 2);
  assert.ok(tracking.watched <= tracking.total);
});

test("AUDIT 7b: Continue goes to the episode after the latest watched one", () => {
  const context = run([
    extract("watchKey"), extract("savedProgress"), extract("watchedAfterProgress"),
    extract("playbackProgressPercent"), extract("isWatched"), extract("progressEntries"),
    extract("seasonZeroEpisodeCount"), extract("releasedEpisode"), extract("seriesTracking"), extract("nextEpisodeInSeason")
  ], { state:{ selectedSeason:1, episodes:null, episodesSeason:null, episodesSeriesId:null }, UP_NEXT_POLICY:"after-latest" });
  const series = { id:7, number_of_episodes:5 };
  for (const episode of [1, 2, 4]) context.localStorage.setItem(`seven-progress-p-main-tv-7-1-${episode}`, JSON.stringify(record({ id:7, episode, currentTime:2400, duration:2400, progress:100, watched:true })));
  context.state.series = series;
  context.state.episodes = { episodes:[1,2,3,4,5].map(episode => ({ episode_number:episode })) };
  assert.equal(context.nextEpisodeInSeason(series).episode_number, 5);
});

test("AUDIT 7c: unreleased episodes are excluded from watched counts and Next", () => {
  const context = run([
    extract("watchKey"), extract("savedProgress"), extract("watchedAfterProgress"), extract("playbackProgressPercent"),
    extract("isWatched"), extract("progressEntries"), extract("seasonZeroEpisodeCount"), extract("releasedEpisode"), extract("seriesTracking"), extract("nextEpisodeInSeason")
  ], { state:{ selectedSeason:1, episodes:null, episodesSeason:null, episodesSeriesId:null }, UP_NEXT_POLICY:"after-latest" });
  const series = { id:7, number_of_episodes:2 };
  for (const episode of [1, 2]) context.localStorage.setItem(`seven-progress-p-main-tv-7-1-${episode}`, JSON.stringify(record({ id:7, episode, currentTime:2400, duration:2400, progress:100, watched:true })));
  context.state.episodes = { episodes:[{ episode_number:1, air_date:"2020-01-01" }, { episode_number:2, air_date:"2099-01-01" }] };
  context.state.episodesSeason = 1;
  context.state.episodesSeriesId = 7;
  const tracking = context.seriesTracking(series);
  assert.equal(tracking.watched, 1);
  assert.equal(context.nextEpisodeInSeason(series), null);
});

test("AUDIT 2: a late event stays with the episode epoch it was received in", () => {
  const context = epochContext();
  context.beginPlaybackEpoch("old");
  context.playbackEpochState.startedAt = 0;
  const oldSnapshot = context.capturePlaybackEpoch();
  context.recordPlaybackEvent({ event:"timeupdate", currentTime:600, duration:2400 }, oldSnapshot);
  context.state.player = { ...context.state.player, episode:2, title:"Episode 2" };
  context.beginPlaybackEpoch("new");
  context.playbackEpochState.startedAt = 0;
  context.recordPlaybackEvent({ event:"timeupdate", currentTime:60, duration:2400 }, oldSnapshot);
  assert.ok(context.localStorage.getItem("seven-progress-p-main-tv-7-1-1"));
  assert.equal(context.localStorage.getItem("seven-progress-p-main-tv-7-1-2"), null);
});

test("the settle window ignores messages immediately after an epoch change", () => {
  const context = epochContext();
  context.beginPlaybackEpoch("settle");
  context.recordPlaybackEvent({ event:"timeupdate", currentTime:600, duration:2400 });
  assert.equal(context.localStorage.getItem("seven-progress-p-main-tv-7-1-1"), null);
  context.playbackEpochState.startedAt = 0;
  context.recordPlaybackEvent({ event:"timeupdate", currentTime:600, duration:2400 });
  assert.ok(context.localStorage.getItem("seven-progress-p-main-tv-7-1-1"));
});

test("the first sample cannot promote an episode to watched", () => {
  const context = epochContext();
  context.beginPlaybackEpoch("first");
  context.playbackEpochState.startedAt = 0;
  context.recordPlaybackEvent({ event:"timeupdate", currentTime:2300, duration:2400 });
  assert.equal(JSON.parse(context.localStorage.getItem("seven-progress-p-main-tv-7-1-1") || "{}").watched, false);
  context.playbackEpochState.lastSample.at -= 2100;
  context.recordPlaybackEvent({ event:"timeupdate", currentTime:2350, duration:2400 });
  assert.equal(JSON.parse(context.localStorage.getItem("seven-progress-p-main-tv-7-1-1") || "{}").watched, true);
});

test("a seek to the end still marks watched after a valid sample", () => {
  const context = epochContext();
  context.beginPlaybackEpoch("seek");
  context.playbackEpochState.startedAt = 0;
  context.recordPlaybackEvent({ event:"timeupdate", currentTime:100, duration:2400 });
  context.playbackEpochState.lastSample.at -= 2100;
  context.recordPlaybackEvent({ event:"timeupdate", currentTime:2400, duration:2400 });
  assert.equal(JSON.parse(context.localStorage.getItem("seven-progress-p-main-tv-7-1-1") || "{}").watched, true);
});

test("a late ended event cannot mark the new episode", () => {
  const context = epochContext();
  let marked = 0;
  context.markEpisodeWatched = () => { marked += 1; };
  context.beginPlaybackEpoch("old");
  context.playbackEpochState.startedAt = 0;
  context.recordPlaybackEvent({ event:"timeupdate", currentTime:1300, duration:2400 });
  const oldSnapshot = context.capturePlaybackEpoch();
  context.state.player = { ...context.state.player, episode:2, title:"Episode 2" };
  context.beginPlaybackEpoch("new");
  context.playbackEpochState.startedAt = 0;
  assert.equal(context.handlePlaybackEnded(oldSnapshot), false);
  assert.equal(marked, 0);
  assert.equal(context.handlePlaybackEnded(context.capturePlaybackEpoch()), false);
  assert.equal(marked, 0);
});

test("a provider switch resets the poll pair and drops the old request epoch", () => {
  const context = epochContext();
  context.beginPlaybackEpoch("old");
  context.cineSrcPoll.currentTime = 600;
  context.cineSrcPoll.duration = 2400;
  const oldSnapshot = context.capturePlaybackEpoch();
  context.beginPlaybackEpoch("switch");
  assert.equal(context.cineSrcPoll.currentTime, null);
  assert.equal(context.cineSrcPoll.duration, null);
  context.playbackEpochState.startedAt = 0;
  context.recordPlaybackEvent({ event:"timeupdate", currentTime:600, duration:2400 }, oldSnapshot);
  assert.equal(context.localStorage.getItem("seven-progress-p-main-tv-7-1-1"), null);
});

test("ended marks the current epoch only after a sample reaches 50%", () => {
  const context = epochContext();
  let marked = 0;
  context.markEpisodeWatched = () => { marked += 1; };
  context.beginPlaybackEpoch("ended");
  context.playbackEpochState.startedAt = 0;
  context.recordPlaybackEvent({ event:"timeupdate", currentTime:1300, duration:2400 });
  assert.equal(context.handlePlaybackEnded(context.capturePlaybackEpoch()), true);
  assert.equal(marked, 1);
});

test("three consecutive changed-duration samples move the baseline", () => {
  const context = epochContext();
  context.beginPlaybackEpoch("duration");
  context.playbackEpochState.startedAt = 0;
  context.recordPlaybackEvent({ event:"timeupdate", currentTime:1000, duration:2400 });
  context.recordPlaybackEvent({ event:"timeupdate", currentTime:1000, duration:1200 });
  context.recordPlaybackEvent({ event:"timeupdate", currentTime:1000, duration:1200 });
  assert.equal(context.playbackEpochState.baselineDuration, 2400);
  context.recordPlaybackEvent({ event:"timeupdate", currentTime:1000, duration:1200 });
  assert.equal(context.playbackEpochState.baselineDuration, 1200);
});

test("AUDIT 3a: a failed send stays in the persistent outbox for retry", async () => {
  let calls = 0;
  const context = outboxContext(async () => { calls += 1; throw Object.assign(Error("offline"), { status:500 }); });
  context.enqueueProgressOutbox({ kind:"progress", contentKey:"seven-progress-p-main-tv-7-1-1", payload:{ content_key:"seven-progress-p-main-tv-7-1-1", progress_seconds:10, duration_seconds:2400, is_watched:false } });
  await context.flushProgressOutbox();
  assert.equal(calls, 1);
  assert.equal(context.progressSyncState().pending, 1);
  assert.ok(context.localStorage.getItem("seven.progress.outbox.v1"));
});

test("AUDIT 3b: pagehide persists and best-effort flushes the outbox", () => {
  const handler = app.match(/window\.addEventListener\("pagehide", \(\) => \{ saveProgressOutbox\(\); void flushProgressOutbox\(\{ keepalive:true \}\); \}\);/)?.[0] || "";
  assert.match(handler, /saveProgressOutbox/);
  assert.match(handler, /flushProgressOutbox/);
  assert.match(handler, /keepalive:true/);
});

test("AUDIT 9: deleting a profile purges its progress keys", () => {
  const context = run([extract("removeProfileFromState")], {
    state:{ account:{ activeProfileId:"p-main", profiles:[{ id:"p-main" },{ id:"p-kids" }] }, accountProgress:[] },
    activeProfileId:() => "p-main",
    clearActiveProfileChoice:() => {},
    hydrateWatchlist:() => {}
  });
  context.localStorage.setItem("seven-progress-p-main-tv-7-1-1", JSON.stringify(record()));
  assert.equal(context.removeProfileFromState("p-main"), true);
  assert.equal(context.localStorage.getItem("seven-progress-p-main-tv-7-1-1"), null);
});

test("AUDIT 10a: zero duration is ignored instead of writing a bogus record", () => {
  const context = epochContext();
  context.beginPlaybackEpoch("zero");
  context.playbackEpochState.startedAt = 0;
  context.recordPlaybackEvent({ event:"timeupdate", currentTime:10, duration:0 });
  assert.equal(context.localStorage.getItem("seven-progress-p-main-tv-7-1-1"), null);
});

test("AUDIT 10b: durations under 60 seconds are ignored", () => {
  const context = epochContext();
  context.beginPlaybackEpoch("short");
  context.playbackEpochState.startedAt = 0;
  context.recordPlaybackEvent({ event:"timeupdate", currentTime:1, duration:1 });
  assert.equal(context.localStorage.getItem("seven-progress-p-main-tv-7-1-1"), null);
});

test("AUDIT 10c: a shrinking duration cannot promote watched", () => {
  const context = epochContext();
  context.beginPlaybackEpoch("shrink");
  context.playbackEpochState.startedAt = 0;
  context.recordPlaybackEvent({ event:"timeupdate", currentTime:1200, duration:2400 });
  context.playbackEpochState.lastSample.at -= 2100;
  context.recordPlaybackEvent({ event:"timeupdate", currentTime:1200, duration:1200 });
  const saved = JSON.parse(context.localStorage.getItem("seven-progress-p-main-tv-7-1-1") || "{}");
  assert.equal(saved.watched, false);
  assert.equal(context.playbackEpochState.baselineDuration, 2400);
});

test("provider message validation accepts only CineSrc/VidFast generic PLAYER_EVENT", () => {
  const security = require("../player-security.js");
  const event = { type:"PLAYER_EVENT", data:{ event:"timeupdate", currentTime:60, duration:2400 } };
  for (const provider of ["cinesrc", "vidfast"]) {
    const iframe = { contentWindow:{} };
    const trusted = security.isTrustedPlayerMessage({ origin:security.originFor(provider), source:iframe.contentWindow, data:event }, iframe, provider);
    assert.equal(trusted, true, `${provider} generic PLAYER_EVENT`);
  }
  for (const [provider, origin] of [["multiembed", "https://multiembed.mov"], ["vidsrc", "https://vidsrc.sbs"], ["2embed", "https://www.2embed.online"]]) {
    const iframe = { contentWindow:{} };
    assert.equal(security.originFor(provider), null);
    assert.equal(security.isTrustedPlayerMessage({ origin, source:iframe.contentWindow, data:event }, iframe, provider), false);
  }
  assert.equal(security.normalizePlayerEvent({ type:"multiembed:progress", currentTime:60, duration:2400 }), null);
  assert.equal(security.normalizePlayerEvent({ type:"vidsrc:timeupdate", currentTime:60, duration:2400 }), null);
  assert.equal(security.normalizePlayerEvent({ type:"2embed:timeupdate", currentTime:60, duration:2400 }), null);
  assert.equal(security.playerCommandFrame("vidsrc"), null);
  assert.equal(security.playerCommandFrame("multiembed"), null);
});

test("AUDIT 6: only CineSrc and VidFast have a poll/command path", () => {
  const securitySource = fs.readFileSync(path.resolve(__dirname, "..", "player-security.js"), "utf8");
  assert.match(app, /function startPlayerProgressPolling\(\) \{[\s\S]*?selectedPlayerProvider\(\) !== "cinesrc"/);
  assert.match(securitySource, /function playerCommandFrame\(provider\)[\s\S]*?provider === "cinesrc" \|\| provider === "vidfast"/);
  assert.doesNotMatch(app, /pollVidSrcProgress|pollMultiEmbedProgress|poll2EmbedProgress/);
});
