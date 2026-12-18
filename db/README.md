# Database (Cloudflare D1)

hackbox keeps a single durable database in **Cloudflare D1**, `hackbox`, holding
a **permanent summary of every room** plus **90 days of who joined and what was
sent**. Live gameplay state does *not* live
here — it stays in the relay's `Room` Durable Objects. D1 is only the durable
record of which rooms have existed and, for 90 days, who joined them (the jparty split: live
state in DOs, durable records in D1).

- **Schema:** [`schema.sql`](./schema.sql) — `rooms`, `members`, and the
  relay's batched `messages` log. The relay's daily cron purges `members` and
  `messages` rows older than 90 days (the window the client's Terms of Service
  state); `rooms` rows are kept forever and hold no player identities.
- **Long-term activity:** each `rooms` row carries a small rollup that outlives
  the message log — `player_inputs`, `message_count`, `first_activity_at`,
  `last_activity_at` (updated with each message flush), `player_count` (players
  who ever joined, updated on each first join) and `peak_online` (the most
  players online at once). NULL means unknown: rooms from before the rollup existed, or (for
  `peak_online`) before it was tracked.
- **Bindings (`DB`):** the **relay** Worker writes it (a `rooms` row per room on
  creation + `ended_at` on expiry; a `members` row on each user's first join),
  the **admin** Worker reads it (the room listing, activity log and overview
  stats). Both bind the same
  database in their `wrangler.toml`.
- **Key shape:** one `rooms` row per room *instance*. 4-character codes are
  recycled over time, so `id` (a UUID) is the primary key, not `code`. Rows are
  **never deleted** — a room's end is recorded via `ended_at` + `end_reason`
  (`expired` | `closed` | `migrated`). Each `members` row references its room
  instance via `room_id`.

## Apply / update the schema

```bash
# from the repo root, with wrangler authenticated to the account
npx wrangler d1 execute hackbox --remote --file=db/schema.sql
```

Every statement is `IF NOT EXISTS`, so re-running it on a live database only
adds what is missing (such as a new index or table). It can't add a column to
an existing table, so those changes are in [`migrations/`](./migrations), each
applied once, in order:

```bash
npx wrangler d1 execute hackbox --remote --file=db/migrations/0001_room_rollups.sql
npx wrangler d1 execute hackbox --remote --file=db/migrations/0002_room_counts.sql
```

Apply a migration before deploying the relay that writes its columns (the
writes are best-effort, so they'd just fail until then).

The relay's history writes are best-effort, so the relay won't break if the
schema isn't applied yet — rooms just won't be recorded until the table exists.
