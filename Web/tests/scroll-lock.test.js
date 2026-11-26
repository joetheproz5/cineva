const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");
const vm = require("node:vm");

const app = fs.readFileSync(path.resolve(__dirname, "..", "app.js"), "utf8");
const css = fs.readFileSync(path.resolve(__dirname, "..", "ui.css"), "utf8");

test("root overflow does not turn body into a nested scroll container", () => {
  assert.match(css, /html \{ overflow-x: hidden; \}/);
  assert.match(css, /body \{ overflow-x: visible; \}/);
  assert.match(css, /@supports \(overflow: clip\) \{ html, body \{ overflow-x: clip; \} \}/);
});

test("page scroll locks are reference-counted instead of being overwritten", () => {
  assert.match(app, /const pageScrollLockOwners = new Set\(\)/);
  assert.match(app, /function lockPageScroll\(owner\)/);
  assert.match(app, /function unlockPageScroll\(owner\)/);
  assert.match(app, /pageScrollLockOwners\.add\(owner\)/);
  assert.match(app, /pageScrollLockOwners\.delete\(owner\)/);
  assert.doesNotMatch(app, /document\.(?:body|documentElement)\.style\.overflow\s*=\s*["']hidden["']/);
});

test("the scroll lock only restores page overflow after the last owner leaves", () => {
  const start = app.indexOf("const pageScrollLockOwners = new Set()");
  const end = app.indexOf("const playbackWatch =", start);
  assert.notEqual(start, -1);
  assert.notEqual(end, -1);
  const makeStyle = () => {
    const values = {};
    return {
      setProperty(name, value) { values[name] = String(value); },
      getPropertyValue(name) { return values[name] || ""; },
      removeProperty(name) { delete values[name]; },
      value(name) { return values[name] || ""; }
    };
  };
  const bodyStyle = makeStyle(), rootStyle = makeStyle();
  const context = {
    window:{ addEventListener() {} },
    document:{ body:{ style:bodyStyle }, documentElement:{ style:rootStyle }, querySelector() { return null; }, getElementById() { return null; } }
  };
  vm.createContext(context);
  vm.runInContext(`${app.slice(start, end)}
    var results = [];
    lockPageScroll("msearch");
    results.push(document.documentElement.style.value("overflow"));
    lockPageScroll("auth");
    unlockPageScroll("msearch");
    results.push(document.documentElement.style.value("overflow"));
    unlockPageScroll("auth");
    results.push(document.documentElement.style.value("overflow"));
    results.push(document.body.style.value("overflow"));
    lockPageScroll("auth");
    results.push(document.documentElement.style.value("overflow"));
    unlockPageScroll("auth");
    results.push(document.documentElement.style.value("overflow"));
    lockPageScroll("auth");
    repairPageScrollState();
    results.push(document.documentElement.style.value("overflow"));
    results.push(document.body.style.value("overflow"));
  `, context);
  assert.deepEqual([...context.results], ["hidden", "hidden", "", "", "hidden", "", "", ""]);
});

test("dialogs and mobile search release their lock on every exit path", () => {
  assert.match(app, /lockPageScroll\("msearch"\)/);
  assert.match(app, /lockPageScroll\("auth"\)/);
  assert.match(app, /unlockPageScroll\("auth"\)/);
  assert.match(app, /if \(state\.route !== "msearch"\) unlockPageScroll\("msearch"\)/);
  assert.match(app, /function closeAuthModal\(\)[\s\S]*?unlockPageScroll\("auth"\)/);
  assert.match(app, /function preparePageForRender\(\)/);
  assert.match(app, /function renderSeries\(\) \{\s*preparePageForRender\(\)/);
  assert.match(app, /function renderMovie\(\) \{\s*preparePageForRender\(\)/);
  assert.match(app, /setTimeout\(repairPageScrollState, 0\)/);
});

test("title overlays are closed and removed when a route renders", () => {
  const start = app.indexOf("function renderCurrentRoute()");
  assert.notEqual(start, -1);
  const routeStart = app.slice(start, start + 900);
  assert.match(routeStart, /preparePageForRender\(\)/);
  assert.match(app, /function preparePageForRender\(\) \{\s*closeTitleOverlays\(\);/);
  assert.match(app, /let activeSeasonMenu = null/);
  assert.match(app, /function closeSeasonMenu\(restoreFocus = false\)/);
  assert.match(app, /function closeTitleOverlays\(restoreFocus = false\)/);
  assert.match(app, /activeSeasonMenu = \{ layer, trigger \}/);
  assert.match(app, /layer\.remove\(\)/);
});
