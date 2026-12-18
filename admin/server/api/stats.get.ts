import { fetchStats, resolveWindow } from "../utils/stats";

// Aggregate history for the overview page.
//   range       — 24h | 7d (default) | 30d | 90d | 365d
//   granularity — hour | day (hour is capped to ranges of a week or less)
//   tz          — the viewer's Date#getTimezoneOffset(), so buckets fall on local
//                 hour/day boundaries
export default defineEventHandler(async (event) => {
  const env = getEnv(event);
  const query = getQuery(event);
  const now = Date.now();
  const window = resolveWindow(query.range, query.granularity, query.tz, now);
  try {
    return await fetchStats(env.DB, window, now);
  } catch (e) {
    setResponseStatus(event, 500);
    return { error: `D1 query failed: ${String(e)}` };
  }
});
