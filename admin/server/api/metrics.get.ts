import { fetchMetrics } from "../utils/metrics";

// Usage counters for the overview, from Analytics Engine (server/utils/metrics.ts):
// the last 90 days in the viewer's local days.
//   tz — the viewer's Date#getTimezoneOffset()
// Answers { available: false } where the binding is missing (Previews, local dev).
export default defineEventHandler(async (event) => {
  const env = getEnv(event);
  try {
    return await fetchMetrics(env.ANALYTICS_SQL, getQuery(event).tz, Date.now());
  } catch (e) {
    setResponseStatus(event, 502);
    return { available: false, reason: `Analytics Engine query failed: ${String(e)}` };
  }
});
