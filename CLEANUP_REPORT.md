# Tracking Cleanup Report

**Status:** advisory only. No tests or production files were deleted or changed for this report.

**Test baseline after commits 1–3 and the session-harness repair:** 37 known failures. `node Web/scripts/check-known-failing.mjs` passes with “Only known failures remain.”

---

## 1. Shared asset helper

The repeated failure mode is source-text tests that pin exact `?v=` strings and inline shell arrays. Add one dev-only helper, e.g. `Web/tests/support/assets.mjs`:

```js
export function indexAssets() {
  const html = read("index.html");
  return [...html.matchAll(/<(?:script|link)\b[^>]*(?:src|href)="([^"]+)"/g)]
    .map(match => match[1]);
}

export function shellAssets() {
  const worker = read("service-worker.js");
  const assets = new Set();
  for (const name of ["SHELL", "SECURITY_SHELL", "PRIVACY_SHELL"]) {
    const block = worker.match(new RegExp(`const\\s+${name}\\s*=\\s*\\[([\\s\\S]*?)\\]\\s*;`))?.[1] || "";
    for (const match of block.matchAll(/"([^"\n]+)"/g)) assets.add(match[1]);
  }
  return assets;
}

export function pathOf(reference) {
  return decodeURIComponent(new URL(reference, "https://seven.invalid/").pathname.replace(/^\//, ""));
}

export function assertPrecached(assert, file) { /* path match, ignore query */ }
export function assertOrder(assert, files) { /* index positions by path */ }
```

`check-shell.mjs` already implements the exact-reference existence + precache rule. Tests should use the helper for path/order and never hardcode versions.

---

## 2. Version-pinning tests fully redundant with `check-shell.mjs`

These tests currently fail only because they contain literal `?v=` values. Their entire assertion set is: asset string appears in `index.html`, appears in `service-worker.js`, and sometimes precedes `app.js`. `check-shell.mjs` plus the helper above covers the same contract generically.

Recommend deleting **only** these tests after replacing any order check with `assertOrder`:

1. `Web/tests/age-ratings.test.js` — `“new classification assets ship before app code in the refreshed PWA shell”`.
   Reason: version strings only; classification behavior has separate tests in the same file.
2. `Web/tests/navigation-history.test.js` — `“the installed PWA receives the navigation-history fix from the versioned shell”`.
   Reason: only `app.js?v=384`/shell version; navigation behavior has three other tests.
3. `Web/tests/profile-gate.test.js` — `“the redesigned selector assets are versioned for installed PWAs”`.
   Reason: only `auth.css?v=299`; selector behavior has separate tests.
4. `Web/tests/profile-stats.test.js` — `“the recap tracker is included in the versioned online and offline app shell”`.
   Reason: only shell inclusion/version; all stats math tests follow.
5. `Web/tests/settings-navigation.test.js` — `“the updated Settings assets are available to online and offline app loads”`.
   Reason: only `settings-ui.css?v=9`/`app.js?v=458`; transition behavior has separate tests.
6. `Web/tests/settings-sync.test.js` — `“the versioned offline shell includes the sync engine, UI and styles”`.
   Reason: only shell versions; the merge/sync behavior tests are independent.
7. `Web/tests/settings-ui.test.js` — `“settings assets are versioned and available in the offline app shell”`.
   Reason: only shell versions; UI tests are separate.
8. `Web/tests/undo-actions.test.js` — `“Undo scripts, styles and all modified modules ship in the versioned app shell”`.
   Reason: only shell versions; Undo behavior has separate tests.

Do **not** delete these yet; this is a recommendation for a follow-up cleanup change.

Not fully redundant — keep and repair:

- `progress-loading.test.js` now uses the shell rule plus dependency order; keep.
- `title-discovery.test.js` now tests model progress + shell; keep.
- `pwa-base-path.test.js` tests a real subpath deployment behavior, not just versions.
- `artwork-fallback.test.js` exercises service-worker cache behavior, not just inclusion.

---

## 3. Priority fixes

### (a) Security coverage — highest

**`Web/tests/auth-security.test.js` — `CSP forbids injected scripts…` fails on `download.html`.**

This is not merely stale: the test hashes each inline `<script>` in `download.html` and `dashboard.html` and requires the hash to appear in `_headers`. The current `download.html` inline script no longer matches a header hash. That means one of these is true:

- the CSP header needs the new hash, or
- the inline script should be removed/moved to an external file.

Either way, the test is correctly detecting a security regression. Fix the hash/source; do not delete the test.

**`Web/tests/local-server-security.test.js`** — asserts the old version string `auth-security.js?v=3`; current index is `v=5`. It also starts a local server and verifies:

- CSP `script-src 'self'`
- `X-Content-Type-Options: nosniff`
- credential files are not served
- dashboard/API routing

The version assertion should be replaced with a path-based presence check (`auth-security.js` exists / is referenced). This test is not redundant; it is the only one exercising the actual local server headers.

### (b) Player iframe

**`Web/tests/player-fullscreen.test.js` — `“the player iframe is not sandboxed…”`**

The test extracts a source block that no longer exists, so its input is empty and `/<iframe\b/` fails. This is a source-shape issue, not evidence that the iframe is sandboxed. Repair by reading `renderPlayer()`/`playerURL()` output or, better, by a browser check of the live `<iframe>` attributes. Keep the fullscreen/orientation behavior tests.

### (c) Splash browser tests

**`splash-exit.test.js` / `splash-width.test.js`** fail with the real error:

```text
ReferenceError: document is not defined
test failed
```

These are Node test files that assume a browser DOM and have companion `splash-exit.test.html` / `splash-width.test.html` pages. They must be run in a browser/CDP runner, or skipped in the Node suite. Do not treat this as a product regression. Move them to the existing browser-smoke runner or guard them with an explicit browser check.

### (d) Remaining stale UI/layout tests

These assert old markup, copy, CSS values or render order and need updating only if the redesigned behavior is intended:

- `age-ratings` — old `renderMovie` shape.
- `android-signup-modal` — old `window.innerWidth`.
- `artwork-fallback` — service-worker cache version.
- `auth-flow` — old success SVG/markup.
- `home-hero-phone` — hero timer implementation.
- `mobile-search-player-chrome` — old blur CSS.
- `movie-action-layout` — old title render sequence.
- `onboarding` — old avatar border color.
- `profile-gate` — profile-gate redesign.
- `profile-settings` — settings redesign.
- `pwa-base-path` — old splash asset versions.
- `session-persistence` — repaired in this branch (see below).
- `settings-navigation`, `settings-sync`, `settings-ui` — old settings markup/versions.
- `title-navigation-intro` — old `openItem` slice/splash fields.
- `watchlist` — old empty-state copy.

---

## 4. Session-persistence harness repair

`Web/tests/session-persistence.test.js` sliced the session functions into a VM but omitted `restoreActiveProfileSelection`, which `clearSession()` calls. This produced a false failure (`ReferenceError: restoreActiveProfileSelection is not defined`) and meant the sign-out guard was not actually running.

Repair already prepared in this branch:

```js
restoreActiveProfileSelection(){},
```

Proof: `node --test Web/tests/session-persistence.test.js` → **8/8 pass** on unchanged production. The known-failing list was reduced from 38 to 37.

---

## 5. Suggested order

1. Fix `auth-security` CSP/hash and `local-server-security` asset check; run those two first on every change.
2. Repair `player-fullscreen` to inspect the actual iframe attributes.
3. Move or guard the two splash browser tests and capture their real browser error.
4. Replace version-pinned tests with the shared helper; delete only the eight redundant tests listed above.
5. Update remaining stale UI/layout tests in themed batches after the intended redesigns are frozen.
