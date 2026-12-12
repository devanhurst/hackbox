import { get, writable } from "svelte/store";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { createRoom, type Room } from "@hackbox/host";
import { FakeRelay } from "@hackbox/host/testing";
import { createRoomStore, playersStore, statusStore, subscribeHackboxEvent } from "../src/index.js";

let relay: FakeRelay;

beforeEach(() => {
  relay = new FakeRelay({ codes: ["ABCD", "EFGH"] });
  delete (globalThis as Record<symbol, unknown>)[Symbol.for("hackbox.sdk.rooms")];
  (globalThis as { window?: unknown }).window = globalThis;
});
afterEach(() => {
  delete (globalThis as { window?: unknown }).window;
});

describe("createRoomStore", () => {
  it("creates a room on first subscribe and disconnects after the last unsubscribe", async () => {
    const store = createRoomStore({ ...relay.options(), lingerMs: 10 });
    expect(relay.roomsCreated).toBe(0);

    const seen: (string | null)[] = [];
    const stop = store.room.subscribe((room) => seen.push(room?.code ?? null));
    await relay.flush();
    expect(seen).toEqual([null, "ABCD"]);
    expect(get(statusStore(store.room))).toBe("live");

    stop();
    await new Promise((r) => setTimeout(r, 30));
    expect(relay.hostConnections("ABCD")).toBe(0);
  });

  it("does nothing during server rendering", async () => {
    delete (globalThis as { window?: unknown }).window;
    const store = createRoomStore({ ...relay.options() });
    const stop = store.subscribe(() => {});
    await relay.flush();
    stop();
    expect(get(store)).toEqual({ room: null, error: null, pending: true });
    expect(relay.roomsCreated).toBe(0);
  });
});

describe("stores over a room source", () => {
  it("follow a store of rooms, falling back while it's empty", async () => {
    const a: Room = await createRoom({ ...relay.options() });
    const b: Room = await createRoom({ ...relay.options() });
    await relay.flush();
    relay.join("ABCD", { name: "Ada" });
    relay.join("EFGH", { name: "Grace" });
    await relay.flush();

    const source = writable<Room | null>(null);
    const players = playersStore(source);
    const names = () => [...get(players).values()].map((p) => p.name);
    const stop = players.subscribe(() => {});

    expect(names()).toEqual([]);
    expect(get(statusStore(source))).toBe("idle");
    source.set(a);
    expect(names()).toEqual(["ADA"]);
    source.set(b);
    expect(names()).toEqual(["GRACE"]);

    stop();
    a.dispose();
    b.dispose();
  });

  it("room stores work with $-syntax directly (store contract)", async () => {
    const room: Room = await createRoom({ ...relay.options() });
    await relay.flush();
    expect(get(room.status)).toBe("live");
    room.dispose();
  });

  it("subscribeHackboxEvent follows the room and cleans up", async () => {
    const a: Room = await createRoom({ ...relay.options() });
    const b: Room = await createRoom({ ...relay.options() });
    await relay.flush();
    const source = writable<Room | null>(a);
    const joined: string[] = [];
    const stop = subscribeHackboxEvent(source, "join", (p) => joined.push(p.name));

    relay.join("ABCD", { name: "Ada" });
    await relay.flush();
    source.set(b);
    relay.join("ABCD", { name: "Linus" });
    relay.join("EFGH", { name: "Grace" });
    await relay.flush();
    stop();
    relay.join("EFGH", { name: "Hedy" });
    await relay.flush();

    expect(joined).toEqual(["ADA", "GRACE"]);
    a.dispose();
    b.dispose();
  });
});
