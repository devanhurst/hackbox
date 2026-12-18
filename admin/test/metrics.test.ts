import { describe, expect, it, vi } from "vitest";
import {
  METRICS_DAYS,
  type AnalyticsSql,
  fetchMetrics,
  metricsWindow,
  summarizeMetrics,
} from "../server/utils/metrics";
import { DAY, HOUR } from "../server/utils/stats";

// 2026-12-18T15:30:00Z
const NOW = Date.UTC(2026, 11, 18, 15, 30);
const sec = (ms: number) => ms / 1000;

describe("metricsWindow", () => {
  it("covers 90 local days ending with today", () => {
    const w = metricsWindow(0, NOW);
    expect(w.end).toBe(Date.UTC(2026, 11, 19));
    expect(w.end - w.start).toBe(METRICS_DAYS * DAY);
    // UTC-5: local midnight is 05:00Z.
    expect(metricsWindow(300, NOW).end).toBe(Date.UTC(2026, 11, 19, 5));
  });
});

describe("summarizeMetrics", () => {
  it("buckets hourly rows into local days, splitting out Twitch", () => {
    const w = metricsWindow(300, NOW); // UTC-5
    const today = Date.UTC(2026, 11, 18, 5);
    const s = summarizeMetrics(w, [
      // 04:00Z is still yesterday in UTC-5.
      { h: sec(today - HOUR), ev: "room_created", dim: "", total: 2 },
      { h: sec(today), ev: "room_created", dim: "", total: 3 },
      { h: sec(today + 2 * HOUR), ev: "room_created", dim: "twitch", total: "1" },
      { h: sec(today), ev: "player_joined", dim: "twitch", total: 4 },
      { h: sec(today), ev: "player_inputs", dim: "", total: 120 },
      { h: sec(today), ev: "room_ended", dim: "expired", total: 1 },
      // Outside the window: ignored.
      { h: sec(w.start - DAY), ev: "room_created", dim: "", total: 99 },
    ]);
    const last = METRICS_DAYS - 1;
    expect(s.buckets).toHaveLength(METRICS_DAYS);
    expect(s.series!.roomsCreated[last]).toBe(4);
    expect(s.series!.roomsCreated[last - 1]).toBe(2);
    expect(s.series!.roomsCreatedTwitch[last]).toBe(1);
    expect(s.series!.playersJoinedTwitch[last]).toBe(4);
    expect(s.totals).toEqual({
      roomsCreated: 6,
      playersJoined: 4,
      playerInputs: 120,
      roomsEnded: 1,
    });
  });
});

describe("fetchMetrics", () => {
  it("says it's unavailable without the binding", async () => {
    expect(await fetchMetrics(undefined, 0, NOW)).toMatchObject({ available: false });
  });

  it("queries from the window's start", async () => {
    const query = vi.fn().mockResolvedValue({ data: [], rows: 0 });
    const r = await fetchMetrics({ query } as unknown as AnalyticsSql, 0, NOW);
    expect(r.available).toBe(true);
    expect(query.mock.calls[0]![0].params).toEqual({
      start: new Date(Date.UTC(2026, 11, 19) - METRICS_DAYS * DAY).toISOString(),
    });
    expect(query.mock.calls[0]![0].query).toContain("events.analyticsEngine.hackbox_metrics");
  });
});
