#!/usr/bin/env node
// Print the version the next SDK release should publish, for
// .github/workflows/release-sdk.yml.
//
// The repo's version (sdk/host/package.json) is a floor, not the release
// number: every merge that changes the SDK publishes a new version, so
// committing each bump would mean CI pushing to main. Instead:
//
//   - If the repo version is newer than anything on npm, publish it. That is
//     how a minor, major or prerelease is cut: `npm run sdk:version -- 0.2.0`
//     in the PR.
//   - Otherwise bump the patch of the newest version on npm.
//
// "Newest on npm" is the highest `latest` across all four packages, so a
// release that failed half-way is finished at one new version for all four.
//
//   node scripts/sdk-release-version.mjs          # prints e.g. 0.1.4
//   node scripts/sdk-release-version.mjs 0.1.0 0.1.3   # repo, then npm versions (for testing)

import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";

const PACKAGES = ["host", "react", "vue", "svelte"];

function parse(v) {
  const m = /^(\d+)\.(\d+)\.(\d+)(?:-(.+))?$/.exec(v);
  if (!m) throw new Error(`Not a version: ${v}`);
  return { core: [Number(m[1]), Number(m[2]), Number(m[3])], pre: m[4] ?? null };
}

// Enough of semver ordering for our versions: compare major.minor.patch, then a
// prerelease sorts before its release, and prereleases compare as strings.
export function compare(a, b) {
  const x = parse(a);
  const y = parse(b);
  for (let i = 0; i < 3; i++) if (x.core[i] !== y.core[i]) return x.core[i] - y.core[i];
  if (x.pre === y.pre) return 0;
  if (x.pre === null) return 1;
  if (y.pre === null) return -1;
  return x.pre < y.pre ? -1 : 1;
}

export function nextVersion(repo, published) {
  const newest = published.reduce((a, b) => (compare(a, b) >= 0 ? a : b), "0.0.0");
  if (compare(repo, newest) > 0) return repo;
  const [major, minor, patch] = parse(newest).core;
  return `${major}.${minor}.${patch + 1}`;
}

function latestOnNpm(name) {
  try {
    return execFileSync("npm", ["view", name, "dist-tags.latest"], { encoding: "utf8" }).trim();
  } catch {
    return null; // never published
  }
}

const args = process.argv.slice(2);
if (args.length > 0) {
  console.log(nextVersion(args[0], args.slice(1)));
} else {
  const repo = JSON.parse(
    readFileSync(new URL("../sdk/host/package.json", import.meta.url), "utf8"),
  ).version;
  const published = PACKAGES.map((p) => latestOnNpm(`@hackbox/${p}`)).filter(Boolean);
  console.log(nextVersion(repo, published));
}
