import { DAY, type StatsWindow, bucketStarts, denseSeries } from "./stats";

// Long-term usage counters from Workers Analytics Engine, which the relay
// writes (relay/src/metrics.ts: one data point per room created, first join,
// message-log flush of player inputs, room ended; no identifiers). Unlike the
// D1 history they outlast the 30-day window: Analytics Engine keeps three
// months. Read through the Analytics SQL binding, so no API token is needed.

export const METRICS_DATASET = "hackbox_metrics";
export const METRICS_DAYS = 90;

// Minimal shape of the Analytics SQL binding (`[analytics]` in wrangler.toml).
export interface AnalyticsSql {
  query<T extends Record<string, unknown>>(req: {
    query: string;
    params?: Record<string, string | number | boolean | null>;
  }): Promise<{ data: T[]; rows: number }>;
}

export interface MetricRow extends Record<string, unknown> {
  h: number | string; // start of the hour, unix seconds
  ev: string;
  dim: string;
  total: number | string; // weighted SUM(double1); big integers may arrive as strings
}

// Hourly rows, bucketed into the viewer's local days here rather than in SQL:
// the SQL API takes a timezone only as an IANA name, and the rest of the admin
// works from getTimezoneOffset(). SUM is sample-weighted by the SQL API.
export const METRICS_QUERY = `
  SELECT toUnixTimestamp(toStartOfInterval(timestamp, INTERVAL '1' HOUR)) AS h,
         blob1 AS ev, blob2 AS dim, SUM(double1) AS total
  FROM events.analyticsEngine.${METRICS_DATASET}
  WHERE timestamp >= $start
  GROUP BY h, ev, dim
  ORDER BY h
  LIMIT 50000`;

export interface MetricsResponse {
  available: boolean;
  reason?: string;
  window?: StatsWindow;
  buckets?: number[];
  series?: {
    roomsCreated: number[];
    roomsCreatedTwitch: number[];
    playersJoined: number[];
    playersJoinedTwitch: number[];
    playerInputs: number[];
  };
  totals?: {
    roomsCreated: number;
    playersJoined: number;
    playerInputs: number;
    roomsEnded: number;
  };
}

// Daily buckets on the viewer's local midnight, ending with today.
export function metricsWindow(tzOffsetMinutes: unknown, now: number): StatsWindow {
  const tz = Number(tzOffsetMinutes);
  const offset = Number.isFinite(tz) ? Math.max(-14 * 60, Math.min(14 * 60, tz)) * 60_000 : 0;
  const end = (Math.floor((now - offset) / DAY) + 1) * DAY + offset;
  return {
    range: "all",
    granularity: "day",
    size: DAY,
    offset,
    start: end - METRICS_DAYS * DAY,
    end,
  };
}

export function summarizeMetrics(w: StatsWindow, rows: MetricRow[]): MetricsResponse {
  const keyed = rows.map((r) => ({
    b: Math.floor((Number(r.h) * 1000 - w.offset) / w.size),
    ev: r.ev,
    dim: r.dim,
    total: Number(r.total) || 0,
  }));
  const series = (ev: string, dim?: string) =>
    denseSeries(
      w,
      keyed.filter((r) => r.ev === ev && (dim === undefined || r.dim === dim)),
      (r) => r.total,
    );
  const sum = (values: number[]) => Math.round(values.reduce((a, b) => a + b, 0));
  const s = {
    roomsCreated: series("room_created"),
    roomsCreatedTwitch: series("room_created", "twitch"),
    playersJoined: series("player_joined"),
    playersJoinedTwitch: series("player_joined", "twitch"),
    playerInputs: series("player_inputs"),
  };
  return {
    available: true,
    window: w,
    buckets: bucketStarts(w),
    series: s,
    totals: {
      roomsCreated: sum(s.roomsCreated),
      playersJoined: sum(s.playersJoined),
      playerInputs: sum(s.playerInputs),
      roomsEnded: sum(series("room_ended")),
    },
  };
}

export async function fetchMetrics(
  sql: AnalyticsSql | undefined,
  tzOffsetMinutes: unknown,
  now: number,
): Promise<MetricsResponse> {
  if (!sql) {
    return {
      available: false,
      reason: "The ANALYTICS_SQL binding isn't configured here (it is production-only).",
    };
  }
  const w = metricsWindow(tzOffsetMinutes, now);
  const { data } = await sql.query<MetricRow>({
    query: METRICS_QUERY,
    params: { start: new Date(w.start).toISOString() },
  });
  return summarizeMetrics(w, data);
}
