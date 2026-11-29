const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");
const assert = require("node:assert/strict");

const web = path.resolve(__dirname, "..");
const read = file => fs.readFileSync(path.join(web, file), "utf8");

function shellAssets() {
  const worker = read("service-worker.js");
  const assets = new Set();
  for (const name of ["SHELL", "SECURITY_SHELL", "PRIVACY_SHELL"]) {
    const block = worker.match(new RegExp(`const\\s+${name}\\s*=\\s*\\[([\\s\\S]*?)\\]\\s*;`));
    if (!block) throw new Error(`Missing ${name}`);
    for (const match of block[1].matchAll(/"([^"\n]+)"/g)) assets.add(match[1]);
  }
  return assets;
}

function indexReferences() {
  const index = read("index.html");
  const refs = [];
  for (const match of index.matchAll(/<link\b[^>]*\brel="stylesheet"[^>]*\bhref="([^"]+)"[^>]*>/gi)) refs.push(match[1]);
  for (const match of index.matchAll(/<script\b[^>]*\bsrc="([^"]+)"[^>]*>/gi)) refs.push(match[1]);
  return refs;
}

function assetPath(reference) {
  return decodeURIComponent(new URL(reference, "https://seven.invalid/").pathname.replace(/^\//, ""));
}

test("progress helpers load in dependency order and are precached in the shell", () => {
  const assets = shellAssets();
  const refs = indexReferences();
  const progressFiles = ["series-tracker.js", "progress-tools.js", "series-tracker-ui.js", "progress-ui.js", "app.js"];
  const positions = progressFiles.map(file => {
    const index = refs.findIndex(reference => assetPath(reference) === file);
    assert.notEqual(index, -1, `${file} must be referenced by index.html`);
    const reference = refs[index];
    assert.ok(fs.existsSync(path.join(web, assetPath(reference))), `${file} must exist`);
    assert.ok(assets.has(reference), `${file} must be precached by the service worker`);
    return index;
  });
  for (let i = 1; i < positions.length; i += 1) assert.ok(positions[i - 1] < positions[i], `${progressFiles[i - 1]} must load before ${progressFiles[i]}`);
});

test("check-shell's full asset rule still passes for every index reference", () => {
  const assets = shellAssets();
  const missing = [];
  for (const reference of indexReferences()) {
    const local = path.join(web, assetPath(reference));
    if (!fs.existsSync(local)) missing.push(`${reference} (file missing)`);
    if (!assets.has(reference)) missing.push(`${reference} (not precached)`);
  }
  assert.deepEqual(missing, []);
});

test("both production and local proxies mount the same batch handler; local server remains valid JS", () => {
  const repo = path.resolve(web, ".."), production = fs.readFileSync(path.join(repo, "functions/api/[[path]].js"), "utf8"), local = fs.readFileSync(path.join(repo, "Web/server.js"), "utf8");
  assert.match(production, /account\/progress\/batch.*handleProgressBatch/);
  assert.match(local, /import\("\.\.\/functions\/api\/\[\[path\]\]\.js"\)/);
  assert.match(local, /module\.onRequest/);
  assert.doesNotThrow(() => require("node:vm").createScript(local));
});

test("TMDB TV taxonomy types such as Scripted normalize to tv, not a third content type", () => {
  const source = fs.readFileSync(path.join(web, "app.js"), "utf8"), normalize = require("node:vm").runInNewContext(`(${source.match(/function normalize\(item, fallbackType\) \{[^\n]+/)[0]})`);
  assert.equal(normalize({ id:1396, name:"Breaking Bad", type:"Scripted" }, "tv").type, "tv");
  assert.equal(normalize({ id:1, name:"Talk show", type:"Talk Show" }, "tv").type, "tv");
  assert.equal(normalize({ id:1, title:"A movie" }, "movie").type, "movie");
  assert.equal(normalize({ id:1, name:"Series", type:"tv" }, "movie").type, "tv");
});
