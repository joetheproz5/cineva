# SEVEN Viewing-Progress Tracking Audit

**Scope:** read-only audit of the current web tracking system, plus characterization tests. No production files, storage formats, API endpoints, database schema, player embed, or live services were changed. No real accounts, credentials, user data, provider embeds, or backend calls were used.

**Baseline:** `570355f` (`Fix episode completion tracking`), `master`.

**Test file:** `Web/tests/tracking-audit.test.js`  
**Existing test runner:** Node's built-in `node:test` (no new dependency).  
**Existing build/smoke tooling:** `node Web/scripts/check-shell.mjs`, `node Web/tests/browser-smoke.mjs`.

---

## Executive summary

| # | Area | Verdict |
|---|---|---|
| 1 | Account isolation | **Partial / confirmed gaps.** Normal account A→B switching clears local progress, but profile ids are not account-scoped; guest progress is absorbed into the next account locally and never uploaded; sign-out retains account settings/watch stats on disk. |
| 2 | Stale provider events | **Confirmed bug.** The storage key is resolved at event-processing time from `state.player`; a late same-iframe event or poll response can be written against the new episode. |
| 3 | Sync reliability | **Confirmed bugs.** No persistent retry queue; failed POSTs are swallowed; pending progress is not flushed on `pagehide`/`visibilitychange`; local-newer rows are not pushed during merge. |
| 4 | Merge rules | **Confirmed risks.** `last_watched_at` is client-generated; newest wins even if it is an older device with a fast clock; no tombstone, so a deleted record can reappear. |
| 5 | Continue Watching | **Rules confirmed; no internal disagreement** except the intentional 50%/25% handoff versus 90% rule. Thresholds and exact boundary tests below. |
| 6 | Provider coverage | **Partial.** CineSrc and VidFast have explicit progress paths. MultiEmbed, VidSrc, and 2Embed have no provider-specific path or poll; only a generic `PLAYER_EVENT` is accepted if the provider emits it. No “no events received” detection. |
| 7 | Up next | **Confirmed behavior/bugs.** It fills the earliest gap (E3 when E1/E2/E4 are watched), and “x of y” includes season 0 specials and unaired episodes in the denominator. |
| 8 | Performance | **Measured.** 2,000-record profile: `seriesTracking` ≈ 9.0 ms/call, `progressEntries` ≈ 5.3 ms/call, merge 4k ≈ 6.1 ms, `recordPlaybackEvent` writes localStorage once per event. |
| 9 | Deletion / clearing | **Confirmed bug for profile deletion.** Clear-history removes progress + per-profile stats + server progress rows. Delete-profile leaves local progress keys and server progress rows behind. |
| 10 | Other loss/mis-attribution | **Confirmed risks.** Zero duration silently drops progress; a 1-second duration counts as watched; duration shrink can flip watched; seek-to-end marks watched; rapid episode changes overwrite the single pending sync slot. |

**Fix order:** persistent per-key outbox and `pagehide` flush → event/source correlation → account-scoped keys and guest migration policy → tombstone/server timestamps → profile-delete cleanup → episode/season counting and up-next semantics → provider fallback/timeout → performance pruning.

---

## 1. Account isolation

**Verdict: partial — normal A→B is protected by destructive clearing, but the key format is not account-scoped and two guest/account gaps are confirmed.**

### Key format

`watchKey()` in `Web/app.js`:

```
seven-progress-<profileId>-<type>-<tmdbId>-<season>-<episode>
```

There is no account id in the key. Profile ids are human/stable strings, not UUIDs:

- default: `main` (`defaultAccount()`),
- additional profiles: `profile-<timestamp>` (profile editor creation path),
- possible legacy `kids`-style ids.

Server rows are scoped by `user_id` + `content_key`, so the same `main` id across two accounts is isolated server-side. Local storage is not.

### Account B on a browser holding A’s records

`persistSession()` in `Web/app.js`:

```js
if (owner && incomingUser && owner !== incomingUser) {
  ...
  Object.keys(localStorage)
    .filter(key => key.startsWith("seven-progress-") || key.startsWith("cineva-progress-"))
    .forEach(key => localStorage.removeItem(key));
  ...
}
```

So a normal A → sign-in-as-B transition clears all local progress before B’s account loads. `signOut()` → `clearSession()` also removes all `seven-progress-*` keys. **A’s progress is not uploaded to B** in the normal owner-mismatch path.

Caveats:

- The owner key (`ACCOUNT_OWNER_KEY`) must exist. If it is missing/corrupt, no clear occurs.
- The clear is broad: it also removes guest progress and every profile’s progress on that browser, not only the outgoing account.

### Guest progress when a guest signs in

Guest progress has no account owner key. On sign-in, `persistSession()` sees `owner = null` and does **not** clear. `loadCloudProgress()` then merges `localProgressForProfile()` with the account rows and writes the winners back locally. It contains **no POST/upload** for local-only rows. `AUDIT 1d` proves this by code assertion.

Result:

- guest history/Continue Watching can appear in the first account used on that browser, locally;
- it is not uploaded, so another device does not get it;
- if the guest is a different person from the account holder, this is a privacy/mis-attribution issue on a shared browser;
- guest progress is finally uploaded only if the matching title later produces a playback event/manual change.

### Sign-out retention

`clearSession()` removes:

- all `seven-progress-*` / `cineva-progress-*` keys,
- `seven.my-list`,
- the session,
- watchlist in-memory/cache.

It does **not** remove `seven.account.settings` or `seven.account.owner`. The account object contains profile metadata and per-profile `watchStats`. This is retained on disk after sign-out (not read on a later guest load because the owner key remains, but it remains present). This is a data-retention/privacy finding, not a cross-account progress upload.

### Reproductions

`AUDIT 1a`, `1b`, `1c`, `1d` in `Web/tests/tracking-audit.test.js`.

**Fix direction:** account-scope local keys (e.g. include the auth user id) and define an explicit guest→account migration/tombstone policy. At minimum, clear `ACCOUNT_KEY`/`ACCOUNT_OWNER_KEY`—or explicitly retain only non-sensitive preferences—on sign-out.

---

## 2. Stale provider events

**Verdict: confirmed bug for same-iframe navigation / buffered messages; different-iframe replacement is protected.**

`recordPlaybackEvent()` in `Web/app.js` resolves the key when the event is processed:

```js
const contentKey = state.player && watchKey(state.player);
```

It does not receive an episode identity from the provider event.

For a full iframe replacement (episode/provider switch renders a new `<iframe>`), the message handler requires:

```js
event.source === iframe.contentWindow
```

The old iframe no longer matches, so old events are rejected. That part is safe.

For an embedded provider that changes episode **inside the same iframe** (CineSrc history pushState, VidFast internal navigation), the iframe identity remains the same. A queued/delayed `timeupdate`, or a CineSrc poll response carrying the previous episode’s time, can arrive after `syncNativePlayerEpisode()` has updated `state.player`. It is then written against the new episode’s key. `cineSrcPoll.currentTime/duration` are not reset by `syncNativePlayerEpisode()`, which makes this more likely.

The test `AUDIT 2` models the key-resolution behavior: it processes an old event after `state.player` moved to episode 2 and finds the write under the episode-2 key.

**Effect:** misattributed position, false resume, and potentially a false watched mark if the stale time/duration ratio is ≥90%.

**Fix direction:** include a provider episode/media identity or a monotonically increasing epoch in the event; resolve/store against that identity, not current `state.player`; reset the CineSrc poll pair on episode/source change.

---

## 3. Sync reliability

**Verdict: confirmed bugs — best-effort only, no durable retry.**

`queueProgressSync()`:

- writes `state.pendingProgress = payload`,
- clears the previous 1.2 s timer,
- after 1.2 s POSTs `/api/account/progress`,
- catches errors and leaves no retry record,
- clears `state.pendingProgress` after the attempt regardless of outcome.

`AUDIT 3a` shows a rejected immediate POST is attempted once and pending state is cleared. There is no outbox, no localStorage retry queue, no backoff, and no “pending sync” indicator.

Additional losses:

- **Only one pending payload exists.** Two different episodes changed inside the debounce window overwrite each other; only the last is sent.
- **Tab close:** `pagehide` calls `flushWatchTime()` and `flushProfileWatchStats(true)`, but **not** the progress POST. `AUDIT 3b` confirms.
- **visibilitychange:** only flushes watch time/stats, not `pendingProgress`.
- **Offline/server error:** the error is silently swallowed; the next playback event may retry the title, but the final position is not guaranteed.
- **Merge on load is pull-only.** It merges and writes winners to localStorage but does not POST local-newer rows. A guest/local-only row does not reach the server until a later playback/manual change.

**Fix direction:** persistent per-content-key outbox with coalescing, attempt timestamps, backoff, `pagehide`/`visibilitychange` flush, and merge-time push for local-newer rows; expose sync state.

---

## 4. Merge rules

**Verdict: confirmed risks — client clock, no monotonic merge, no tombstone.**

`mergeProfileProgress()`:

```js
const previousAt = Date.parse(previous?.lastWatchedAt || "") || 0;
const rowAt = Date.parse(row.lastWatchedAt || "") || 0;
if (!previous || rowAt >= previousAt) merged.set(row.key, row);
```

- `last_watched_at` is generated on the client in `queueProgressSync()` and manual `saveTracked` payloads; the API accepts the body and upserts it. The server does not stamp its own `now()`.
- A newer timestamp wins **regardless of `is_watched`**. A stale device with a fast clock, or a leftover local row, can reset `watched:true` to `false`. `AUDIT 4a` demonstrates.
- Manual “Mark unwatched” writes a normal newer false record and is not blocked by the monotonic `watchedAfterProgress()` rule. It works, but if the player is still at ≥90%, the next playback event re-marks it true.
- There is **no `deleted_at`/tombstone** and no delete event in the merge. Deleting a title removes local + server rows, but another device still holding the local row merges it back; if it plays or syncs later, it re-creates the server row. `AUDIT 4b` demonstrates the merge behavior.

### Delete paths

- Continue Watching remove: `localStorage.removeItem(key)`, `forgetAccountProgress(key)`, `DELETE /api/account/progress?key=...`.
- History remove: same local + server key delete.
- Clear viewing history: all local keys with the profile prefix, `clearProfilePlaybackStats(profileId)`, `DELETE /api/account/progress?profile=...`.
- Delete profile: **does not** delete progress keys or server progress rows (see §9).

**Fix direction:** server-side `updated_at`/`watched_at` and an explicit `is_watched` monotonic merge policy; append-only tombstones or `deleted_at`; device id + clock-skew guard.

---

## 5. Continue Watching and every threshold

### Threshold map

| Rule | Value | Location |
|---|---:|---|
| Minimum current position | 5 s | `continueWatching()` in `Web/app.js` |
| Minimum remaining | 600 s (10 min) | `continueWatching()` |
| Must have duration | > 0 | `continueWatching()` |
| Watched threshold | 90% | `watchedAfterProgress()` / `recordPlaybackEvent()` |
| Resume minimum | 5 s | `savedStart()` |
| Resume maximum | `duration - 5` | `savedStart()` |
| Resume selection | latest unfinished, `progress < 90`, duration > 0, currentTime > 0 | `seriesTracking()` |
| Previous-episode handoff | ≥ 50% previous | `shouldConfirmPreviousEpisode()` + `PREVIOUS_EPISODE_WATCHED_PERCENT` |
| Successor confirmation | ≥ 25% successor | `shouldConfirmPreviousEpisode()` + `NEXT_EPISODE_CONFIRMATION_PERCENT` |
| Episode count | all records for the series, including season 0 | `seriesTracking()` |

### Exact cases (all tested)

| Case | Result |
|---|---|
| 22-min episode at 12:00 (720 s / 1320 s) | **Included** — remaining exactly 600 s |
| 22-min episode at 15:00 (900 s) | **Excluded** — 420 s remaining |
| 22-min episode at 19:00 (1140 s) | **Excluded** — 180 s remaining |
| 45-min episode finished (2700 / 2700, 100%) | **Excluded** — watched |
| 2.5-hour movie at 80% (7200 / 9000) | **Included** — unwatched, 1800 s remaining |
| 2.5-hour movie at 91% (8190 / 9000) | **Excluded** — watched threshold |

Tests: `Continue Watching keeps a 22-minute…`, `Continue Watching drops a finished 45-minute…`.

### Do the rules disagree?

- **By design:** the 50%/25% handoff can mark the previous episode watched while its own percentage is only 60%; the 90% rule would not. This is intentional to avoid losing completion when the user skips credits.
- **By consequence:** `seriesTracking().resume` checks `progress < 90` and `!watchedAfterProgress`, so a handoff-watched 60% record is not offered for resume. That is consistent with the watched flag, but it means “watched” is not equivalent to 90%.
- Continue Watching only sees `state.accountProgress`, so a guest’s local-only row never appears there even though it exists on the series page.

---

## 6. Provider coverage

| Provider | Progress path | Poll/command | Verdict |
|---|---|---|---|
| CineSrc | `cinesrc:timeupdate`, `cinesrc:ended`; polling `getCurrentTime`/`getDuration` every 3 s | Yes | **Covered** |
| VidFast | `PLAYER_EVENT` / `MEDIA_DATA` with `timeupdate`/`ended` | Generic command target only | **Covered when it emits** |
| MultiEmbed | No provider-specific normalizer, no poll | No | **No confirmed progress path** |
| VidSrc | No provider-specific normalizer, no poll | No | **No confirmed progress path** |
| 2Embed | No provider-specific normalizer, no poll | No | **No confirmed progress path** |

Important nuance: the message handler accepts a valid generic `PLAYER_EVENT` from **any** registered provider origin (`vidsrc.sbs`, `multiembed.mov`, `2embed.online`, etc.). So if one of those three emits a compatible `PLAYER_EVENT`, it will be recorded. There is no provider-specific listener, no fallback poll, and no “no events received” timer. The test `provider message validation…` confirms generic `PLAYER_EVENT` trust for all five and confirms unknown message types are ignored.

For CineSrc/VidFast, `playerCommandFrame()` only returns a target for those two; MultiEmbed/VidSrc/2Embed cannot receive commands/poll requests.

---

## 7. Up next and episode counts

### E1/E2/E4 watched, E3 unwatched

`nextEpisodeInSeason()`:

- `seriesTracking()` finds no resume (latest is watched E4),
- `episodes.find(episode => !isWatched(...))` returns **E3**.

`loadSeriesNext()` starts at the latest season and uses the same first-unwatched pool. So “Continue” sends the user back to **E3**, not E5. Test `AUDIT 7b` asserts the intended “after latest” behavior and is currently expected-fail.

This is a “fill the gap” policy, not a “resume after the newest watched” policy. It can be intentional, but it conflicts with the common meaning of “Up next”.

### “x of y episodes”

`seriesTracking()` counts every progress record for the series, including `season 0` specials. `total` is `series.number_of_episodes` from TMDB. With 2 regular episodes + 1 special watched and `number_of_episodes:2`, the UI can show **3 of 2**. Test `seriesTracking counts season 0…` expected-fail.

Unaired episodes remain in the denominator because `total` is the full series count, not aired episodes. That can show e.g. “3 of 10” for a currently airing show with only 3 released episodes.

---

## 8. Performance

Measured with a synthetic **2,000-episode profile** (10 seasons × 200 episodes), Node 24 `vm`, a Map-backed localStorage with enumerable keys, and all 2,000 records matching the active profile. These are CPU-only numbers, not device timings.

| Operation | Per call |
|---|---:|
| `progressEntries()` — scan + parse 2,000 records | **5.286 ms** |
| `seriesTracking()` — scan + filter + sort | **8.985 ms** |
| `isWatched()` for 200 rows | **0.541 ms** (≈ 5.4 ms for 2,000 rows) |
| `mergeProfileProgress()` — 2,000 local + 2,000 cloud | **6.064 ms** |
| `continueWatching()` — 2,000 account rows | **2.073 ms** |
| `upsertAccountProgress()` — one insert into 2,000 | **1.847 ms** |
| `recordPlaybackEvent()` — logic with sync stubs | **0.022 ms**, 1 localStorage `setItem` + 1 `getItem` |
| Synthetic key count | **2,008** |

What runs on every `recordPlaybackEvent()` call:

1. `savedProgress()` — localStorage read + JSON parse.
2. Watch-time sampling.
3. localStorage write of the full record.
4. `queueProgressSync()` — another `savedProgress()` read/parse, `upsertAccountProgress()` (filter + prepend + sort 2,000 rows), then the debounce.
5. Pending-episode completion checks and progress-bar DOM update.

So at 2,000 records, a progress event costs roughly **2 ms+** mostly from `upsertAccountProgress`, and every event writes localStorage **once**. A provider emitting `timeupdate` at 1–4 Hz produces 1–4 synchronous writes and scans per second; CineSrc additionally polls every 3 s.

No pruning/compaction exists: progress keys accumulate indefinitely. At roughly 300–400 bytes per record, 2,000 records is <1 MB; tens of thousands could approach browser quota. Every full `progressEntries()` call parses all of them, and `seriesTracking()` is called multiple times during a series render (`renderSeries`, `loadSeriesNext`, episode rows via `isWatched`).

**Fix direction:** per-profile index/cache, incremental updates instead of full scans, prune completed/unwatched-old records, avoid sorting the full account array on every event.

---

## 9. Deletion and clearing

### “Clear viewing history”

Handler in `renderProfileSettingsContent` (and the alternate account page):

- deletes every local key with `seven-progress-<profileId>-`,
- `forgetProfileProgress(profileId)`,
- `clearProfilePlaybackStats(profileId)` — resets `profile.watchStats`, saves account,
- `DELETE /api/account/progress?profile=<profileId>` — deletes all server `playback_progress` rows whose `content_key` matches the profile prefix.

It does **not** delete the global analytics ledger (`seven_admin_watch_events` / `seven_admin_daily_metrics` in `supabase-dashboard.sql`). Those records are event-id/daily aggregates and are not profile-addressable. Per-profile stats are reset, but aggregate analytics remain.

### Delete profile

`removeProfileFromState(profileId)` only removes the profile object from `state.account.profiles`; the remove-profile handler deletes watchlist cache + `DELETE /api/account/watchlist?profile=...`, then saves the account.

It does **not** delete:

- local `seven-progress-<profileId>-*` keys,
- server `playback_progress` rows for that profile,
- server watch-time analytics.

The profile’s `watchStats` disappears with the profile object and is saved out of account metadata, but orphan progress is left. Test `AUDIT 9` expected-fail confirms the local keys remain.

---

## 10. Other ways to lose/duplicate/mis-attribute progress

| Case | Verdict / behavior |
|---|---|
| `duration = 0` | `recordPlaybackEvent()` returns before writing. Provider errors/no metadata can lose position. `AUDIT 10a` confirms no bogus write. |
| Very small duration (e.g. 1 s) | Progress is 100%; episode marked watched. No minimum plausible duration. `AUDIT 10b` expected-fail. |
| Duration shrinks mid-playback | Progress recomputed against the new smaller duration can jump past 90% and mark watched. `AUDIT 10c` expected-fail. |
| Seek to the end | A `timeupdate` at 100% marks watched; there is no seek-distance guard. CineSrc `ended` also marks directly. |
| `ended` with no timestamps | CineSrc-specific branch marks watched; a generic provider `ended` with no time/duration is ignored by `validPlayerEvent`. |
| Long movie at 90% | Marked watched at 90% of total, potentially before credits; expected by the rule but can surprise for 2.5–3 h films. |
| Rapid episode changes | One `state.pendingProgress` slot; earlier episode’s debounced payload is overwritten, so its last position may never sync. |
| Duplicate events | Local write is idempotent by key; server upsert by `(user_id, content_key)`; no duplicate rows. Watch-time ledger has event-id dedupe. |
| Clock skew | Merge trusts client `last_watched_at`; can reorder devices incorrectly. |
| Profile switch during request | Series tracker scopes responses and rolls back on identity change; `upsertAccountProgress` checks session + key prefix. |
| Storage quota | No pruning/compaction; write failures are unhandled in `localStorage.setItem` call sites. |

---

## Where every rule lives

| Rule | File / function |
|---|---|
| Key format | `Web/app.js` `watchKey()` |
| Watched threshold / monotonic rule | `Web/app.js` `watchedAfterProgress()`, `isWatched()` |
| Local record write | `Web/app.js` `recordPlaybackEvent()` |
| Resume threshold | `Web/app.js` `savedStart()` |
| Completion handoff | `Web/app.js` `playEpisode()`, `shouldConfirmPreviousEpisode()`, `pendingEpisodeCompletion` |
| Manual completion | `Web/app.js` `markEpisodeWatched()` |
| Account sync / debounce | `Web/app.js` `queueProgressSync()` |
| Merge | `Web/app.js` `mergeProfileProgress()`, `loadCloudProgress()` |
| Continue Watching | `Web/app.js` `continueWatching()` |
| Series count / resume | `Web/app.js` `seriesTracking()` |
| Up next | `Web/app.js` `nextEpisodeInSeason()`, `loadSeriesNext()` |
| History | `Web/app.js` `historyEntries()`, `renderHistory()` |
| Clear history | `Web/app.js` profile settings handlers, `clearProfilePlaybackStats()` |
| Delete profile | `Web/app.js` `removeProfileFromState()` |
| Manual toggle / bulk / undo | `Web/series-tracker-ui.js` `saveStatus()`, `saveBatch()`, `matchesStatus()`; `Web/progress-ui.js` |
| Watch-time stats | `Web/app.js` `samplePlaybackWatchTime()`, `recordProfileWatchTime()`, `Web/profile-stats.js` |
| Provider validation | `Web/player-security.js` |
| Server API | `functions/api/[[path]].js` `progress()`, `handleProgressBatch()` |

---

## Test results

`node --test Web/tests/tracking-audit.test.js`

```
tests 25
pass 13
fail 0
todo 12
```

Expected-fail (`todo`) tests, each mapping to an audit item:

1. `AUDIT 1e` — sign-out retains account settings/watch stats.
2. `AUDIT 1d` — guest progress not uploaded on sign-in.
3. `AUDIT 4a` — newer false record wins over older true.
4. `AUDIT 4b` — deleted record reappears from local merge.
5. `seriesTracking` — season 0/over-count.
6. `AUDIT 7b` — E3 instead of E5.
7. `AUDIT 2` — late event written to current episode.
8. `AUDIT 3a` — sync failure has no retry.
9. `AUDIT 3b` — no progress flush on pagehide.
10. `AUDIT 9` — profile delete leaves progress keys.
11. `AUDIT 10b` — one-second duration counts watched.
12. `AUDIT 10c` — shrinking duration flips watched.

Normal characterization tests cover `watchedAfterProgress`, `savedStart`, 50/25 handoff, all Continue Watching boundary cases, merge precedence/profile filtering, provider message validation, and the CineSrc/VidFast-only poll path.

---

## Prioritized fix list

| Priority | Fix | Effort |
|---|---|---:|
| P0 | Durable per-key progress outbox with coalescing, retry/backoff, `pagehide`/`visibilitychange` flush | 1–2 days |
| P0 | Attach provider episode/media identity to playback events; ignore stale same-iframe/poll events; reset CineSrc poll on episode change | 0.5–1 day |
| P0 | Account-scope local keys and decide guest→account migration policy; clear retained account metadata on sign-out | 0.5–1 day + migration |
| P0 | Soft-delete/tombstone for progress deletes; server `updated_at`; prevent local stale rows resurrecting deleted records | 1–2 days |
| P1 | Delete profile should purge local progress, server progress rows, and per-profile analytics/stat references | 0.5 day |
| P1 | Monotonic `is_watched` merge plus clock-skew/device guard | 0.5–1 day |
| P1 | Fix “x of y” to exclude season 0 and unreleased episodes; decide and implement E3-vs-E5 up-next policy | 0.5 day |
| P2 | Provider fallback/timeout: show “progress unavailable” when no events arrive; add poll/normalizer for supported providers only if their contract is known | 0.5–1 day |
| P2 | Performance: progress index/cache, incremental account array updates, pruning/compaction | 1–2 days |
| P2 | Duration sanity and seek/ended guard (minimum plausible duration, reject large negative duration changes) | 0.5 day |

---

## Verification commands and results

```text
node --test Web/tests/tracking-audit.test.js
node --test Web/tests/*.test.js
node Web/scripts/check-shell.mjs
node Web/tests/browser-smoke.mjs
```

Results on `570355f` plus this audit:

- `tracking-audit.test.js`: **25 tests, 13 pass, 0 fail, 12 todo** (the `todo` entries are the expected-fail confirmed findings).
- Full suite: **431 tests, 378 pass, 41 fail, 12 todo**. The 41 failures are pre-existing at `HEAD`; there are **no new failures**, and one previously failing Continue Watching test is now fixed (`signed-in Continue Watching uses only the active profile's account records`).
- `check-shell.mjs`: passed, 39 references exist and are precached.
- `browser-smoke.mjs`: passed (nav, 12 stylesheets, no console errors, bottom sheet, watch iframe).
- There is **no `package.json`, lint script, or web build script** in this checkout. The shell asset check is the available build validation; no new dependency was added.

No production code was modified by this audit. The only new files are `TRACKING_AUDIT.md` and `Web/tests/tracking-audit.test.js`.
