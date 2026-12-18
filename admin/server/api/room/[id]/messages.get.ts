import {
  type AdminMessage,
  enrichMessageNames,
  fetchLiveMessages,
  fetchMaxSeq,
  fetchMembers,
  fetchMessageHistory,
  fetchMessagesAfter,
  matchesFilter,
  parseMessageFilter,
} from "../../../utils/rooms";

// Two query modes, both returning messages oldest-first (ascending seq):
//
//   ?before=<seq>&limit=<n>  a page of history from D1 (kept 30 days), newest-first
//                            (the monitor's first page and "load older"), plus
//                            `cursor`: the highest seq in D1, where the live
//                            tail continues from.
//   ?since=<seq>             the tail after `seq`: from the relay DO's buffer
//                            while the room is live (it holds frames not yet
//                            flushed to D1), else from D1.
//
// Optional filters on both: type=msg,change,state.member · user=<userId>
// (sender or recipient) · event=<name>. History is filtered in SQL; the live
// tail is filtered here, and its `cursor` is the last seq *scanned*, so the
// next poll never re-reads frames the filter dropped.
function intParam(v: unknown, fallback: number): number {
  const n = Number(Array.isArray(v) ? v[0] : v);
  return Number.isFinite(n) ? n : fallback;
}

export default defineEventHandler(async (event) => {
  const env = getEnv(event);
  const id = getRouterParam(event, "id") ?? "";
  const query = getQuery(event);
  const limit = Math.min(Math.max(intParam(query.limit, 200), 1), 500);
  const filter = parseMessageFilter(query);

  const room = await env.DB.prepare(`SELECT code, ended_at FROM rooms WHERE id = ?`)
    .bind(id)
    .first<{ code: string; ended_at: number | null }>();
  if (!room) {
    setResponseStatus(event, 404);
    return { error: "not found" };
  }

  // Resolve user ids to chosen display names. Fetched fresh per request so the
  // log keeps up with members who joined after the page first loaded.
  const members = await fetchMembers(env.DB, id);
  const nameById = new Map(members.map((m) => [m.userId, m.userName]));

  if (query.since === undefined) {
    const before = intParam(query.before, Number.MAX_SAFE_INTEGER);
    const [messages, cursor] = await Promise.all([
      fetchMessageHistory(env.DB, id, before, limit, filter),
      fetchMaxSeq(env.DB, id),
    ]);
    enrichMessageNames(messages, nameById);
    return { messages, cursor, source: "history" as const, hasMore: messages.length === limit };
  }

  const since = intParam(query.since, -1);
  let scanned: AdminMessage[] | null = null;
  let source: "live" | "history" = "history";
  if (room.ended_at == null) {
    const live = await fetchLiveMessages(env, room.code, since, limit);
    if (live) {
      scanned = live.messages;
      source = "live";
    }
  }
  scanned ??= await fetchMessagesAfter(env.DB, id, since, limit);

  const cursor = scanned.length ? scanned[scanned.length - 1]!.seq : since;
  const messages = enrichMessageNames(
    scanned.filter((m) => matchesFilter(m, filter)),
    nameById,
  );
  return { messages, cursor, source, hasMore: scanned.length === limit };
});
