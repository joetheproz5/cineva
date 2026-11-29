const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");
const vm = require("node:vm");

const app = fs.readFileSync(path.resolve(__dirname, "..", "app.js"), "utf8");
const helper = app.match(/function watchedAfterProgress[^\r\n]*/)?.[0];

function watched(saved, progress) {
  if (!helper) throw new Error("watchedAfterProgress was not found.");
  const context = {};
  vm.createContext(context);
  vm.runInContext(helper, context);
  return context.watchedAfterProgress(saved, progress);
}

test("a completed episode stays watched after a later rewatch progress update", () => {
  assert.equal(watched({ watched:true, progress:100 }, 4), true);
  assert.equal(watched({ watched:true, progress:100 }, 0), true);
  assert.equal(watched({ watched:false, progress:89 }, 89), false);
  assert.equal(watched({ watched:false, progress:0 }, 90), true);
});

test("playback writes, account sync, and completion all use the preserved watched state", () => {
  assert.match(app, /const previousRecord = savedProgress\(item\), watched = Boolean\(previousRecord\.watched\) \|\| durationValid && epoch\.streak >= 2 && progress >= 90;/);
  assert.match(app, /localStorage\.setItem\(contentKey, JSON\.stringify\(\{currentTime,duration,progress,watched,/);
  assert.match(app, /const isWatched = watchedAfterProgress\(savedProgress\(item\), progress\);/);
  assert.match(app, /is_watched:isWatched/);
  assert.match(app, /if \(payload\?\.type === "cinesrc:ended"\)/);
  assert.match(app, /function handlePlaybackEnded\(snapshot[\s\S]*?markEpisodeWatched\(item\);/);
});

test("series progress, history, and Continue watching share the same watched rule", () => {
  assert.match(app, /function progressEntries\(\)[\s\S]*?watched:watchedAfterProgress\(record, playbackProgressPercent\(record\)\)/);
  assert.match(app, /function historyEntries\(\)[\s\S]*?watched:watchedAfterProgress\(record, playbackProgressPercent\(record\)\)/);
  assert.match(app, /resume = latest && !watchedAfterProgress\(latest, playbackProgressPercent\(latest\)\)/);
  assert.match(app, /Number\(item\.duration\) - Number\(item\.currentTime\) >= 600 && !watchedAfterProgress\(item, playbackProgressPercent\(item\)\)/);
});
