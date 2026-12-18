# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## Project Overview

Hackbox is a real-time multiplayer game platform (think Jackbox): a **host** (a
third-party game, typically a Unity build, not in this repo) drives UI onto
**players'** phones and receives their interactions, all relayed in real time.

The platform runs **entirely on Cloudflare** — Durable Objects for real-time
sync, D1 for durable history, and several Workers. There is no always-on server
and (for the live path) no managed database.

> **History:** Hackbox was migrated off a Node/Express/Socket.io + Postgres
> service (on Render, at `app.hackbox.ca`) onto Cloudflare. That legacy service
> has since been **shut down** and its code removed from this repo — there is no
> backwards-compatible fallback transport any more. All work goes in the
> Cloudflare Workers below.

## Monorepo layout

| Dir | Worker | What it is |
| --- | --- | --- |
| `relay/` | `hackbox-relay` | The realtime core: a `Room` **Durable Object** (partyserver) holding live member state + a replay cache, and writing 30 days of history to D1. |
| `api/` | `hackbox-api` | A **Hono** Worker — the HTTP front door (`POST /api/rooms`, room existence probes). |
| `client/` | `hackbox-client` | The Vue 3 player SPA, served as a static-assets Worker. |
| `admin/` | `hackbox-admin` | A Nuxt 3 admin dashboard (Access-protected) reading room/member history from D1 + live presence from the relay. |
| `db/` | — | The Cloudflare **D1** schema (`schema.sql`) — 30 days of room/member/message history. |
| `sdk/` | — | The public **JavaScript SDK** for hosts: `@hackbox/host` (core) + `@hackbox/react`, `@hackbox/vue`, `@hackbox/svelte` adapters. npm packages, not Workers. |
| `docs/` | — | The public docs site (VitePress, hackbox.ca/docs). Pages under `docs/content/`; the sidebar order is `docs/.vitepress/sections.mjs`. The build also writes plain-markdown copies for AI tools (`llms.txt`, `llms-full.txt`, a `.md` per page) via `docs/.vitepress/llms.mjs`; the single-file starter game is `docs/content/public/starter.html`. |

### Routing — apex path prefixes, not subdomains

All Workers are served under the apex `hackbox.ca` via path prefixes rather than
`api.`/`relay.` subdomains (subdomains get reset by some users' SNI-filtering
middleboxes; the apex is the durable fix). Order matters — more specific routes
win:

- `hackbox.ca/r/*` → relay (WS at the minimal `wss://hackbox.ca/r/<code>`)
- `hackbox.ca/api/*` → api (`POST /api/rooms`, `GET /api/rooms/:code`)
- `hackbox.ca/admin*` → admin (must stay behind **Cloudflare Access** — the Worker has no auth of its own)
- `hackbox.ca/docs*` → docs site
- `hackbox.ca` → client SPA (catch-all)

The relay and admin set `workers_dev = false` so their `*.workers.dev` URLs are
disabled; the relay's `/admin/*` surface is reachable **only** via service
bindings, never the public internet.

## The wire protocol (the public API)

Hosts are third-party integrations against a documented public API, so the
protocol is a hard contract — **don't break it casually.** Every WebSocket frame
is a JSON envelope `{ type, payload }` over raw WebSocket:

```
host   -> relay : member.update { to, data }, reload
relay  -> host  : state.host { members }, msg { from, event, message, timestamp }, change { ... }
member -> relay : msg { event, value }, change { event, value }
relay  -> member: state.member <MemberState>, reload, error { message }
```

- **Keepalive:** clients send a bare `ping` text frame every ~25s; the relay edge
  answers `pong` (it doesn't even wake the DO).
- **Terminal close:** a close code **≥ 4000** means "do not reconnect" (room
  gone/closed/expired, duplicate device); an `error` frame with a `message`
  precedes it. Codes < 4000 are transient — reconnect with backoff.
- **Identity** is by query param on connect: `userId === room.hostId` makes you
  the host (a shared secret); any other `userId` is a player.

The hackbox client SDK (`client/src/lib/sockets/hackboxSocket.ts`) maps this 1:1
onto a legacy socket.io-style surface (`emit(type, payload)` ⇄ `{ type, payload }`;
`on(type, cb)` ⇄ `cb(payload)`), so the rest of the client was unaffected by the
transport change. Unity hosts use the separate
[hackbox-unity](https://github.com/devanhurst/hackbox-unity) package.

## Architecture

### Relay (`relay/`) — the `Room` Durable Object

`relay/src/main.ts` is the `Room` DO (partyserver `Server`). It is otherwise a
**dumb message router**; its one stateful job is the **replay cache** — it
remembers the last `state.member` addressed to each member and replays it on
(re)connect (what the legacy `members.state` Postgres column did, now in DO
storage). Responsibilities:

- Host/member routing (`member.update`, `reload`, `msg`, `change`), the
  `state.host` roster, and targeted `state.member` delivery.
- One-connection-per-`userId` eviction; `online` is **derived** from live
  connections, never stored.
- Room settings (closed / twitchRequired / persistent) and a **24h self-destruct
  alarm**.
- Server-side **Twitch auth** (`relay/src/twitch.ts`, reads `env.TWITCH_CLIENT_ID`).
  `TWITCH_CLIENT_ID` is a **public** identifier (the Twitch app id, also exposed
  in the browser), so it lives as a plaintext **`[vars]` entry in
  `relay/wrangler.toml`** — *not* a `wrangler secret` or a dashboard variable.
  This is deliberate: `wrangler deploy` makes the Worker's vars exactly match
  `wrangler.toml` (`keep_vars` defaults to `false`), so a value set only in the
  dashboard gets wiped on the next deploy (which once silently broke every
  `twitchRequired` room). Keep it in `[vars]` and never re-add it as a dashboard
  var/secret. It must match the client's Twitch app (`VITE_TWITCH_CLIENT_ID`) or
  token validation 401s. Tests blank it via `relay/vitest.config.ts` to stay
  offline.
- **D1 history writes** (best-effort): a `rooms` row on creation, `ended_at` on
  expiry, a `members` row on each user's first join, and the room's durable
  rollup (`player_inputs`, `first_/last_activity_at` on each message-log flush
  in `relay/src/messageLog.ts`; `peak_online` on each new high of players
  online at once, also kept in DO storage as `peak`).
- **Retention** (`relay/src/retention.ts`, run by the daily cron): D1 keeps
  history for **30 days**, then deletes it — a room's row, members and
  messages 30 days after the room ends, and any `messages`/`members` row 30
  days after it was written. Nothing is kept longer. The window is stated in
  the client's Terms (`client/src/views/TermsView.vue`, section 5), so change
  both together. Long-term metrics live in Analytics Engine instead (below).
- **Usage counters** (`relay/src/metrics.ts`): one Workers **Analytics
  Engine** data point per room created, first join, room ended, and
  message-log flush of player inputs, written to the `hackbox_metrics`
  dataset (`METRICS` binding, production only — Previews and tests leave it
  out, so the code treats it as optional). **No identifiers** (room code,
  user id, name, Twitch data): the Terms promise only counts that can't
  identify anyone. Layout: `index1`/`blob1` = event, `blob2` = dimension,
  `double1` = count, `double2` = measure. Analytics Engine keeps it 3 months.

Other files: `relay/src/index.ts` (Worker entry — routes `/r/<code>` and
`/admin/room/<code>` by hand via `getServerByName`), `relay/src/roomState.ts`
(`MemberState`, `defaultMemberState`, `sanitizeState`).

Storage layout (DO): `settings` (room metadata — a room "exists" iff present)
and `m:${userId}` (per-member replay record). **Note:** the old `Registry` DO
was superseded by D1 history and has been **removed** (deleted via the `v3` DO
migration in `relay/wrangler.toml`). The `v1`/`v2` migration tags stay as
applied history — Cloudflare tracks migrations by tag, so past entries can't be
deleted.

### API (`api/`) — the HTTP front door

`api/src/index.ts` is a Hono app with `basePath("/api")`:

- `POST /api/rooms` `{ hostId, twitchRequired? }` → `{ ok, roomCode }`. Allocates
  a code by generating one (redrawing any that contain a fragment from `api/src/roomCodeBlocklist.ts`) and asking the relay DO to `init`; a `409` means the
  code is taken, so it retries (up to 8 attempts). **No shared registry, no D1
  for allocation** — the DO's own existence is the source of truth.
- `GET /api/rooms/:roomCode` → `{ exists, twitchRequired }` (closed rooms are
  hidden from non-members).
- `GET /api/healthcheck` → `{ ok: true }`.

It reaches the relay over a **service binding** (`RELAY`), not the public
internet (`api/src/relay.ts`: `RelayClient`, `generateRoomCode`).

### Client (`client/`) — the Vue player SPA

Vue 3 + Composition API + TypeScript + Vite. Unchanged from the pre-migration
player client except the transport. Key files:

- `src/lib/sockets/hackboxSocket.ts` — `createHackboxSocket(...)`, the
  `partysocket` wrapper that speaks the `{ type, payload }` envelope and exposes
  the `on`/`off`/`emit`/`close` surface (plus the 25s keepalive and ≥4000
  fatal-close handling).
- `src/lib/sockets/playerSocket.ts` — the reactive player connection, built on
  `createHackboxSocket`. Receives `state.member` and drives the UI.
- `src/lib/getRoom.ts` — the room existence probe against `GET /api/rooms/:code`
  (the relay is the only backend; there is no fallback probe).
- `src/config/index.ts` — `apiUrl`, `relayHost` (default to the current origin in
  prod; `VITE_*` env vars override).
- `src/views/PlayerView.vue` — the **dynamic component renderer**: reads
  `state.ui.main.components` and renders each by its `type` field.
- `src/components/` + `src/components/index.ts` — the player UI components
  (`ButtonComponent.vue`, `TextComponent.vue`, `Choices/`, `Sort/`, etc.).
- `src/types.ts` — `PlayerState`, `ThemeState`, `UiState`. No Vuex/Pinia; state
  is Vue's `reactive()`.

**Prerendering:** the lobby (`/`) is prerendered at build time so it paints before
any JS loads. `npm run build-only` runs the client build, an SSR build of
`src/entry-server.ts`, then `scripts/prerender.mjs`, which writes the rendered
lobby to `dist/index.html` and the empty SPA shell to `dist/200.html`.
`worker/index.js` serves `/200` for every unmatched path (wrangler uses
`not_found_handling = "none"`, since the SPA mode would serve the lobby HTML for
`/play`). The lobby hydrates, so its setup must not read browser-only state
(`localStorage`, `route.query`, `window`) — do that in `onMounted`. The same
goes for `App.vue` and anything the lobby imports (`src/config` guards `window`).

### Admin (`admin/`) — the monitor dashboard

Nuxt 3 SPA (`ssr: false`), deployed as a Cloudflare Worker via the Nitro
`cloudflare_module` preset, served under the `/admin` base path. The Nitro server
routes live in `admin/server/api/*`:

- `stats.get.ts` — the **overview** aggregates (`server/utils/stats.ts`): rooms
  created per hour/day split by players who joined (none / 1 / 2+), rooms in
  play, player inputs and joins per bucket, a players-per-room histogram, end
  reasons, the biggest rooms. Buckets fall on the viewer's local boundaries
  (the client sends `getTimezoneOffset()`); hourly is capped at 7 days, daily
  at 400, and weekly buckets (from 30 days up to "all time") start on Monday.
  Per-room activity comes from the `rooms` rollup columns, so it isn't bound
  by message retention.
- `metrics.get.ts` — the overview's **Usage · last 90 days** section
  (`server/utils/metrics.ts`, `app/components/UsageCounters.vue`): the
  relay's Analytics Engine counters, read through the **Analytics SQL
  binding** (`ANALYTICS_SQL`, `[analytics]` in `admin/wrangler.toml`; no API
  token). Hourly rows are bucketed into the viewer's local days in JS. The
  binding is production-only and remote-only, so `nuxt dev` reads
  `admin/wrangler.dev.toml` (DB + RELAY, no `[analytics]`; keep the two in
  step) and the section says the counters are unavailable.
- `rooms.get.ts` — the room **listing** (D1, newest first, 50 per page with a
  `before`/`beforeId` cursor), filterable by status, code, players
  (`with`/`multi`/`empty`) and a `from`/`to` created-at window (the overview's
  bars link here). Per-room player and input counts come from grouped D1
  queries; live presence only for open rooms.
- `room/[id].get.ts` — a room's detail (roster); `room/[id]/live.get.ts` — its
  live presence; `room/[id]/summary.get.ts` — what happened
  (`server/utils/roomSummary.ts`: per-player inputs, events, activity over
  time); `room/[id]/messages.get.ts` — the activity log (filterable by type,
  player and event).
- `revive.post.ts` / `delete.post.ts` / `settings.post.ts` — import-existing /
  delete / edit rooms (via the relay service binding).

Pages: `/` overview, `/rooms` listing, `/rooms/:id` detail (timeline, summary,
players, events, activity log). Charts are a dependency-free SVG
`app/components/BarChart.vue` (hover tooltips, table view).

Data sources: **D1** (`DB` binding) for the durable listing and all history
stats, the **relay** (`RELAY` service binding) for live presence and the live
tail of the activity log (`/admin/room/<code>`). Message-based numbers
(per-bucket inputs, a room's activity log and summary) only cover the relay's
30-day retention, which also deletes ended rooms and their members, so the
overview's ranges stop at 30 days (plus "all", which reaches further only for
a persistent room that is still open); the 90-day usage counters come from
Analytics Engine (`ANALYTICS_SQL`). Shared helpers in `admin/server/utils/`.
`nitro-cloudflare-dev` wires the `DB` and `RELAY` bindings into `nuxt dev`
from `admin/wrangler.dev.toml`.

### SDK (`sdk/`) — the JavaScript host library

npm packages for third-party hosts written in JS/TS, built on the wire protocol
above (so a protocol change is an SDK change too). Not deployed; published to
npm.

- `sdk/host` — `@hackbox/host`, **zero runtime dependencies**. `createRoom()` /
  `connectRoom()` → a `Room`: its own transport (`src/transport.ts`: envelope,
  25s keepalive, backoff reconnect, ≥4000 terminal close → typed
  `HackboxError`), roster diffing into `join`/`leave`/`return`/`rename`,
  `show()` which composes complete screens from room-wide `defaults`
  (`src/screen.ts`; state is a full replacement), component builders, and
  `collect()` for rounds. `@hackbox/host/testing` exports `FakeRelay`, an
  in-memory api + relay with simulated players.
- Reactive values (`room.status`, `room.players`, `room.error`) are
  `Readable`s: `get()` (stable identity until changed, for
  `useSyncExternalStore`), `listen()`, and `subscribe()` (the Svelte store
  contract). Adapters are thin wrappers over these — keep logic in the core.
- **Framework safety rules:** no side effects at import (SSR); rooms are only
  created client-side (effect / `onMounted` / store start in the browser);
  `createRoom({ key })` dedupes via a `globalThis` registry (StrictMode,
  HMR); `room.acquire()` ref-counts the connection with a short linger so a
  release + re-acquire keeps one socket; `Room` sets `__v_skip` so Vue never
  proxies it.
- Each package builds with `tsc` (`npm run sdk:build` from the root, core
  first). The adapters' `tsconfig.json` `paths` and `vitest.config.ts`
  aliases point `@hackbox/host` at the core's `src/`, so type-check and tests
  don't need a build.
- **Consumers in this repo:** the docs playground (`docs/components/DeviceConnection.vue`)
  is built on `@hackbox/host` + `@hackbox/vue`, through their built `dist/`
  like a real npm consumer; the docs `dev` and `build` scripts run
  `build:sdk` first. User docs live in `docs/content/javascript-sdk/`, so
  keep them in step with the API. The Unity SDK has its own docs in
  `docs/content/unity-sdk/`, written against the
  [hackbox-unity](https://github.com/devanhurst/hackbox-unity) package (a separate repo),
  so a change to the wire protocol means checking those pages too.
- **Releasing is staged:** every merge to `main` that changes what the
  packages ship runs `.github/workflows/release-sdk.yml`, which **stages** all
  four at one new version (`npm stage publish`, via npm **trusted publishing**:
  OIDC, no token or secret) and tags it `sdk-v<v>`. Nothing is public until a
  maintainer approves each package on npm with 2FA. The version defaults to
  the next patch after the newest on npm or in the `sdk-v*` tags
  (`scripts/sdk-release-version.mjs`) and is **not committed back**, so the
  repo's `package.json` version is a floor. For a minor, major or prerelease,
  run `npm run sdk:version -- <v>` in the PR. Details in `sdk/README.md`.

### Database (`db/`) — Cloudflare D1

A single D1 database, `hackbox`, holding **30 days of room + member history only**
— live gameplay state stays in the relay's DOs. Schema in `db/schema.sql`:

- `rooms` — one row per room **instance**. Codes are recycled, so `id` (a UUID)
  is the primary key, **not** `code`. Deleted 30 days after the room ends; a room's end is
  recorded via `ended_at` + `end_reason` (`expired` | `closed` | `migrated`).
  Each row also carries a nullable activity rollup (`player_inputs`,
  `first_activity_at`, `last_activity_at`, `peak_online`; NULL = unknown, for
  rooms from before it existed) — the long-term "was it played" record.
- `members` — one row per (room instance, user) on first join (reconnects don't
  add rows); references `rooms.id` via `room_id`.
- `messages` — the relay's batched activity log.

All three are purged on the 30-day schedule above (`relay/src/retention.ts`).

Changes to existing tables go in `db/migrations/` (numbered, applied once by
hand; `schema.sql` is the full current shape for a fresh database).

Written by the **relay**, read by the **admin** — both bind `DB` in their
`wrangler.toml`. See `db/README.md` for the full rationale. D1 caps **100 bound
variables per statement**, so chunk
any `IN (...)` over a variable-length list (see `fetchRoomCounts` in
`admin/server/utils/rooms.ts`).

## Development Commands

### Tooling

The repo is an **npm workspaces** monorepo: one root `package-lock.json`
installs every Worker (`npm ci` at the root). Run one workspace's script with
`npm -w hackbox-<dir> run <script>` or from inside its directory.

Lint/format are at the **repo root** (oxlint + oxfmt), enforced in CI (`fmt:check`; there is no
git hook):

```bash
npm run lint        # oxlint --type-aware
npm run lint:fix    # oxlint --fix
npm run fmt         # oxfmt
npm run fmt:check   # oxfmt --check
```

### Running services

The root `npm run dev` runs **client (9001) and docs (9002)** concurrently — it
does **not** start the relay/api/admin Workers. Run those individually with
`wrangler dev`:

```bash
# from the repo root
npm run dev            # client + docs (see caveat above)

# Cloudflare Workers — run each in its own dir
cd relay && npm run dev   # wrangler dev — Room DO (partyserver, :1999)
cd api   && npm run dev   # wrangler dev — Hono API (:8787)
cd admin && npm run dev   # nuxt dev (:9003), DB + RELAY bindings via nitro-cloudflare-dev
cd client && npm run dev  # vite (:9001)
cd docs  && npm run dev   # vitepress dev (:9002)
```

Each Worker dir has `npm run type-check` (`tsc --noEmit`, or `nuxt typecheck` /
`vue-tsc` for admin/client) and `npm run deploy` (`wrangler deploy`; for
admin/client/docs the build runs from the `[build]` block in `wrangler.toml`).

### Deployment and Previews (Workers Builds)

Each Worker is its own Workers Builds project pointed at this repo, all
configured the same way:

| Setting | Value |
| --- | --- |
| Root directory | `/` (the single root lockfile lives there) |
| Build command | empty — admin/client/docs build from `[build]` in `wrangler.toml` |
| Deploy command (`main`) | `npx wrangler deploy -c <dir>/wrangler.toml` |
| Preview command (other branches) | `npx wrangler preview -c <dir>/wrangler.toml` |
| Build watch paths | everything (see below) |

`[build]` runs from the invocation directory (the repo root) while paths in the
config resolve relative to the config file, so each build command targets its
workspace with `npm -w`. The admin's `-c` also matters: without it wrangler
would read the config Nitro generates under `admin/.output` instead.

Every non-`main` push builds a [Worker
Preview](https://developers.cloudflare.com/workers/previews/) of every Worker,
at `<branch>-<worker>.<subdomain>.workers.dev`. A branch's Previews find each
other by swapping the worker segment of their own hostname:

- **client** → api and relay (`client/src/config/index.ts`). A client opened
  from a deployment URL (an 8-hex id instead of the branch) has no sibling and
  uses `hackbox.ca`.
- **docs** → api, relay and client, for the live demo
  (`docs/components/DeviceConnection.vue`), with the same deployment-URL
  fallback to `hackbox.ca`.
- **api** and **admin** → relay. A Preview's service bindings always reach the
  bound Worker's *production* deployment, so Previews have no `RELAY` binding
  and call their branch's relay Preview over HTTPS (`api/src/relay.ts`,
  `admin/server/utils/previewRelay.ts`).

That is why watch paths must not be narrowed per Worker: a branch whose push
skipped one Worker's build has no Preview of it for the others to find.

Previews inherit no production vars or bindings, so each `wrangler.toml`
restates them in a `previews` block (`ENVIRONMENT = "preview"`, plus the
relay's DO binding and `TWITCH_CLIENT_ID`). Each relay Preview gets its own
Durable Object namespace; Previews share the production `hackbox` D1 database.

A Preview's `workers.dev` URL is public, so two things that production gets
from routing need explicit guards:

- The relay's `/admin/*` routes require `x-hackbox-admin: <ADMIN_SECRET>` in a
  Preview and refuse when no secret is set (`relay/src/index.ts`). Set the same
  value on both Workers' Previews base config:
  `npx wrangler preview base-config secret put ADMIN_SECRET -c relay/wrangler.toml`
  and `-c admin/wrangler.toml`. Base secrets reach only Previews created
  afterwards; an existing branch needs `npx wrangler preview secret put
  ADMIN_SECRET --name <branch>` on each.
- The admin is not behind Cloudflare Access on `workers.dev`, and reads the
  production database. Its server routes refuse every request in a Preview
  until an Access application covers its Preview URLs and
  `PREVIEW_ACCESS_PROTECTED` is set to `"true"` in `admin/wrangler.toml`
  (`admin/server/middleware/previewAccess.ts`).

### Tests

Every project has a Vitest suite (`npm -w hackbox-<dir> test`, `cd <dir> && npm test`, or `npm run test:watch`).
The two Workers (`relay/`, `api/`) run via **`@cloudflare/vitest-pool-workers`** —
tests execute *inside* `workerd` (config: each Worker's `vitest.config.ts`);
`client/` runs in **jsdom** with `@vue/test-utils`; `admin/` runs in plain
**node** (its server utils are pure functions over mocked `db`/`env`).

- **`relay/`** — bindings are the real runtime objects (the `Room` Durable Object
  + the D1 `DB`, wired from `wrangler.toml`; storage is isolated + rolled back per
  test). Covers the pure state helpers (`relay/test/roomState.test.ts`) and the
  **wire-protocol contract** end-to-end over a real WebSocket against the `Room`
  DO (`relay/test/protocol.test.ts`: handshake rejection + terminal close codes,
  the `state.host` roster, full-replacement `member.update`, the replay cache,
  one-connection-per-user eviction, and the D1 room rollup). Since the protocol is a hard public contract
  with third-party hosts, **add a protocol test when you touch routing or the
  envelope shape.** Gotcha: isolated storage rolls back DO *storage* between
  tests, but the in-memory `Room` singleton keeps its cached `settings`, so the
  protocol tests use a fresh room code per test.
- **`api/`** — the only binding is the `RELAY` service binding; tests inject a
  mock relay via `app.request(..., env)` rather than a live relay Worker (the
  config stubs `RELAY` so `workerd` starts). Covers `generateRoomCode` +
  `RelayClient` (`api/test/relay.test.ts`) and the routes
  (`api/test/routes.test.ts`: the 8-attempt code-allocation retry loop, the 503
  give-up, and closed-room visibility rules).
- **`client/`** — the SDK envelope contract is the priority: `hackboxSocket.ts`
  is tested with `partysocket` mocked (`client/test/hackboxSocket.test.ts`:
  `emit`/`on` ⇄ `{ type, payload }`, pong/garbage filtering, fatal-close ≥4000 →
  terminal `disconnect` + no reconnect, the 25s keepalive). Also the pure
  state/prop helpers (`helpers.test.ts`, `stateHelpers.test.ts`) and the
  component→socket emit contract (`ButtonComponent.test.ts` — a press emits a
  `msg` envelope). Tests live in `client/test/` (a sibling of `src/`), so
  `vue-tsc` type-check doesn't include them.

- **`admin/`** — the D1/relay helpers in `server/utils/rooms.ts`
  (`admin/test/rooms.test.ts`): the **`fetchRoomCounts` chunking** under the
  90-bound-variable D1 cap (the documented correctness risk), the row/metadata
  mappers, `fetchMessageHistory` DESC→ascending ordering, payload parsing and
  filters, and
  the relay-overlay presence merge (`overlayPresence` / `fetchLiveMessages`) with
  its unreachable-relay fallbacks. `stats.test.ts` covers the bucket window +
  timezone math and the overview rollups; `roomSummary.test.ts` the per-room
  summary. Plain functions over a mock `db`/`env`, so no
  Nuxt runtime is needed — but `npm test` does need `.nuxt/tsconfig` (from the
  `postinstall` `nuxt prepare`) for the transform to resolve types.

- **`sdk/`** — `sdk/host` runs in node against `FakeRelay` (`test/room.test.ts`)
  plus a hand-driven socket for the transport rules (`test/transport.test.ts`).
  The adapters test StrictMode (one room, one socket), SSR (no network,
  idle snapshot) and room switching (`react/` + `vue/` in jsdom, `svelte/` in
  node via `svelte/store`).

`.github/workflows/ci.yml` runs `fmt:check` + each project's type-check and tests
(and a docs site build) on every push/PR.

### D1 schema

```bash
# from the repo root, with wrangler authenticated
npx wrangler d1 execute hackbox --remote --file=db/schema.sql
```

## Member state & components

When a host sends a player UI, it sets that player's **member state** — a single
object with three top-level keys, each optional (omitted keys fall back to
defaults):

```json
{
  "theme": { "header": {}, "main": {} },
  "ui": { "header": { "text": "Round 1" }, "main": { "align": "start", "components": [] } },
  "presets": {}
}
```

::important:: **State is a full replacement.** Every `member.update` replaces the
target's entire state — the `data` is merged onto a blank default canvas, not
onto the player's current screen. Always send the complete screen. This is also
why the relay can cache + replay each player's last state verbatim on reconnect.

`ui.main.components` is an ordered list of `{ "type": <ComponentName>, "props": {} }`.
`PlayerView.vue` renders each by `type`. The full component catalog and protocol
are documented in `docs/content/` (the public docs).

### Adding a new player component

1. Create the component in `client/src/components/` (receives a `custom`/props
   object from the server state).
2. Export it from `client/src/components/index.ts`.
3. Emit socket events for user interactions via the injected socket
   (`inject("socket")`) — `msg` on submit, `change` while editing.
4. The host receives those as `msg` / `change` envelopes from the relay.
5. Document the component in `docs/content/components/`.

### Updating member state from a host

```jsonc
// host -> relay
{ "type": "member.update", "payload": { "to": "<userId | userId[]>", "data": {} } }
```

The relay (`relay/src/main.ts`) routes it to the target connection(s) and updates
the replay cache.
