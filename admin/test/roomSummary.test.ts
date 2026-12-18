import { describe, expect, it } from "vitest";
import { pickBucketSize, roomChart, summarizeRoom } from "../server/utils/roomSummary";

describe("pickBucketSize", () => {
  it("picks the smallest width that keeps the chart to 120 bars", () => {
    expect(pickBucketSize(0)).toBe(10_000);
    expect(pickBucketSize(20 * 60_000)).toBe(10_000); // 120 × 10s
    expect(pickBucketSize(21 * 60_000)).toBe(30_000);
    expect(pickBucketSize(24 * 3_600_000)).toBe(15 * 60_000);
    expect(pickBucketSize(1000 * 86_400_000)).toBe(86_400_000);
  });
});

describe("roomChart", () => {
  it("splits counts by direction into a dense series covering the span", () => {
    const c = roomChart(1000, 10_000, 1000 + 35_000, [
      { b: 0, direction: "member_to_host", n: 2 },
      { b: 0, direction: "host_to_member", n: 1 },
      { b: 3, direction: "member_to_host", n: 4 },
      { b: 9, direction: "member_to_host", n: 99 }, // outside the span
    ]);
    expect(c.fromPlayers).toEqual([2, 0, 0, 4]);
    expect(c.fromHost).toEqual([1, 0, 0, 0]);
  });
});

describe("summarizeRoom", () => {
  it("rolls message counts up per type and per player", () => {
    const s = summarizeRoom(
      [
        { direction: "member_to_host", type: "msg", n: 5, first_ts: 100, last_ts: 900 },
        { direction: "member_to_host", type: "change", n: 7, first_ts: 150, last_ts: 800 },
        { direction: "host_to_member", type: "state.member", n: 4, first_ts: 50, last_ts: 1000 },
      ],
      [
        { u: "a", type: "msg", n: 3, first_ts: 100, last_ts: 900 },
        { u: "a", type: "change", n: 7, first_ts: 150, last_ts: 800 },
        { u: "b", type: "msg", n: 2, first_ts: 300, last_ts: 400 },
        { u: null, type: "msg", n: 1, first_ts: 1, last_ts: 1 },
      ],
      [
        { u: "a", type: "state.member", n: 3, first_ts: 50, last_ts: 1000 },
        { u: "c", type: "state.member", n: 1, first_ts: 60, last_ts: 60 },
      ],
      [{ event: "buzz", type: "msg", n: 5 }],
    );

    expect(s.totals).toEqual({
      frames: 16,
      playerMessages: 5,
      playerChanges: 7,
      screens: 4,
      firstAt: 50,
      lastAt: 1000,
    });
    expect(s.players).toEqual([
      { userId: "a", msgs: 3, changes: 7, screens: 3, firstActiveAt: 100, lastActiveAt: 900 },
      { userId: "b", msgs: 2, changes: 0, screens: 0, firstActiveAt: 300, lastActiveAt: 400 },
      // Only ever received screens: present, but never active.
      { userId: "c", msgs: 0, changes: 0, screens: 1, firstActiveAt: null, lastActiveAt: null },
    ]);
    expect(s.events).toEqual([{ event: "buzz", type: "msg", count: 5 }]);
    expect(s.chart).toBeNull();
  });

  it("handles a room with no messages", () => {
    const s = summarizeRoom([], [], [], []);
    expect(s.totals.firstAt).toBeNull();
    expect(s.players).toEqual([]);
  });
});
