// Data retention (stated in the client's Terms, client/src/views/TermsView.vue
// section 5, so change both together). A live room's state lives in its Durable
// Object; D1 keeps a room's history for 30 days and then this deletes it:
//
//   - messages and members rows 30 days after they were written, and
//   - a rooms row 30 days after the room ended, with anything still tied to it.
//
// A room that never recorded an end but can't still be open (not persistent,
// so its 24h alarm has long passed) counts as ended at creation. A persistent
// room's row stays while it's open; its messages and joins still age out.
//
// Run daily by the relay's cron (index.ts).

export const RETENTION_MS = 30 * 24 * 60 * 60 * 1000; // 30 days

const BATCH = 500;
// Room ids per IN (...) list: D1 caps a statement at 100 bound variables.
const ROOMS_PER_BATCH = 90;
// Safety stop so one cron run can't loop forever on a huge backlog; the next
// day's run carries on.
const MAX_ROUNDS = 1000;

// Chunked because D1 has no DELETE ... LIMIT.
async function deleteOlderThan(
  db: D1Database,
  table: "messages" | "members",
  column: "timestamp" | "created_at",
  cutoff: number,
): Promise<void> {
  for (let i = 0; i < MAX_ROUNDS; i++) {
    const res = await db
      .prepare(
        `DELETE FROM ${table} WHERE id IN (SELECT id FROM ${table} WHERE ${column} < ? LIMIT ${BATCH})`,
      )
      .bind(cutoff)
      .run();
    if ((res.meta?.changes ?? 0) < BATCH) break;
  }
}

async function deleteExpiredRooms(db: D1Database, cutoff: number): Promise<void> {
  for (let i = 0; i < MAX_ROUNDS; i++) {
    const { results } = await db
      .prepare(
        `SELECT id FROM rooms
          WHERE ended_at < ?
             OR (ended_at IS NULL AND persistent = 0 AND created_at < ?)
          LIMIT ${ROOMS_PER_BATCH}`,
      )
      .bind(cutoff, cutoff)
      .all<{ id: string }>();
    if (results.length === 0) break;
    const ids = results.map((r) => r.id);
    const list = ids.map(() => "?").join(",");
    // Children first, in one batch (a transaction), so a failure leaves no
    // orphaned messages or members behind a deleted room.
    await db.batch([
      db.prepare(`DELETE FROM messages WHERE room_id IN (${list})`).bind(...ids),
      db.prepare(`DELETE FROM members WHERE room_id IN (${list})`).bind(...ids),
      db.prepare(`DELETE FROM rooms WHERE id IN (${list})`).bind(...ids),
    ]);
    if (results.length < ROOMS_PER_BATCH) break;
  }
}

export async function purgeExpiredHistory(db: D1Database, now = Date.now()): Promise<void> {
  const cutoff = now - RETENTION_MS;
  await deleteExpiredRooms(db, cutoff);
  await deleteOlderThan(db, "messages", "timestamp", cutoff);
  await deleteOlderThan(db, "members", "created_at", cutoff);
}
