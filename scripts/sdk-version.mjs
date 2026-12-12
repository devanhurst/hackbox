#!/usr/bin/env node
// Set one version on every SDK package, and point the adapters at the matching
// @hackbox/host, then refresh the lockfile. The SDK packages always release
// together at the same version (see .github/workflows/release-sdk.yml).
//
// You only need this for a minor, major or prerelease: every merge to main
// that changes the SDK stages the next patch on its own.
//
//   npm run sdk:version -- 0.2.0
//
// The release workflow also runs it with --no-lockfile, to stamp the computed
// version onto the packages before publishing.

import { execFileSync } from "node:child_process";
import { readFileSync, writeFileSync } from "node:fs";

const PACKAGES = ["host", "react", "vue", "svelte"];
const args = process.argv.slice(2);
const updateLockfile = !args.includes("--no-lockfile");
const version = args.find((a) => !a.startsWith("--"));

if (!version || !/^\d+\.\d+\.\d+(-[0-9A-Za-z.-]+)?$/.test(version)) {
  console.error("Usage: npm run sdk:version -- <version>   (e.g. 0.2.0 or 0.2.0-beta.1)");
  process.exit(1);
}

for (const name of PACKAGES) {
  const path = new URL(`../sdk/${name}/package.json`, import.meta.url);
  const pkg = JSON.parse(readFileSync(path, "utf8"));
  pkg.version = version;
  if (pkg.dependencies?.["@hackbox/host"]) pkg.dependencies["@hackbox/host"] = `^${version}`;
  writeFileSync(path, `${JSON.stringify(pkg, null, 2)}\n`);
  console.log(`@hackbox/${name} -> ${version}`);
}

if (updateLockfile) {
  execFileSync(
    "npm",
    ["install", "--package-lock-only", "--ignore-scripts", "--no-audit", "--no-fund"],
    { stdio: "inherit" },
  );
  console.log(
    "\nNext: commit and merge to main. The release workflow stages it on npm for approval.",
  );
}
