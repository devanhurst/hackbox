# Hackbox JavaScript SDK

The npm packages for building Hackbox hosts in JavaScript and TypeScript.
User documentation: [hackbox.ca/docs/javascript-sdk](https://hackbox.ca/docs/javascript-sdk/getting-started).

| Package | |
| --- | --- |
| [`@hackbox/host`](./host) | The core: rooms, players, screens, rounds, and `FakeRelay` for tests. No dependencies. |
| [`@hackbox/react`](./react) | React hooks. |
| [`@hackbox/vue`](./vue) | Vue composables. |
| [`@hackbox/svelte`](./svelte) | Svelte stores. |

The docs playground (`docs/components/DeviceConnection.vue`) is built on
`@hackbox/host` and `@hackbox/vue`, and the docs build compiles them first.

## Developing

```bash
npm -w @hackbox/host test         # or -w @hackbox/react, @hackbox/vue, @hackbox/svelte
npm -w @hackbox/host run type-check
npm run sdk:build                  # build all four, core first
```

The adapters type-check and test against the core's source, so they don't
need a build.

## Releasing

Every merge to `main` that changes what the packages ship (`src/`,
`package.json`, a package README or the build config) runs
`.github/workflows/release-sdk.yml`. It type-checks, tests and builds, then
**stages** all four packages at one new version with `npm stage publish`, and
tags the commit `sdk-v<version>`. Changes to tests alone don't release.

**Approving a release.** A staged version isn't public until a maintainer
approves it, with 2FA. That's the point: the workflow can upload a release,
but only a person can ship it. The run's summary lists what's waiting.
Approve each package on npmjs.com (its staged versions), or from a terminal:

```bash
npm stage list @hackbox/host
npm stage approve <stage-id>
```

Approve `@hackbox/host` first, then the adapters, which depend on it. To drop
a staged release instead, `npm stage reject <stage-id>` each package; its
version number stays used.

**Versions.** By default each release is the next patch after the newest
version released or staged so far (`scripts/sdk-release-version.mjs` reads
npm and the `sdk-v*` tags, since a staged version isn't visible on npm yet).
The version in the repo's `package.json` files is a floor, not the current
release: CI stamps the new version onto the packages and doesn't commit it
back, so check npm or the `sdk-v*` tags for what's out.

For anything other than a patch, set the version in your PR:

```bash
npm run sdk:version -- 0.2.0
```

That sets every package's version, points the adapters at the matching
`@hackbox/host`, and refreshes the lockfile (use npm 11, as in CI). Once
merged, `0.2.0` is staged, and later merges continue from `0.2.1`.

A prerelease (`0.2.0-beta.1`) is staged for the `next` dist-tag. Merges after
it stage nothing new until the version changes again (another beta, or the
release), because a prerelease is never auto-bumped.

**Re-running.** "Run workflow" with "dry run" ticked checks and packs
without staging; unticked, it stages the current `main`. If a run fails
part-way, reject whatever it staged before running it again: a version can't
be staged twice.

**Auth.** The workflow uses npm
[trusted publishing](https://docs.npmjs.com/trusted-publishers) (GitHub's OIDC
identity), set up on npmjs.com for each package: repository
`devanhurst/hackbox`, workflow `release-sdk.yml`. Its **Allowed actions**
should stay at staging only, with "Allow npm publish" unticked. No npm token
is needed, and none should be created. A new package added to the SDK would
need its first version published by hand (`npm publish -w <name>
--provenance=false`) before npm lets it trust the workflow.
