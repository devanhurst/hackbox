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

Releases are automatic. Every merge to `main` that changes what the packages
ship (`src/`, `package.json`, a package README or the build config) runs
`.github/workflows/release-sdk.yml`, which type-checks, tests, builds and
publishes all four packages at one new version, with provenance, then tags the
commit `sdk-v<version>`. Changes to tests alone don't release.

**Versions.** By default each release is the next patch after the newest
version on npm (`scripts/sdk-release-version.mjs`). The version in the repo's
`package.json` files is a floor, not the current release: CI stamps the new
version onto the packages at publish time and doesn't commit it back, so check
npm or the `sdk-v*` tags for what's out.

For anything other than a patch, set the version in your PR:

```bash
npm run sdk:version -- 0.2.0
```

That sets every package's version, points the adapters at the matching
`@hackbox/host`, and refreshes the lockfile (use npm 11, as in CI). Once
merged, `0.2.0` is published, and later merges continue from `0.2.1`.

A prerelease (`0.2.0-beta.1`) publishes to the `next` dist-tag. Merges after
it publish nothing new until the version changes again (another beta, or the
release), because a prerelease is never auto-bumped.

**Re-running.** A version that's already on npm is skipped. If a release fails
part-way, run the workflow by hand ("Run workflow", untick "dry run"): it
publishes the current `main` as one new version for all four packages. With
"dry run" ticked it checks and packs without publishing.

**Auth.** The workflow publishes through npm
[trusted publishing](https://docs.npmjs.com/trusted-publishers) (GitHub's OIDC
identity), set up on npmjs.com for each package: repository
`devanhurst/hackbox`, workflow `release-sdk.yml`. No npm token is needed, and
none should be created: a token that bypasses 2FA is the risk trusted
publishing exists to remove. A new package added to the SDK would need its
first version published by hand (`npm publish -w <name> --provenance=false`)
before npm lets it trust the workflow.
