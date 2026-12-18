import { describe, expect, it } from "vitest";
import { recordMetric } from "../src/metrics";

function fakeDataset() {
  const points: AnalyticsEngineDataPoint[] = [];
  return { points, dataset: { writeDataPoint: (p?: AnalyticsEngineDataPoint) => points.push(p!) } };
}

describe("recordMetric", () => {
  it("writes the fixed layout the admin queries rely on", () => {
    const { points, dataset } = fakeDataset();
    recordMetric(dataset, { event: "room_created", dimension: "twitch" });
    recordMetric(dataset, { event: "player_inputs", count: 12 });
    recordMetric(dataset, { event: "room_ended", dimension: "expired", measure: 4 });
    expect(points).toEqual([
      { indexes: ["room_created"], blobs: ["room_created", "twitch"], doubles: [1, 0] },
      { indexes: ["player_inputs"], blobs: ["player_inputs", ""], doubles: [12, 0] },
      { indexes: ["room_ended"], blobs: ["room_ended", "expired"], doubles: [1, 4] },
    ]);
  });

  it("is a no-op without the binding and never throws", () => {
    expect(() => recordMetric(undefined, { event: "player_joined" })).not.toThrow();
    const broken = {
      writeDataPoint() {
        throw new Error("boom");
      },
    };
    expect(() => recordMetric(broken, { event: "player_joined" })).not.toThrow();
  });
});
