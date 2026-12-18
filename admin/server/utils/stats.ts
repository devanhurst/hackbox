import type { D1Database } from "@cloudflare/workers-types";
import { playerCountSql } from "./rooms";

// Aggregate stats over the history in D1. Rooms (with their activity rollup
// columns, player_count among them) are kept forever; the members (join) rows
// and per-frame messages log only for the relay's 90-day retention window
// (relay/src/index.ts), so the per-period join and activity numbers depend on it.
//
// Time buckets are computed in SQL as `CAST((ts - offset) / size AS INTEGER)`,
// where `offset` shifts UTC onto the viewer's local midnight (from the
// browser's getTimezoneOffset). A fixed offset ignores a DST change inside the
// range, which at worst shifts that day's boundary by an hour.

export const HOUR = 60 * 60 * 1000;
export const DAY = 24 * HOUR;
// Messages and member join rows alike (relay/src/index.ts).
export const MESSAGE_RETENTION_MS = 90 * DAY;

export const WEEK = 7 * DAY;

// `all` spans back to the first room ever recorded (passed in as `firstAt`).
export const RANGES = {
  "24h": DAY,
  "7d": 7 * DAY,
  "30d": 30 * DAY,
  "90d": 90 * DAY,
  "365d": 365 * DAY,
  all: null,
} as const;
export type RangeKey = keyof typeof RANGES;
export type Granularity = "hour" | "day" | "week";

// Bar-count caps: hourly up to a week, daily up to ~13 months; past that, weekly.
export const MAX_HOURLY_RANGE = 7 * DAY;
export const MAX_DAILY_RANGE = 400 * DAY;
// Weeks start on Monday: the Unix epoch was a Thursday, 4 days after one.
const MONDAY_SHIFT = 4 * DAY;

export interface StatsWindow {
  range: RangeKey;
  granularity: Granularity;
  size: number; // bucket width, ms
  offset: number; // ms subtracted from UTC timestamps so buckets start on local boundaries
  start: number; // first bucket start (inclusive), unix ms
  end: number; // last bucket end (exclusive), unix ms
}

export function resolveWindow(
  rangeParam: unknown,
  granularityParam: unknown,
  tzOffsetMinutes: unknown,
  now: number,
  firstAt: number | null = null,
): StatsWindow {
  const range: RangeKey =
    typeof rangeParam === "string" && rangeParam in RANGES ? (rangeParam as RangeKey) : "7d";
  const span = RANGES[range] ?? Math.max(DAY, now - (firstAt ?? now - 7 * DAY));
  let granularity: Granularity =
    granularityParam === "hour" || granularityParam === "day" || granularityParam === "week"
      ? granularityParam
      : span <= 2 * DAY
        ? "hour"
        : span <= 90 * DAY
          ? "day"
          : "week";
  if (granularity === "hour" && span > MAX_HOURLY_RANGE) granularity = "day";
  if (granularity === "day" && span > MAX_DAILY_RANGE) granularity = "week";
  if (granularity === "week" && span < 30 * DAY) granularity = "day";
  const size = granularity === "hour" ? HOUR : granularity === "day" ? DAY : WEEK;
  const tz = Number(tzOffsetMinutes);
  // getTimezoneOffset() is minutes *behind* UTC (UTC-5 → 300), so local
  // midnight there is 05:00Z: subtracting +5h from a UTC timestamp lands bucket
  // boundaries on it. Clamped to real-world offsets. Weeks shift on to Monday.
  const tzOffset = Number.isFinite(tz) ? Math.max(-14 * 60, Math.min(14 * 60, tz)) * 60_000 : 0;
  const offset = tzOffset + (granularity === "week" ? MONDAY_SHIFT : 0);
  const bucketOf = (ts: number) => Math.floor((ts - offset) / size);
  const end = (bucketOf(now) + 1) * size + offset;
  // All time starts at the bucket holding the first room; a fixed range counts
  // back whole buckets from the current one.
  const start =
    range === "all" && firstAt != null
      ? Math.min(bucketOf(firstAt) * size + offset, end - size)
      : end - Math.ceil(span / size) * size;
  return { range, granularity, size, offset, start, end };
}

export function bucketStarts(w: StatsWindow): number[] {
  const out: number[] = [];
  for (let t = w.start; t < w.end; t += w.size) out.push(t);
  return out;
}

// SQL buckets come back as integer keys; map each onto its slot in the
// window's dense list (empty buckets stay 0).
export function denseSeries<T extends { b: number }>(
  w: StatsWindow,
  rows: T[],
  pick: (row: T) => number,
): number[] {
  const starts = bucketStarts(w);
  const firstKey = Math.round((w.start - w.offset) / w.size);
  const values = Array.from({ length: starts.length }, () => 0);
  for (const row of rows) {
    const i = row.b - firstKey;
    if (i >= 0 && i < values.length) values[i]! += Number(pick(row)) || 0;
  }
  return values;
}

export function median(values: number[]): number | null {
  if (values.length === 0) return null;
  const s = [...values].sort((a, b) => a - b);
  const mid = s.length >> 1;
  return s.length % 2 ? s[mid]! : (s[mid - 1]! + s[mid]!) / 2;
}

// Players-per-room histogram bins. 0 is its own bin: an empty room is the
// "nobody ever joined" case the dashboard is meant to separate out.
export const PLAYER_BINS = [
  { label: "0", min: 0, max: 0 },
  { label: "1", min: 1, max: 1 },
  { label: "2", min: 2, max: 2 },
  { label: "3", min: 3, max: 3 },
  { label: "4", min: 4, max: 4 },
  { label: "5–8", min: 5, max: 8 },
  { label: "9–16", min: 9, max: 16 },
  { label: "17+", min: 17, max: Infinity },
];

export function playerHistogram(playerCounts: number[]): { label: string; rooms: number }[] {
  const bins = PLAYER_BINS.map((b) => ({ label: b.label, rooms: 0 }));
  for (const n of playerCounts) {
    const i = PLAYER_BINS.findIndex((b) => n >= b.min && n <= b.max);
    if (i >= 0) bins[i]!.rooms++;
  }
  return bins;
}

export interface RoomStatRow {
  id: string;
  code: string;
  created_at: number;
  ended_at: number | null;
  end_reason: string | null;
  twitch_required: number;
  b: number;
  players: number;
  // The room's durable activity rollup; null = unknown (older rooms).
  player_inputs: number | null;
  first_activity_at: number | null;
  last_activity_at: number | null;
  peak_online: number | null;
}

interface BucketCountRow {
  b: number;
  n: number;
  d: number;
}

export interface StatsResponse {
  window: StatsWindow;
  now: number;
  // Messages and join rows older than this have been purged by the relay;
  // numbers derived from them for earlier buckets are missing, not zero.
  messagesSince: number;
  totals: {
    roomsCreated: number;
    roomsWithPlayers: number;
    roomsMultiplayer: number;
    roomsWithPlayerActivity: number;
    // Rooms with players but no activity rollup (from before it was recorded):
    // they can't be counted as played or not.
    roomsActivityUnknown: number;
    playerJoins: number;
    uniquePlayers: number;
    playerMessages: number;
    // Player inputs in rooms created in range, from the durable rollup.
    roomInputs: number;
    medianPlayersPerActiveRoom: number | null;
    medianActivitySpanMs: number | null;
    medianPeakOnline: number | null;
    openRooms: number;
  };
  buckets: number[];
  series: {
    roomsEmpty: number[];
    roomsSolo: number[];
    roomsMulti: number[];
    activeRooms: number[];
    playerJoins: number[];
    uniquePlayers: number[];
    playerMessages: number[];
  };
  playersPerRoom: { label: string; rooms: number }[];
  endReasons: { reason: string; rooms: number }[];
  topRooms: {
    id: string;
    code: string;
    createdAt: number;
    endedAt: number | null;
    players: number;
    playerMessages: number;
    activitySpanMs: number | null;
    peakOnline: number | null;
  }[];
}

export async function fetchStats(
  db: D1Database,
  w: StatsWindow,
  now: number,
): Promise<StatsResponse> {
  const bucket = (col: string) => `CAST((${col} - ?) / ? AS INTEGER)`;

  const [roomsRes, joinsRes, msgsRes, uniqueRes, openRes] = await Promise.all([
    // One row per room created in the window, with its all-time player count
    // and its activity rollup.
    db
      .prepare(
        `SELECT r.id, r.code, r.created_at, r.ended_at, r.end_reason, r.twitch_required,
                r.player_inputs, r.first_activity_at, r.last_activity_at, r.peak_online,
                ${bucket("r.created_at")} AS b,
                ${playerCountSql("r")} AS players
           FROM rooms r WHERE r.created_at >= ? AND r.created_at < ?`,
      )
      .bind(w.offset, w.size, w.start, w.end)
      .all<RoomStatRow>(),
    db
      .prepare(
        `SELECT ${bucket("created_at")} AS b, COUNT(*) AS n, COUNT(DISTINCT user_id) AS d
           FROM members WHERE created_at >= ? AND created_at < ? GROUP BY b`,
      )
      .bind(w.offset, w.size, w.start, w.end)
      .all<BucketCountRow>(),
    // n = player→host frames, d = rooms with at least one of them in the bucket.
    db
      .prepare(
        `SELECT ${bucket("timestamp")} AS b, COUNT(*) AS n, COUNT(DISTINCT room_id) AS d
           FROM messages WHERE timestamp >= ? AND timestamp < ? AND direction = 'member_to_host'
          GROUP BY b`,
      )
      .bind(w.offset, w.size, w.start, w.end)
      .all<BucketCountRow>(),
    db
      .prepare(
        `SELECT COUNT(*) AS n, COUNT(DISTINCT user_id) AS d FROM members
          WHERE created_at >= ? AND created_at < ?`,
      )
      .bind(w.start, w.end)
      .all<{ n: number; d: number }>(),
    db
      .prepare(`SELECT COUNT(*) AS n FROM rooms WHERE ended_at IS NULL`)
      .bind()
      .all<{ n: number }>(),
  ]);

  return summarizeStats(w, now, {
    rooms: roomsRes.results,
    joins: joinsRes.results,
    messages: msgsRes.results,
    joinTotals: uniqueRes.results[0] ?? { n: 0, d: 0 },
    openRooms: openRes.results[0]?.n ?? 0,
  });
}

// The pure half of fetchStats: everything after the queries, so it tests
// without a database.
export function summarizeStats(
  w: StatsWindow,
  now: number,
  data: {
    rooms: RoomStatRow[];
    joins: BucketCountRow[];
    messages: BucketCountRow[];
    joinTotals: { n: number; d: number };
    openRooms: number;
  },
): StatsResponse {
  const players = (r: RoomStatRow) => Number(r.players) || 0;
  const span = (r: RoomStatRow) =>
    r.first_activity_at != null && r.last_activity_at != null
      ? r.last_activity_at - r.first_activity_at
      : null;

  const withPlayers = data.rooms.filter((r) => players(r) >= 1);
  const played = data.rooms.filter((r) => (Number(r.player_inputs) || 0) > 0);
  const spans = played.map(span).filter((x): x is number => x != null);
  const peaks = withPlayers
    .map((r) => r.peak_online)
    .filter((x): x is number => x != null && x > 0);

  const reasons = new Map<string, number>();
  for (const r of data.rooms) {
    const reason = r.ended_at == null ? "open" : r.end_reason || "ended";
    reasons.set(reason, (reasons.get(reason) ?? 0) + 1);
  }

  const topRooms = withPlayers
    .map((r) => ({
      id: r.id,
      code: r.code,
      createdAt: r.created_at,
      endedAt: r.ended_at,
      players: players(r),
      playerMessages: Number(r.player_inputs) || 0,
      activitySpanMs: span(r),
      peakOnline: r.peak_online ?? null,
    }))
    .sort((a, b) => b.players - a.players || b.playerMessages - a.playerMessages)
    .slice(0, 10);

  return {
    window: w,
    now,
    messagesSince: Math.max(w.start, now - MESSAGE_RETENTION_MS),
    totals: {
      roomsCreated: data.rooms.length,
      roomsWithPlayers: withPlayers.length,
      roomsMultiplayer: data.rooms.filter((r) => players(r) >= 2).length,
      roomsWithPlayerActivity: played.length,
      roomsActivityUnknown: withPlayers.filter((r) => r.player_inputs == null).length,
      playerJoins: Number(data.joinTotals.n) || 0,
      uniquePlayers: Number(data.joinTotals.d) || 0,
      playerMessages: data.messages.reduce((sum, r) => sum + (Number(r.n) || 0), 0),
      roomInputs: data.rooms.reduce((sum, r) => sum + (Number(r.player_inputs) || 0), 0),
      medianPlayersPerActiveRoom: median(withPlayers.map(players)),
      medianActivitySpanMs: median(spans),
      medianPeakOnline: median(peaks),
      openRooms: data.openRooms,
    },
    buckets: bucketStarts(w),
    series: {
      roomsEmpty: denseSeries(w, data.rooms, (r) => (players(r) === 0 ? 1 : 0)),
      roomsSolo: denseSeries(w, data.rooms, (r) => (players(r) === 1 ? 1 : 0)),
      roomsMulti: denseSeries(w, data.rooms, (r) => (players(r) >= 2 ? 1 : 0)),
      activeRooms: denseSeries(w, data.messages, (r) => r.d),
      playerJoins: denseSeries(w, data.joins, (r) => r.n),
      uniquePlayers: denseSeries(w, data.joins, (r) => r.d),
      playerMessages: denseSeries(w, data.messages, (r) => r.n),
    },
    playersPerRoom: playerHistogram(data.rooms.map(players)),
    endReasons: [...reasons.entries()]
      .map(([reason, rooms]) => ({ reason, rooms }))
      .sort((a, b) => b.rooms - a.rooms),
    topRooms,
  };
}
