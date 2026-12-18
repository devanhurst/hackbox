import { fetchStats, resolveWindow } from "../utils/stats";

// Aggregate history for the overview page.
//   range       — 24h | 7d (default) | 30d | 90d | 365d | all (since the first room)
//   granularity — hour | day | week (hour up to a week, day up to ~13 months)
//   tz          — the viewer's Date#getTimezoneOffset(), so buckets fall on local
//                 hour/day/week boundaries
export default defineEventHandler(async (event) => {
  const env = getEnv(event);
  const query = getQuery(event);
  const now = Date.now();
  try {
    let firstAt: number | null = null;
    if (query.range === "all") {
      const row = await env.DB.prepare(`SELECT MIN(created_at) AS first FROM rooms`).first<{
        first: number | null;
      }>();
      firstAt = row?.first ?? null;
    }
    const window = resolveWindow(query.range, query.granularity, query.tz, now, firstAt);
    return await fetchStats(env.DB, window, now);
  } catch (e) {
    setResponseStatus(event, 500);
    return { error: `D1 query failed: ${String(e)}` };
  }
});
