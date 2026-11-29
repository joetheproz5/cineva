#!/usr/bin/env node
/*
 * Dev-only gate for the remaining legacy test failures.
 * Fails when an unlisted test fails, or when a listed test starts passing.
 */
import fs from "node:fs";
import path from "node:path";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";

const web = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const knownPath = path.join(web, "tests", "known-failing.txt");
const known = new Set(
  fs.readFileSync(knownPath, "utf8")
    .split(/\r?\n/)
    .map(line => line.trim())
    .filter(line => line && !line.startsWith("#"))
);

const tests = fs.readdirSync(path.join(web, "tests"))
  .filter(name => name.endsWith(".test.js"))
  .map(name => path.join(web, "tests", name));

const run = spawnSync(process.execPath, ["--test", ...tests], {
  cwd: web,
  encoding: "utf8",
  maxBuffer: 32 * 1024 * 1024
});
if (run.error) {
  console.error(run.error.message);
  process.exit(1);
}

const output = `${run.stdout || ""}\n${run.stderr || ""}`;
const failures = new Set();
const passes = new Set();
for (const line of output.split(/\r?\n/)) {
  const match = line.match(/^\s*([✖✔])\s+(.+?)\s+\(\d+(?:\.\d+)?ms\)/);
  if (!match) continue;
  const name = match[2].replace(/^.*[\\/]([^\\/]+\.test\.js)$/, "$1").trim();
  if (match[1] === "✖") failures.add(name);
  else passes.add(name);
}

const newFailures = [...failures].filter(name => !known.has(name)).sort();
const nowPassing = [...known].filter(name => passes.has(name) || !failures.has(name)).sort();

console.log(`Known baseline: ${known.size}`);
console.log(`Current failures: ${failures.size}`);
if (newFailures.length) {
  console.error("New/unlisted failures:");
  for (const name of newFailures) console.error(`- ${name}`);
}
if (nowPassing.length) {
  console.error("Listed failures that now pass (shrink Web/tests/known-failing.txt):");
  for (const name of nowPassing) console.error(`- ${name}`);
}
if (newFailures.length || nowPassing.length) process.exit(1);
console.log("Only known failures remain.");
