import { type RoomRow, fetchLivePresence, fetchRoomCounts, mapRow } from "../utils/rooms";

const PAGE_SIZE = 50;

// Query params:
//   status  — "active" (default; ended_at IS NULL), "ended", or "all"
//   code    — case-insensitive substring match on the room code
//   players — "any" (default), "with" (≥1 player ever joined), "multi" (≥2), "empty" (none)
//   from/to — created_at window, unix ms (to is exclusive); the overview's
//             chart bars link here
//   before  — paging cursor: created_at of the last room on the previous page
//             (ties broken by id via `beforeId`)
export default defineEventHandler(async (event) => {
  const env = getEnv(event);

  const query = getQuery(event);
  const status = query.status === "ended" || query.status === "all" ? query.status : "active";
  const code = typeof query.code === "string" ? query.code.trim() : "";
  const players =
    query.players === "with" || query.players === "multi" || query.players === "empty"
      ? query.players
      : "any";
  const num = (v: unknown) => {
    const n = Number(v);
    return v !== undefined && v !== "" && Number.isFinite(n) ? n : null;
  };
  const from = num(query.from);
  const to = num(query.to);
  const before = num(query.before);
  const beforeId = typeof query.beforeId === "string" ? query.beforeId : "";

  const conditions: string[] = [];
  const binds: unknown[] = [];
  if (status === "active") conditions.push("ended_at IS NULL");
  else if (status === "ended") conditions.push("ended_at IS NOT NULL");
  if (code) {
    // Escape LIKE wildcards in user input; codes are uppercase, LIKE is
    // case-insensitive for ASCII in SQLite but we uppercase to be explicit.
    const escaped = code.toUpperCase().replace(/[\\%_]/g, (c) => `\\${c}`);
    conditions.push("code LIKE ? ESCAPE '\\'");
    binds.push(`%${escaped}%`);
  }
  const memberCount = "(SELECT COUNT(*) FROM members m WHERE m.room_id = rooms.id)";
  if (players === "with")
    conditions.push(`EXISTS (SELECT 1 FROM members m WHERE m.room_id = rooms.id)`);
  else if (players === "empty")
    conditions.push(`NOT EXISTS (SELECT 1 FROM members m WHERE m.room_id = rooms.id)`);
  else if (players === "multi") conditions.push(`${memberCount} >= 2`);
  if (from != null) {
    conditions.push("created_at >= ?");
    binds.push(from);
  }
  if (to != null) {
    conditions.push("created_at < ?");
    binds.push(to);
  }
  if (before != null) {
    conditions.push("(created_at < ? OR (created_at = ? AND id < ?))");
    binds.push(before, before, beforeId);
  }
  const where = conditions.length ? `WHERE ${conditions.join(" AND ")}` : "";

  let results: RoomRow[];
  try {
    ({ results } = await env.DB.prepare(
      `SELECT * FROM rooms ${where} ORDER BY created_at DESC, id DESC LIMIT ?`,
    )
      .bind(...binds, PAGE_SIZE + 1)
      .all<RoomRow>());
  } catch (e) {
    // Most likely the schema hasn't been applied yet (db/schema.sql).
    setResponseStatus(event, 500);
    return { rooms: [], error: `D1 query failed: ${String(e)}` };
  }

  const hasMore = results.length > PAGE_SIZE;
  const page = results.slice(0, PAGE_SIZE);
  const counts = await fetchRoomCounts(
    env.DB,
    page.map((r) => r.id),
  );

  const rooms = await Promise.all(
    page.map(async (raw) => {
      const room = mapRow(raw);
      const c = counts.get(room.id) ?? { members: 0, playerMessages: 0, lastActivityAt: null };
      // Only open rooms have a DO worth asking; ended rooms are offline by definition.
      const presence =
        room.endedAt == null
          ? await fetchLivePresence(env, room.code)
          : { live: false, hasHost: false, expiresAt: null, onlineCount: 0, members: [] };
      return {
        ...room,
        live: presence.live,
        hasHost: presence.hasHost,
        expiresAt: presence.expiresAt,
        // The DO can know a member whose D1 join row hasn't landed (best-effort write).
        memberCount: Math.max(c.members, presence.members.length),
        onlineCount: presence.onlineCount,
        // The message log is purged after 90 days; the room's own rollup is
        // kept forever, but trails a live room by up to one flush. Take whichever
        // knows more.
        playerMessages: Math.max(c.playerMessages, room.playerInputs ?? 0),
        lastActivityAt: Math.max(c.lastActivityAt ?? 0, room.lastActivityAt ?? 0) || null,
      };
    }),
  );

  const last = page[page.length - 1];
  return {
    rooms,
    next: hasMore && last ? { before: last.created_at, beforeId: last.id } : null,
  };
});
