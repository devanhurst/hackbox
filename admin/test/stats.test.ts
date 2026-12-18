import { describe, expect, it } from "vitest";
import {
  DAY,
  HOUR,
  type RoomStatRow,
  bucketStarts,
  denseSeries,
  median,
  playerHistogram,
  resolveWindow,
  summarizeStats,
} from "../server/utils/stats";

// 2026-12-18T15:30:00Z
const NOW = Date.UTC(2026, 11, 18, 15, 30);

describe("resolveWindow", () => {
  it("defaults to 7 days of daily buckets ending at the next UTC midnight", () => {
    const w = resolveWindow(undefined, undefined, 0, NOW);
    expect(w.range).toBe("7d");
    expect(w.granularity).toBe("day");
    expect(w.end).toBe(Date.UTC(2026, 11, 19));
    expect(w.start).toBe(Date.UTC(2026, 11, 12));
    expect(bucketStarts(w)).toHaveLength(7);
  });

  it("aligns daily buckets to the viewer's local midnight", () => {
    // UTC-5: getTimezoneOffset() = 300; local midnight is 05:00Z.
    const w = resolveWindow("7d", "day", 300, NOW);
    expect(w.end).toBe(Date.UTC(2026, 11, 19, 5));
    expect((w.start - Date.UTC(2026, 11, 12, 5)) % DAY).toBe(0);
  });

  it("uses hourly buckets for 24h and caps hourly at a week", () => {
    const day = resolveWindow("24h", undefined, 0, NOW);
    expect(day.granularity).toBe("hour");
    expect(bucketStarts(day)).toHaveLength(24);
    expect(day.end).toBe(Date.UTC(2026, 11, 18, 16));

    expect(resolveWindow("7d", "hour", 0, NOW).size).toBe(HOUR);
    expect(resolveWindow("30d", "hour", 0, NOW).granularity).toBe("day");
  });

  it("falls back on unknown input", () => {
    const w = resolveWindow("forever", "minute", "garbage", NOW);
    expect(w.range).toBe("7d");
    expect(w.offset).toBe(0);
  });
});

describe("resolveWindow: weeks and all time", () => {
  it("starts weekly buckets on local Monday midnight", () => {
    const w = resolveWindow("30d", "week", 0, NOW);
    expect(w.size).toBe(7 * DAY);
    // 2026-12-21 is a Monday: the bucket holding NOW ends there.
    expect(w.end).toBe(Date.UTC(2026, 11, 21));
    expect(new Date(w.start).getUTCDay()).toBe(1);
    const local = resolveWindow("30d", "week", 300, NOW);
    expect(local.end).toBe(Date.UTC(2026, 11, 21, 5));
  });

  it("spans all time from the first room, weekly when daily would be too many bars", () => {
    // A Sunday late in the day: the worst case for a start counted back from now.
    const first = Date.UTC(2024, 8, 1, 23);
    const w = resolveWindow("all", undefined, 0, NOW, first);
    expect(w.granularity).toBe("week");
    expect(w.start).toBeLessThanOrEqual(first);
    expect(w.start).toBeGreaterThan(first - 7 * DAY);
    expect(resolveWindow("all", "day", 0, NOW, first).granularity).toBe("week");
    expect(resolveWindow("7d", "week", 0, NOW).granularity).toBe("day");
  });
});

describe("denseSeries", () => {
  it("places SQL bucket keys into a zero-filled series, ignoring out-of-window keys", () => {
    const w = resolveWindow("7d", "day", 0, NOW);
    const firstKey = (w.start - w.offset) / w.size;
    const series = denseSeries(
      w,
      [
        { b: firstKey, n: 2 },
        { b: firstKey + 6, n: 5 },
        { b: firstKey + 7, n: 99 },
        { b: firstKey - 1, n: 99 },
      ],
      (r) => r.n,
    );
    expect(series).toEqual([2, 0, 0, 0, 0, 0, 5]);
  });

  it("matches the SQL bucket math under a timezone offset", () => {
    const w = resolveWindow("7d", "day", 300, NOW);
    const ts = Date.UTC(2026, 11, 18, 4); // 23:00 local on the 17th → second-to-last day
    const b = Math.trunc((ts - w.offset) / w.size);
    expect(denseSeries(w, [{ b, n: 1 }], (r) => r.n)).toEqual([0, 0, 0, 0, 0, 1, 0]);
  });
});

describe("median / playerHistogram", () => {
  it("computes the median of odd and even lists", () => {
    expect(median([])).toBeNull();
    expect(median([3, 1, 2])).toBe(2);
    expect(median([4, 1, 2, 3])).toBe(2.5);
  });

  it("bins player counts, keeping 0 separate", () => {
    const bins = playerHistogram([0, 0, 1, 2, 6, 8, 20]);
    expect(Object.fromEntries(bins.map((b) => [b.label, b.rooms]))).toEqual({
      "0": 2,
      "1": 1,
      "2": 1,
      "3": 0,
      "4": 0,
      "5–8": 2,
      "9–16": 0,
      "17+": 1,
    });
  });
});

describe("summarizeStats", () => {
  const w = resolveWindow("7d", "day", 0, NOW);
  const firstKey = (w.start - w.offset) / w.size;
  const room = (id: string, players: number, b = firstKey, over: Partial<RoomStatRow> = {}) =>
    ({
      id,
      code: id.toUpperCase(),
      created_at: w.start + (b - firstKey) * DAY,
      ended_at: null,
      end_reason: null,
      twitch_required: 0,
      b,
      players,
      player_inputs: null,
      first_activity_at: null,
      last_activity_at: null,
      peak_online: null,
      ...over,
    }) satisfies RoomStatRow;

  const stats = summarizeStats(w, NOW, {
    rooms: [
      room("a", 0, firstKey, { player_inputs: 0 }),
      // Host frames only: joined but never played.
      room("b", 1, firstKey, { player_inputs: 0, first_activity_at: 0, last_activity_at: 5 }),
      room("c", 4, firstKey + 1, {
        ended_at: 1,
        end_reason: "expired",
        player_inputs: 30,
        first_activity_at: 1000,
        last_activity_at: 61_000,
        peak_online: 4,
      }),
      room("d", 2, firstKey + 1, {
        player_inputs: 5,
        first_activity_at: 0,
        last_activity_at: 21_000,
        peak_online: 2,
      }),
      // From before the rollup: players joined, activity unknown.
      room("e", 3, firstKey + 2),
    ],
    joins: [{ b: firstKey, n: 3, d: 2 }],
    messages: [
      { b: firstKey + 1, n: 30, d: 2 },
      { b: firstKey + 2, n: 5, d: 1 },
    ],
    joinTotals: { n: 7, d: 6 },
    openRooms: 9,
  });

  it("totals rooms by how many players joined", () => {
    expect(stats.totals).toMatchObject({
      roomsCreated: 5,
      roomsWithPlayers: 4,
      roomsMultiplayer: 3,
      roomsWithPlayerActivity: 2, // b only has host frames
      roomsActivityUnknown: 1, // e predates the rollup
      playerJoins: 7,
      uniquePlayers: 6,
      playerMessages: 35,
      roomInputs: 35,
      medianPlayersPerActiveRoom: 2.5,
      medianActivitySpanMs: 40_500,
      medianPeakOnline: 3,
      openRooms: 9,
    });
  });

  it("splits created rooms into empty / solo / multi series per bucket", () => {
    expect(stats.series.roomsEmpty.slice(0, 2)).toEqual([1, 0]);
    expect(stats.series.roomsSolo.slice(0, 2)).toEqual([1, 0]);
    expect(stats.series.roomsMulti.slice(0, 2)).toEqual([0, 2]);
    expect(stats.series.activeRooms.slice(0, 3)).toEqual([0, 2, 1]);
  });

  it("ranks the biggest rooms and counts end reasons", () => {
    expect(stats.topRooms.map((r) => r.id)).toEqual(["c", "e", "d", "b"]);
    expect(stats.topRooms[0]).toMatchObject({
      players: 4,
      playerMessages: 30,
      activitySpanMs: 60_000,
      peakOnline: 4,
    });
    expect(stats.topRooms[1]).toMatchObject({ playerMessages: 0, activitySpanMs: null });
    expect(stats.endReasons).toEqual([
      { reason: "open", rooms: 4 },
      { reason: "expired", rooms: 1 },
    ]);
  });

  it("reports where message history starts", () => {
    expect(stats.messagesSince).toBe(w.start); // 7d is inside the 30-day retention
    // "all" can reach past the window when a persistent room is still open.
    const long = resolveWindow("all", "day", 0, NOW, NOW - 200 * DAY);
    const s = summarizeStats(long, NOW, {
      rooms: [],
      joins: [],
      messages: [],
      joinTotals: { n: 0, d: 0 },
      openRooms: 0,
    });
    expect(s.messagesSince).toBe(NOW - 30 * DAY);
    expect(s.totals.medianPlayersPerActiveRoom).toBeNull();
  });
});
