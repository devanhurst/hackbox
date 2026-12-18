import type { D1Database } from "@cloudflare/workers-types";

// "What happened in this room": aggregates over the room's flushed message log
// in D1. A live room's last few frames (up to the relay's flush threshold) may
// not be in D1 yet, and persistent rooms open past the 30-day retention have lost older messages.

// Bucket widths for the activity chart, smallest first: the first that fits
// the room's span into MAX_BUCKETS wins.
const BUCKET_SIZES = [
  10_000,
  30_000,
  60_000,
  5 * 60_000,
  15 * 60_000,
  30 * 60_000,
  60 * 60_000,
  3 * 60 * 60_000,
  6 * 60 * 60_000,
  24 * 60 * 60_000,
];
const MAX_BUCKETS = 120;

export function pickBucketSize(spanMs: number): number {
  for (const s of BUCKET_SIZES) if (spanMs / s <= MAX_BUCKETS) return s;
  return BUCKET_SIZES[BUCKET_SIZES.length - 1]!;
}

export interface PlayerActivity {
  userId: string;
  msgs: number;
  changes: number;
  screens: number; // state.member frames the host sent this player
  firstActiveAt: number | null;
  lastActiveAt: number | null;
}

export interface RoomSummary {
  totals: {
    frames: number;
    playerMessages: number; // msg frames from players
    playerChanges: number; // change frames from players
    screens: number; // state.member frames from the host
    firstAt: number | null;
    lastAt: number | null;
  };
  players: PlayerActivity[];
  events: { event: string; type: string; count: number }[];
  chart: {
    start: number;
    size: number;
    fromPlayers: number[];
    fromHost: number[];
  } | null;
}

interface TypeRow {
  direction: string;
  type: string;
  n: number;
  first_ts: number;
  last_ts: number;
}

interface UserRow {
  u: string | null;
  type: string;
  n: number;
  first_ts: number;
  last_ts: number;
}

export async function fetchRoomSummary(db: D1Database, roomId: string): Promise<RoomSummary> {
  const [typesRes, fromRes, toRes, eventsRes] = await Promise.all([
    db
      .prepare(
        `SELECT direction, type, COUNT(*) AS n, MIN(timestamp) AS first_ts, MAX(timestamp) AS last_ts
           FROM messages WHERE room_id = ? GROUP BY direction, type`,
      )
      .bind(roomId)
      .all<TypeRow>(),
    db
      .prepare(
        `SELECT from_user AS u, type, COUNT(*) AS n, MIN(timestamp) AS first_ts, MAX(timestamp) AS last_ts
           FROM messages WHERE room_id = ? AND direction = 'member_to_host'
          GROUP BY from_user, type`,
      )
      .bind(roomId)
      .all<UserRow>(),
    db
      .prepare(
        `SELECT to_user AS u, type, COUNT(*) AS n, MIN(timestamp) AS first_ts, MAX(timestamp) AS last_ts
           FROM messages WHERE room_id = ? AND type = 'state.member' GROUP BY to_user`,
      )
      .bind(roomId)
      .all<UserRow>(),
    db
      .prepare(
        `SELECT event, type, COUNT(*) AS n FROM messages
          WHERE room_id = ? AND event IS NOT NULL
          GROUP BY event, type ORDER BY n DESC LIMIT 25`,
      )
      .bind(roomId)
      .all<{ event: string; type: string; n: number }>(),
  ]);

  const base = summarizeRoom(typesRes.results, fromRes.results, toRes.results, eventsRes.results);
  if (base.totals.firstAt == null || base.totals.lastAt == null) return base;

  const start = base.totals.firstAt;
  const size = pickBucketSize(base.totals.lastAt - start);
  const { results } = await db
    .prepare(
      `SELECT CAST((timestamp - ?) / ? AS INTEGER) AS b, direction, COUNT(*) AS n
         FROM messages WHERE room_id = ? GROUP BY b, direction`,
    )
    .bind(start, size, roomId)
    .all<{ b: number; direction: string; n: number }>();
  base.chart = roomChart(start, size, base.totals.lastAt, results);
  return base;
}

export function roomChart(
  start: number,
  size: number,
  lastAt: number,
  rows: { b: number; direction: string; n: number }[],
): NonNullable<RoomSummary["chart"]> {
  const length = Math.floor((lastAt - start) / size) + 1;
  const fromPlayers = Array.from({ length }, () => 0);
  const fromHost = Array.from({ length }, () => 0);
  for (const r of rows) {
    if (r.b < 0 || r.b >= length) continue;
    const target = r.direction === "member_to_host" ? fromPlayers : fromHost;
    target[r.b]! += Number(r.n) || 0;
  }
  return { start, size, fromPlayers, fromHost };
}

export function summarizeRoom(
  types: TypeRow[],
  from: UserRow[],
  to: UserRow[],
  events: { event: string; type: string; n: number }[],
): RoomSummary {
  const count = (dir: string, type: string) =>
    types
      .filter((t) => t.direction === dir && t.type === type)
      .reduce((s, t) => s + Number(t.n), 0);

  const players = new Map<string, PlayerActivity>();
  const get = (userId: string) => {
    let p = players.get(userId);
    if (!p) {
      p = { userId, msgs: 0, changes: 0, screens: 0, firstActiveAt: null, lastActiveAt: null };
      players.set(userId, p);
    }
    return p;
  };
  for (const r of from) {
    if (!r.u) continue;
    const p = get(r.u);
    if (r.type === "msg") p.msgs += Number(r.n);
    else if (r.type === "change") p.changes += Number(r.n);
    p.firstActiveAt = p.firstActiveAt == null ? r.first_ts : Math.min(p.firstActiveAt, r.first_ts);
    p.lastActiveAt = p.lastActiveAt == null ? r.last_ts : Math.max(p.lastActiveAt, r.last_ts);
  }
  for (const r of to) {
    if (!r.u) continue;
    get(r.u).screens += Number(r.n);
  }

  return {
    totals: {
      frames: types.reduce((s, t) => s + Number(t.n), 0),
      playerMessages: count("member_to_host", "msg"),
      playerChanges: count("member_to_host", "change"),
      screens: count("host_to_member", "state.member"),
      firstAt: types.length ? Math.min(...types.map((t) => t.first_ts)) : null,
      lastAt: types.length ? Math.max(...types.map((t) => t.last_ts)) : null,
    },
    players: [...players.values()],
    events: events.map((e) => ({ event: e.event, type: e.type, count: Number(e.n) })),
    chart: null,
  };
}
