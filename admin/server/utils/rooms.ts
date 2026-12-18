import type { D1Database } from "@cloudflare/workers-types";
import type { AdminEnv } from "./env";

export interface RoomRow {
  id: string;
  code: string;
  host_id: string;
  twitch_required: number;
  persistent: number;
  closed: number;
  created_at: number;
  ended_at: number | null;
  end_reason: string | null;
  // Durable activity rollup (db/migrations/0001); null = unknown.
  player_inputs?: number | null;
  first_activity_at?: number | null;
  last_activity_at?: number | null;
  peak_online?: number | null;
  // Durable counts (db/migrations/0002); null = unknown.
  player_count?: number | null;
  message_count?: number | null;
}

// A room's all-time player count in SQL, for `alias` (a rooms row). The
// members rows behind it are purged after 90 days, so it takes the durable
// player_count; the members count covers rooms whose counter missed joins (a
// room created before the relay wrote it, or a best-effort write that failed).
export function playerCountSql(alias: string): string {
  return `MAX(COALESCE(${alias}.player_count, 0), (SELECT COUNT(*) FROM members m WHERE m.room_id = ${alias}.id))`;
}

export interface MemberRow {
  user_id: string;
  user_name: string;
  metadata: string | null;
  created_at?: number;
}

export interface AdminMember {
  userId: string;
  userName: string;
  twitch: string | null;
  online: boolean;
  // First joined (D1 members.created_at). Absent for live members whose join
  // row hasn't reached D1.
  joinedAt?: number | null;
}

export function twitchName(metadata: string | null): string | null {
  if (!metadata) return null;
  try {
    const m = JSON.parse(metadata) as { twitch?: { username?: string } };
    return m?.twitch?.username ?? null;
  } catch {
    return null;
  }
}

export function parseMetadata(metadata: string | null): unknown {
  if (!metadata) return undefined;
  try {
    return JSON.parse(metadata);
  } catch {
    return undefined;
  }
}

export function mapRow(r: RoomRow) {
  return {
    id: r.id,
    code: r.code,
    hostId: r.host_id,
    twitchRequired: !!r.twitch_required,
    persistent: !!r.persistent,
    closed: !!r.closed,
    createdAt: r.created_at,
    endedAt: r.ended_at,
    endReason: r.end_reason,
    playerInputs: r.player_inputs ?? null,
    firstActivityAt: r.first_activity_at ?? null,
    lastActivityAt: r.last_activity_at ?? null,
    peakOnline: r.peak_online ?? null,
    playerCount: r.player_count ?? null,
    messageCount: r.message_count ?? null,
  };
}

export async function fetchMembers(db: D1Database, roomId: string): Promise<AdminMember[]> {
  const { results } = await db
    .prepare(
      `SELECT user_id, user_name, metadata, created_at FROM members WHERE room_id = ? ORDER BY created_at`,
    )
    .bind(roomId)
    .all<MemberRow>();
  return results.map((m) => ({
    userId: m.user_id,
    userName: m.user_name,
    twitch: twitchName(m.metadata),
    online: false,
    joinedAt: m.created_at ?? null,
  }));
}

// D1/SQLite caps a single statement at 100 bound variables, so an
// `IN (?, ?, …)` over every listed room overflows once a page grows past ~100
// rooms. Chunk the ids under that cap.
const D1_MAX_VARIABLES = 90;

export function chunkIds(ids: string[], size = D1_MAX_VARIABLES): string[][] {
  const chunks: string[][] = [];
  for (let i = 0; i < ids.length; i += size) chunks.push(ids.slice(i, i + size));
  return chunks;
}

export interface RoomCounts {
  members: number;
  playerMessages: number;
  lastActivityAt: number | null;
}

// Per-room aggregates for the listing: how many players ever joined, how many
// frames players sent (the "was this room actually played" signal) and when
// anything last happened. Grouped in SQL, so no member/message rows travel.
export async function fetchRoomCounts(
  db: D1Database,
  roomIds: string[],
): Promise<Map<string, RoomCounts>> {
  const counts = new Map<string, RoomCounts>(
    roomIds.map((id) => [id, { members: 0, playerMessages: 0, lastActivityAt: null }]),
  );
  for (const chunk of chunkIds(roomIds)) {
    const placeholders = chunk.map(() => "?").join(",");
    const [members, messages] = await Promise.all([
      db
        .prepare(
          `SELECT room_id, COUNT(*) AS n FROM members WHERE room_id IN (${placeholders}) GROUP BY room_id`,
        )
        .bind(...chunk)
        .all<{ room_id: string; n: number }>(),
      db
        .prepare(
          `SELECT room_id,
                  SUM(CASE WHEN direction = 'member_to_host' THEN 1 ELSE 0 END) AS n,
                  MAX(timestamp) AS last_ts
             FROM messages WHERE room_id IN (${placeholders}) GROUP BY room_id`,
        )
        .bind(...chunk)
        .all<{ room_id: string; n: number; last_ts: number | null }>(),
    ]);
    for (const r of members.results) {
      const c = counts.get(r.room_id);
      if (c) c.members = Number(r.n) || 0;
    }
    for (const r of messages.results) {
      const c = counts.get(r.room_id);
      if (!c) continue;
      c.playerMessages = Number(r.n) || 0;
      c.lastActivityAt = r.last_ts ?? null;
    }
  }
  return counts;
}

export interface AdminMessage {
  seq: number;
  direction: "member_to_host" | "host_to_member";
  type: "msg" | "change" | "state.member";
  from: string | null;
  to: string | null;
  // The display names for `from`/`to`, resolved from the room's roster so the
  // admin log reads in chosen names rather than opaque user ids. `null` when the
  // id has no roster entry (e.g. a join row that never reached D1).
  fromName?: string | null;
  toName?: string | null;
  event: string | null;
  payload: unknown;
  timestamp: number;
}

// Attach display names to a batch of messages, in place. Resolving here (where
// the room's members are already loaded) keeps the log self-sufficient instead
// of relying on a separately-fetched, possibly-stale client roster.
export function enrichMessageNames(
  messages: AdminMessage[],
  nameById: Map<string, string>,
): AdminMessage[] {
  for (const m of messages) {
    m.fromName = m.from ? (nameById.get(m.from) ?? null) : null;
    m.toName = m.to ? (nameById.get(m.to) ?? null) : null;
  }
  return messages;
}

interface MessageRow {
  seq: number;
  direction: string;
  type: string;
  from_user: string | null;
  to_user: string | null;
  event: string | null;
  payload: string | null;
  timestamp: number;
}

function mapMessageRow(r: MessageRow): AdminMessage {
  return {
    seq: r.seq,
    direction: r.direction as AdminMessage["direction"],
    type: r.type as AdminMessage["type"],
    from: r.from_user,
    to: r.to_user,
    event: r.event,
    payload: r.payload == null ? null : (parseMetadata(r.payload) ?? r.payload),
    timestamp: r.timestamp,
  };
}

export interface MessageFilter {
  types?: AdminMessage["type"][];
  user?: string; // sender or recipient
  event?: string;
}

const MESSAGE_TYPES: AdminMessage["type"][] = ["msg", "change", "state.member"];

// Parse the monitor's filter query params (`type=msg,change`, `user`, `event`).
// Unknown types are dropped; an empty result means "no filter".
export function parseMessageFilter(query: Record<string, unknown>): MessageFilter {
  const str = (v: unknown) => (typeof v === "string" && v ? v : undefined);
  const types = (str(query.type) ?? "")
    .split(",")
    .map((t) => t.trim())
    .filter((t): t is AdminMessage["type"] => (MESSAGE_TYPES as string[]).includes(t));
  return {
    types: types.length && types.length < MESSAGE_TYPES.length ? types : undefined,
    user: str(query.user),
    event: str(query.event),
  };
}

export function matchesFilter(m: AdminMessage, f: MessageFilter): boolean {
  if (f.types && !f.types.includes(m.type)) return false;
  if (f.user && m.from !== f.user && m.to !== f.user) return false;
  if (f.event && m.event !== f.event) return false;
  return true;
}

export async function fetchMessageHistory(
  db: D1Database,
  roomId: string,
  before: number,
  limit: number,
  filter: MessageFilter = {},
): Promise<AdminMessage[]> {
  const where = ["room_id = ?", "seq < ?"];
  const binds: unknown[] = [roomId, before];
  if (filter.types?.length) {
    where.push(`type IN (${filter.types.map(() => "?").join(",")})`);
    binds.push(...filter.types);
  }
  if (filter.user) {
    where.push("(from_user = ? OR to_user = ?)");
    binds.push(filter.user, filter.user);
  }
  if (filter.event) {
    where.push("event = ?");
    binds.push(filter.event);
  }
  const { results } = await db
    .prepare(
      `SELECT seq, direction, type, from_user, to_user, event, payload, timestamp
         FROM messages WHERE ${where.join(" AND ")} ORDER BY seq DESC LIMIT ?`,
    )
    .bind(...binds, limit)
    .all<MessageRow>();
  return results.map(mapMessageRow).reverse();
}

// Ascending page of D1 history after `since`: the tail of a room with no live
// relay (ended, or relay unreachable).
export async function fetchMessagesAfter(
  db: D1Database,
  roomId: string,
  since: number,
  limit: number,
): Promise<AdminMessage[]> {
  const { results } = await db
    .prepare(
      `SELECT seq, direction, type, from_user, to_user, event, payload, timestamp
         FROM messages WHERE room_id = ? AND seq > ? ORDER BY seq ASC LIMIT ?`,
    )
    .bind(roomId, since, limit)
    .all<MessageRow>();
  return results.map(mapMessageRow);
}

// The highest seq D1 holds for a room: where the live tail picks up after the
// monitor's first (history) page.
export async function fetchMaxSeq(db: D1Database, roomId: string): Promise<number> {
  const row = await db
    .prepare(`SELECT MAX(seq) AS maxSeq FROM messages WHERE room_id = ?`)
    .bind(roomId)
    .first<{ maxSeq: number | null }>();
  return typeof row?.maxSeq === "number" ? row.maxSeq : -1;
}

export async function fetchLiveMessages(
  env: AdminEnv,
  code: string,
  since: number,
  limit: number,
): Promise<{ messages: AdminMessage[]; nextSeq: number; oldestSeq: number | null } | null> {
  try {
    const res = await env.RELAY.fetch(
      new Request(`https://relay/admin/room/${code}/messages?since=${since}&limit=${limit}`),
    );
    if (!res.ok) return null;
    const p = (await res.json()) as {
      messages?: AdminMessage[];
      nextSeq?: number;
      oldestSeq?: number | null;
    };
    return {
      messages: p.messages ?? [],
      nextSeq: p.nextSeq ?? since + 1,
      oldestSeq: p.oldestSeq ?? null,
    };
  } catch {
    return null;
  }
}

export async function overlayPresence(
  env: AdminEnv,
  code: string,
  members: AdminMember[],
): Promise<{ live: boolean; hasHost: boolean; expiresAt: number | null }> {
  try {
    const res = await env.RELAY.fetch(new Request(`https://relay/admin/room/${code}`));
    if (res.ok) {
      const p = (await res.json()) as {
        exists?: boolean;
        hasHost?: boolean;
        expiresAt?: number | null;
        members?: { userId: string; userName: string; online: boolean; twitch: string | null }[];
      };
      const byId = new Map(members.map((m) => [m.userId, m]));
      for (const lm of p.members ?? []) {
        let m = byId.get(lm.userId);
        if (!m) {
          m = {
            userId: lm.userId,
            userName: lm.userName,
            twitch: lm.twitch ?? null,
            online: false,
          };
          members.push(m);
          byId.set(lm.userId, m);
        }
        if (lm.online) m.online = true;
      }
      return {
        live: p.exists !== false,
        hasHost: Boolean(p.hasHost),
        expiresAt: p.expiresAt ?? null,
      };
    }
  } catch {
    /* fall through */
  }
  return { live: false, hasHost: false, expiresAt: null };
}

export interface LivePresence {
  live: boolean;
  hasHost: boolean;
  expiresAt: number | null;
  onlineCount: number;
  members: AdminMember[];
}

// The live presence overlay straight from the relay DO's `adminStatus()` — no
// D1 roster query. Polled frequently by the room page; `overlayPresence` above
// is the one-shot merge used by the full `room/:id` load. Always resolves: an
// unreachable relay or non-live room yields an empty, not-live overlay.
export async function fetchLivePresence(env: AdminEnv, code: string): Promise<LivePresence> {
  try {
    const res = await env.RELAY.fetch(new Request(`https://relay/admin/room/${code}`));
    if (res.ok) {
      const p = (await res.json()) as {
        exists?: boolean;
        hasHost?: boolean;
        expiresAt?: number | null;
        members?: { userId: string; userName: string; online: boolean; twitch: string | null }[];
      };
      const members: AdminMember[] = (p.members ?? []).map((m) => ({
        userId: m.userId,
        userName: m.userName,
        twitch: m.twitch ?? null,
        online: Boolean(m.online),
      }));
      return {
        live: p.exists !== false,
        hasHost: Boolean(p.hasHost),
        expiresAt: p.expiresAt ?? null,
        onlineCount: members.filter((m) => m.online).length,
        members,
      };
    }
  } catch {
    /* fall through */
  }
  return { live: false, hasHost: false, expiresAt: null, onlineCount: 0, members: [] };
}
