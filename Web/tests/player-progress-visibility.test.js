const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const test = require("node:test");
const { execFileSync } = require("node:child_process");
const { pathToFileURL } = require("node:url");
const vm = require("node:vm");

const web = path.resolve(__dirname, "..");
const app = fs.readFileSync(path.join(web, "app.js"), "utf8");

function extract(name) {
  const inline = app.match(new RegExp(`function ${name}\\([^\\n]*\\) \\{[^\\n]*\\}`));
  if (inline) return inline[0];
  const block = app.match(new RegExp(`function ${name}\\([^\\n]*\\)[\\s\\S]*?\\n\\}`));
  if (block) return block[0];
  const arrow = app.match(new RegExp(`const ${name} = [^\\n]*`));
  if (arrow) return arrow[0];
  throw new Error(`Could not extract ${name}`);
}

function storage() {
  const value = {};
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

function playbackContext() {
  const context = {
    localStorage: storage(),
    state: {
      player: { type:"tv", id:71712, season:1, episode:3, title:"Episode 3", posterPath:"/poster.jpg", genreIds:[18] },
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
  vm.runInContext(`${extract("playbackDurationMatches")}\n${extract("beginPlaybackEpoch")}\n${extract("capturePlaybackEpoch")}\n${extract("watchKey")}\n${extract("savedProgress")}\n${extract("watchedAfterProgress")}\n${extract("recordPlaybackEvent")}\nglobalThis.watchKey = watchKey;`, context);
  return context;
}

test("a playback event is saved under the active profile's episode key", () => {
  const context = playbackContext();
  context.recordPlaybackEvent({ event:"timeupdate", currentTime:600, duration:2400 });
  const key = "seven-progress-p-main-tv-71712-1-3";
  const saved = JSON.parse(context.localStorage.getItem(key) || "null");
  assert.ok(saved, "the playback record must exist after a valid event");
  assert.equal(saved.currentTime, 600);
  assert.equal(saved.duration, 2400);
  assert.equal(saved.progress, 25);
  assert.equal(saved.type, "tv");
  assert.equal(saved.season, 1);
  assert.equal(saved.episode, 3);
});

const chromeCandidates = [
  process.env.CHROME_BIN,
  process.env.CHROME_PATH,
  "C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe",
  "C:\\Program Files (x86)\\Google\\Chrome\\Application\\chrome.exe",
  "C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe",
  "/usr/bin/google-chrome",
  "/usr/bin/chromium",
  "/usr/bin/chromium-browser",
  "/usr/bin/microsoft-edge"
].filter(Boolean);
const chrome = chromeCandidates.find(candidate => fs.existsSync(candidate));

test("the watch page CSS keeps the progress bar and seconds counter out of view", { skip: !chrome }, () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "seven-progress-visibility-"));
  const html = path.join(root, "watch.html");
  fs.writeFileSync(html, `<!doctype html><meta charset="utf-8">
    <link rel="stylesheet" href="${pathToFileURL(path.join(web, "ui.css")).href}">
    <div id="bar" class="progress player-saved-progress"><i></i></div>
    <p id="time" class="player-saved-time">0s of 2400s</p>
    <script>
      addEventListener("load", () => {
        document.documentElement.dataset.barDisplay = getComputedStyle(document.getElementById("bar")).display;
        document.documentElement.dataset.timeDisplay = getComputedStyle(document.getElementById("time")).display;
      });
    </script>`);
  try {
    const dom = execFileSync(chrome, [
      "--headless=new", "--disable-gpu", "--no-sandbox", "--allow-file-access-from-files",
      "--virtual-time-budget=1500", "--dump-dom", pathToFileURL(html).href
    ], { encoding:"utf8", timeout:20000 });
    assert.match(dom, /data-bar-display="none"/);
    assert.match(dom, /data-time-display="none"/);
  } finally {
    fs.rmSync(root, { recursive:true, force:true });
  }
});
