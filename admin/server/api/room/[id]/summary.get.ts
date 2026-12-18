import { fetchRoomSummary } from "../../../utils/roomSummary";

// What happened in a room, aggregated from its D1 message log: per-player
// activity, event counts and an activity-over-time series.
export default defineEventHandler(async (event) => {
  const env = getEnv(event);
  const id = getRouterParam(event, "id") ?? "";
  const room = await env.DB.prepare(`SELECT id FROM rooms WHERE id = ?`)
    .bind(id)
    .first<{ id: string }>();
  if (!room) {
    setResponseStatus(event, 404);
    return { error: "not found" };
  }
  return await fetchRoomSummary(env.DB, id);
});
