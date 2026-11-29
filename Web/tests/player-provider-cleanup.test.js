const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");

const root = path.resolve(__dirname, "..", "..");
const files = [
  "Web/app.js",
  "Web/player-security.js",
  "Web/index.html",
  "Web/service-worker.js",
  "Web/qa/age-ratings.cjs",
  "CompanionExtension/manifest.json",
  "CompanionExtension/background.js",
  "CompanionExtension/rules/popup-navigation.json"
];

test("removed provider host strings are absent from app, shell, and extension allowlists", () => {
  for (const file of files) {
    const content = fs.readFileSync(path.join(root, file), "utf8");
    for (const host of ["multiembed.mov", "vidsrc.sbs", "2embed.online"]) {
      assert.equal(content.includes(host), false, `${host} remains in ${file}`);
    }
  }
  const security = fs.readFileSync(path.join(root, "Web/player-security.js"), "utf8");
  assert.match(security, /cinesrc: "https:\/\/cinesrc\.st"/);
  assert.match(security, /vidfast: "https:\/\/vidfast\.vc"/);
});

test("CSP still allows https player frames without a policy change", () => {
  const index = fs.readFileSync(path.join(root, "Web/index.html"), "utf8");
  assert.match(index, /frame-src https:/);
});
