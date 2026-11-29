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
  throw new Error(`Could not extract ${name}`);
}

function storage() {
  const value = {};
  for (const name of ["getItem", "setItem", "removeItem"]) {
    Object.defineProperty(value, name, {
      enumerable:false,
      value:name === "getItem" ? key => Object.prototype.hasOwnProperty.call(value, key) ? value[key] : null
        : name === "setItem" ? (key, item) => { value[key] = String(item); }
        : key => { delete value[key]; }
    });
  }
  return value;
}

function outboxContext(handler) {
  const context = {
    localStorage:storage(),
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
  vm.runInContext(`${extract("progressOutboxUser")}\n${extract("loadProgressOutbox")}\n${extract("saveProgressOutbox")}\n${extract("clearProgressOutbox")}\n${extract("scheduleProgressOutbox")}\n${extract("enqueueProgressOutbox")}\n${extract("outboxBackoff")}\n${extract("sendProgressOutboxEntry")}\n${extract("flushProgressOutbox")}\n${extract("resumeProgressOutbox")}\n${extract("progressSyncState")}\n${extract("queueProgressDeleteKey")}\n${extract("queueProgressDeleteProfile")}`, context);
  return context;
}

function payload(key, watched = false) {
  return { content_key:key, content_type:"tv", tmdb_id:7, season:1, episode:1, title:"Episode", poster_path:null, progress_seconds:600, duration_seconds:2400, is_watched:watched, last_watched_at:new Date().toISOString() };
}

test("successful progress sync drains the outbox", async () => {
  const calls = [];
  const context = outboxContext(async (url, options) => { calls.push({ url, options }); return {}; });
  context.enqueueProgressOutbox({ kind:"progress", contentKey:"seven-progress-p-main-tv-7-1-1", payload:payload("seven-progress-p-main-tv-7-1-1") });
  assert.equal(context.progressSyncState().pending, 1);
  await context.flushProgressOutbox();
  assert.equal(context.progressSyncState().pending, 0);
  assert.equal(calls.length, 1);
  assert.equal(calls[0].url, "/api/account/progress");
  assert.equal(JSON.parse(calls[0].options.body).content_key, "seven-progress-p-main-tv-7-1-1");
});

test("500 then success keeps and retries the entry", async () => {
  let attempt = 0;
  const context = outboxContext(async () => { attempt += 1; if (attempt === 1) throw Object.assign(Error("server"), { status:500 }); return {}; });
  context.enqueueProgressOutbox({ kind:"progress", contentKey:"seven-progress-p-main-tv-7-1-1", payload:payload("seven-progress-p-main-tv-7-1-1") });
  await context.flushProgressOutbox();
  assert.equal(context.progressSyncState().pending, 1);
  assert.equal(context.progressOutbox.items[0].attempts, 1);
  context.progressOutbox.items[0].nextAt = 0;
  await context.flushProgressOutbox();
  assert.equal(context.progressSyncState().pending, 0);
  assert.equal(attempt, 2);
});

test("offline then online retries the entry", async () => {
  let online = false;
  const context = outboxContext(async () => { if (!online) throw TypeError("offline"); return {}; });
  context.enqueueProgressOutbox({ kind:"progress", contentKey:"seven-progress-p-main-tv-7-1-1", payload:payload("seven-progress-p-main-tv-7-1-1") });
  await context.flushProgressOutbox();
  assert.equal(context.progressSyncState().pending, 1);
  online = true;
  context.progressOutbox.items[0].nextAt = 0;
  context.resumeProgressOutbox();
  await context.flushProgressOutbox();
  assert.equal(context.progressSyncState().pending, 0);
});

test("401 pauses and a valid session resumes", async () => {
  let authorized = false;
  const context = outboxContext(async () => { if (!authorized) throw Object.assign(Error("sign in"), { status:401 }); return {}; });
  context.enqueueProgressOutbox({ kind:"progress", contentKey:"seven-progress-p-main-tv-7-1-1", payload:payload("seven-progress-p-main-tv-7-1-1") });
  await context.flushProgressOutbox();
  assert.equal(context.progressSyncState().pending, 1);
  assert.equal(context.progressOutbox.paused401, true);
  authorized = true;
  context.resumeProgressOutbox();
  await context.flushProgressOutbox();
  assert.equal(context.progressSyncState().pending, 0);
});

test("two episode changes inside the debounce are both sent", async () => {
  const keys = [];
  const context = outboxContext(async (url, options) => { keys.push(JSON.parse(options.body).content_key); return {}; });
  context.enqueueProgressOutbox({ kind:"progress", contentKey:"seven-progress-p-main-tv-7-1-1", payload:payload("seven-progress-p-main-tv-7-1-1") });
  context.enqueueProgressOutbox({ kind:"progress", contentKey:"seven-progress-p-main-tv-7-1-2", payload:payload("seven-progress-p-main-tv-7-1-2") });
  await context.flushProgressOutbox();
  assert.deepEqual(keys, ["seven-progress-p-main-tv-7-1-1", "seven-progress-p-main-tv-7-1-2"]);
});

test("the outbox is written to localStorage before any send", () => {
  const context = outboxContext(async () => ({}));
  context.enqueueProgressOutbox({ kind:"progress", contentKey:"seven-progress-p-main-tv-7-1-1", payload:payload("seven-progress-p-main-tv-7-1-1") });
  const stored = JSON.parse(context.localStorage.getItem("seven.progress.outbox.v1"));
  assert.equal(stored.length, 1);
  assert.equal(stored[0].contentKey, "seven-progress-p-main-tv-7-1-1");
});

test("entries for another account are discarded and never sent", async () => {
  const sent = [];
  const context = outboxContext(async (url, options) => { sent.push(url); return {}; });
  context.localStorage.setItem("seven.progress.outbox.v1", JSON.stringify([{ kind:"progress", user:"acct-a", contentKey:"seven-progress-p-main-tv-7-1-1", payload:payload("seven-progress-p-main-tv-7-1-1"), at:1 }]));
  context.state.user = { id:"acct-b" };
  context.state.session = { access_token:"token-b" };
  context.enqueueProgressOutbox({ kind:"delete-profile", profileId:"p-main" });
  await context.flushProgressOutbox();
  assert.deepEqual(sent, ["/api/account/progress?profile=p-main"]);
  assert.equal(context.progressOutbox.items.some(item => item.user === "acct-a"), false);
});

test("delete-key retries and uses the existing DELETE endpoint", async () => {
  let attempt = 0;
  const calls = [];
  const context = outboxContext(async (url, options) => { calls.push({ url, method:options.method }); attempt += 1; if (attempt === 1) throw Object.assign(Error("server"), { status:503 }); return {}; });
  context.queueProgressDeleteKey("seven-progress-p-main-tv-7-1-1");
  await context.flushProgressOutbox();
  assert.equal(context.progressSyncState().pending, 1);
  context.progressOutbox.items[0].nextAt = 0;
  await context.flushProgressOutbox();
  assert.equal(calls[0].method, "DELETE");
  assert.equal(decodeURIComponent(calls[0].url), "/api/account/progress?key=seven-progress-p-main-tv-7-1-1");
  assert.equal(context.progressSyncState().pending, 0);
});

test("delete-profile replaces queued progress for that profile", async () => {
  const calls = [];
  const context = outboxContext(async (url, options) => { calls.push({ url, method:options.method }); return {}; });
  context.enqueueProgressOutbox({ kind:"progress", contentKey:"seven-progress-p-main-tv-7-1-1", payload:payload("seven-progress-p-main-tv-7-1-1") });
  context.enqueueProgressOutbox({ kind:"delete-profile", profileId:"p-main" });
  assert.equal(context.progressOutbox.items.length, 1);
  assert.equal(context.progressOutbox.items[0].kind, "delete-profile");
  await context.flushProgressOutbox();
  assert.equal(calls.length, 1);
  assert.equal(calls[0].method, "DELETE");
  assert.equal(decodeURIComponent(calls[0].url), "/api/account/progress?profile=p-main");
});

test("playback cannot replace a pending watched=true or manual entry", () => {
  const context = outboxContext(async () => ({}));
  context.enqueueProgressOutbox({ kind:"progress", contentKey:"seven-progress-p-main-tv-7-1-1", payload:payload("seven-progress-p-main-tv-7-1-1", true), watched:true, manual:true });
  context.enqueueProgressOutbox({ kind:"progress", contentKey:"seven-progress-p-main-tv-7-1-1", payload:payload("seven-progress-p-main-tv-7-1-1", false), watched:false, manual:false });
  assert.equal(context.progressOutbox.items.length, 1);
  assert.equal(context.progressOutbox.items[0].manual, true);
  assert.equal(context.progressOutbox.items[0].payload.is_watched, true);
});
