import { describe, expect, it } from "vitest";
import { rollupOf } from "../src/messageLog";

describe("rollupOf", () => {
  it("counts player frames and spans every frame's timestamp", () => {
    expect(
      rollupOf([
        { direction: "host_to_member", timestamp: 50 },
        { direction: "member_to_host", timestamp: 100 },
        { direction: "member_to_host", timestamp: 300 },
        { direction: "host_to_member", timestamp: 400 },
      ]),
    ).toEqual({ playerInputs: 2, firstAt: 50, lastAt: 400 });
  });
});
