# Database (Cloudflare D1)

hackbox keeps a single database in **Cloudflare D1**, `hackbox`, holding **30
days of room history**. Live gameplay state does *not* live here — it stays in
the relay's `Room` Durable Objects. D1 is the record of which rooms existed,
who joined them and what was sent (the jparty split: live state in DOs,
history in D1).

- **Retention:** the relay's daily cron (`relay/src/retention.ts`) deletes a
  room's row, members and messages 30 days after the room ends, and any
  `messages` or `members` row 30 days after it was written (so a persistent
  room that stays open still ages out). Nothing is kept longer. The client's
  Terms of Service state this window, so change both together. Long-term
  metrics (rooms created, players joined) are anonymous counters in Workers
  Analytics Engine (`relay/src/metrics.ts`), not this database.

- **Schema:** [`schema.sql`](./schema.sql) — `rooms`, `members`, and the
  relay's batched `messages` log.
- **Activity rollup:** each `rooms` row carries a small rollup —
  `player_inputs`, `first_activity_at`, `last_activity_at` (updated with each
  message flush) and `peak_online` (the most players online at once). NULL
  means unknown: rooms from before the rollup existed.
- **Bindings (`DB`):** the **relay** Worker writes it (a `rooms` row per room on
  creation + `ended_at` on expiry; a `members` row on each user's first join),
  the **admin** Worker reads it (the room listing, activity log and overview
  stats). Both bind the same
  database in their `wrangler.toml`.
- **Key shape:** one `rooms` row per room *instance*. 4-character codes are
  recycled over time, so `id` (a UUID) is the primary key, not `code`. A room's
  end is recorded via `ended_at` + `end_reason`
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
```

Apply a migration before deploying the relay that writes its columns (the
writes are best-effort, so they'd just fail until then).

The relay's history writes are best-effort, so the relay won't break if the
schema isn't applied yet — rooms just won't be recorded until the table exists.
