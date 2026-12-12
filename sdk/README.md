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

The four packages always release together, at one version, from
`.github/workflows/release-sdk.yml`.

1. On a branch, run `npm run sdk:version -- <version>`. It sets every package's
   version, points the adapters at the matching `@hackbox/host`, and refreshes
   the lockfile (use npm 11, as in CI). Merge the branch to `main`.
2. Tag the merge commit and push the tag:

   ```bash
   git tag sdk-v<version> && git push origin sdk-v<version>
   ```

The workflow checks that the tag matches the versions and is on `main`, runs
the type-checks, tests and build, and publishes with provenance. A version
that's already on npm is skipped, so a failed release can be re-run.
Prereleases (`1.2.0-beta.1`) publish to the `next` dist-tag. Run the workflow
by hand ("Run workflow") for a dry run.

**First release (once).** npm can only trust a workflow for a package that
already exists, so the very first version of each package is published by
hand, from an up-to-date checkout of `main`, by an owner of the `hackbox`
organization on npmjs.com:

```bash
npm ci
npm run sdk:build
npm login
for p in host react vue svelte; do npm publish -w @hackbox/$p --provenance=false; done
```

`--provenance=false` is needed because provenance can only be generated in CI.
Publishing `host` first matters: the adapters depend on it. npm asks for your
2FA code as usual.

Then, on npmjs.com, open each of the four packages and add a
[trusted publisher](https://docs.npmjs.com/trusted-publishers) under
**Settings**: GitHub Actions, repository `devanhurst/hackbox`, workflow
`release-sdk.yml`. From then on the workflow publishes with GitHub's OIDC
identity. No npm token is needed, and none should be created: a token that
bypasses 2FA is the risk trusted publishing exists to remove.
