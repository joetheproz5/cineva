const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");

const root = path.resolve(__dirname, "..");
const manifest = JSON.parse(fs.readFileSync(path.join(root, "manifest.json"), "utf8"));
const rules = JSON.parse(fs.readFileSync(path.join(root, "rules", "popup-navigation.json"), "utf8"));
const background = fs.readFileSync(path.join(root, "background.js"), "utf8");

test("popup guard has scoped MV3 permissions and a static navigation rule", () => {
  assert.equal(manifest.manifest_version, 3);
  assert.deepEqual(manifest.permissions.sort(), ["declarativeNetRequest", "storage", "tabs", "webNavigation"].sort());
  assert.equal(manifest.host_permissions.includes("<all_urls>"), false);
  assert.equal(rules.length, 1);
  assert.equal(rules[0].action.type, "block");
  assert.deepEqual(rules[0].condition.resourceTypes, ["main_frame"]);
  assert.deepEqual(rules[0].condition.initiatorDomains.sort(), ["vidking.net", "vidlink.pro"]);
  const retainedMatches = ["https://vidlink.pro/*", "https://*.vidlink.pro/*", "https://www.vidking.net/*", "https://*.vidking.net/*"];
  assert.deepEqual(manifest.host_permissions.slice(1), retainedMatches);
  for (const script of manifest.content_scripts) assert.deepEqual(script.matches, retainedMatches);
  assert.match(background, /PROVIDER_HOSTS = new Set\(\["vidlink\.pro", "vidking\.net"\]\)/);
  for (const removedHost of ["vidsrc.sbs", "2embed.online", "multiembed.mov"]) {
    assert.equal(manifest.host_permissions.some(permission => permission.includes(removedHost)), false);
    assert.equal(manifest.content_scripts.some(script => script.matches.some(match => match.includes(removedHost))), false);
    assert.equal(background.includes(removedHost), false);
    assert.equal(JSON.stringify(rules).includes(removedHost), false);
  }
});
