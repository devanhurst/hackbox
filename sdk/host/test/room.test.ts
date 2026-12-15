import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { Button, Text, createRoom, connectRoom, type Room } from "../src/index.js";
import { FakeRelay } from "../src/testing/index.js";

let relay: FakeRelay;
const rooms: Room[] = [];

async function setup(options: Parameters<typeof createRoom>[0] = {}): Promise<Room> {
  const room = await createRoom({ ...relay.options(), onWarning: () => {}, ...options });
  rooms.push(room);
  await relay.flush();
  return room;
}

function updatesSent() {
  return relay.hostFrames.filter((frame) => frame.type === "member.update");
}

beforeEach(() => {
  relay = new FakeRelay({ codes: ["ABCD", "EFGH", "IJKL"] });
  delete (globalThis as Record<symbol, unknown>)[Symbol.for("hackbox.sdk.rooms")];
});

afterEach(() => {
  for (const room of rooms.splice(0)) room.dispose();
});

describe("createRoom", () => {
  it("creates a room and connects as its host", async () => {
    const room = await setup();
    expect(room.code).toBe("ABCD");
    expect(room.status.get()).toBe("live");
    expect(relay.hostConnections("ABCD")).toBe(1);
    expect(room.joinUrl).toBe("http://hackbox.test/?room=ABCD");
    expect(room.expiresAt).toBe(room.createdAt! + 24 * 60 * 60 * 1000);
  });

  it("shares one room between calls with the same key", async () => {
    const [a, b] = await Promise.all([setup({ key: "game" }), setup({ key: "game" })]);
    const c = await setup({ key: "game" });
    expect(a).toBe(b);
    expect(a).toBe(c);
    expect(relay.roomsCreated).toBe(1);
    expect(relay.hostConnections("ABCD")).toBe(1);
  });

  it("creates a fresh room for a key once the old one is disposed", async () => {
    const first = await setup({ key: "game" });
    first.dispose();
    const second = await setup({ key: "game" });
    expect(second).not.toBe(first);
    expect(second.code).toBe("EFGH");
  });

  it("resumes a saved room after a reload, if the relay still has it", async () => {
    const storage = new Map<string, string>();
    const store = {
      getItem: (k: string) => storage.get(k) ?? null,
      setItem: (k: string, v: string) => void storage.set(k, v),
      removeItem: (k: string) => void storage.delete(k),
    };
    const first = await setup({ key: "game", resume: true, storage: store });
    first.disconnect();

    // A page reload: the in-memory registry is gone, storage survives.
    delete (globalThis as Record<symbol, unknown>)[Symbol.for("hackbox.sdk.rooms")];
    const resumed = await setup({ key: "game", resume: true, storage: store });
    expect(resumed).not.toBe(first);
    expect(resumed.code).toBe(first.code);
    expect(resumed.hostId).toBe(first.hostId);
    expect(relay.roomsCreated).toBe(1);

    // Once the relay forgets it, the next load creates a new room.
    relay.expire(resumed.code);
    await relay.flush();
    delete (globalThis as Record<symbol, unknown>)[Symbol.for("hackbox.sdk.rooms")];
    const fresh = await setup({ key: "game", resume: true, storage: store });
    expect(fresh.code).toBe("EFGH");
  });

  it("keeps the saved room when the existence check fails, and drops it only on exists: false", async () => {
    const storage = new Map<string, string>();
    const store = {
      getItem: (k: string) => storage.get(k) ?? null,
      setItem: (k: string, v: string) => void storage.set(k, v),
      removeItem: (k: string) => void storage.delete(k),
    };
    const first = await setup({ key: "game", resume: true, storage: store });
    first.disconnect();
    const reload = () =>
      delete (globalThis as Record<symbol, unknown>)[Symbol.for("hackbox.sdk.rooms")];
    const probe = (fetch: typeof relay.fetch) => ({ ...relay.options(), fetch });

    // A network error during the reload must not move everyone to a new room.
    reload();
    const offline = await createRoom({
      ...probe(async (input, init) => {
        if (String(input).includes("/rooms/ABCD")) throw new TypeError("network down");
        return relay.fetch(input, init);
      }),
      onWarning: () => {},
      key: "game",
      resume: true,
      storage: store,
    });
    rooms.push(offline);
    expect(offline.code).toBe(first.code);
    expect(relay.roomsCreated).toBe(1);
    offline.disconnect();

    // Neither must a 5xx.
    reload();
    const flaky = await createRoom({
      ...probe(async (input, init) =>
        String(input).includes("/rooms/ABCD")
          ? new Response("oops", { status: 503 })
          : relay.fetch(input, init),
      ),
      onWarning: () => {},
      key: "game",
      resume: true,
      storage: store,
    });
    rooms.push(flaky);
    expect(flaky.code).toBe(first.code);
    expect(relay.roomsCreated).toBe(1);
  });

  it("throws a HackboxError when the api refuses", async () => {
    await expect(createRoom({ ...relay.options(), hostId: "" })).rejects.toMatchObject({
      name: "HackboxError",
      code: "create-failed",
    });
  });
});

describe("roster", () => {
  it("turns state.host snapshots into join / leave / return events", async () => {
    const room = await setup();
    const events: string[] = [];
    room.on("join", (p) => events.push(`join ${p.name}`));
    room.on("leave", (p) => events.push(`leave ${p.name}`));
    room.on("return", (p) => events.push(`return ${p.name}`));

    const ada = relay.join(room.code, { name: "Ada" });
    await relay.flush();
    ada.disconnect();
    await relay.flush();
    ada.connect();
    await relay.flush();

    expect(events).toEqual(["join ADA", "leave ADA", "return ADA"]);
    expect(room.online().map((p) => p.name)).toEqual(["ADA"]);
  });

  it("keeps player and map identity when nothing changed", async () => {
    const room = await setup();
    relay.join(room.code, { name: "Ada", id: "ada" });
    await relay.flush();
    const before = room.players.get();
    const grace = relay.join(room.code, { name: "Grace", id: "grace" });
    await relay.flush();
    const after = room.players.get();
    expect(after).not.toBe(before);
    expect(after.get("ada")).toBe(before.get("ada"));

    // A roster that changes nothing leaves the snapshot alone.
    grace.disconnect();
    grace.connect();
    await relay.flush();
    expect(room.players.get().get("ada")).toBe(before.get("ada"));
  });

  it("follows the Svelte store contract", async () => {
    const room = await setup();
    const seen: number[] = [];
    const stop = room.players.subscribe((players) => seen.push(players.size));
    relay.join(room.code, { name: "Ada" });
    await relay.flush();
    stop();
    expect(seen).toEqual([0, 1]);
  });
});

describe("show", () => {
  it("fills the room defaults into every screen", async () => {
    const room = await setup({
      defaults: {
        theme: { header: { background: "#e94560" }, main: { background: "#16213e" } },
        presets: { Answer: Button({ event: "answer", label: "", value: "" }) },
      },
    });
    const ada = relay.join(room.code, { name: "Ada", id: "ada" });
    await relay.flush();

    room.show("ada", {
      components: [Text({ text: "Hi" })],
      theme: { header: { color: "#fff" } },
    });
    await relay.flush();

    expect(ada.screen).toEqual({
      theme: { header: { background: "#e94560", color: "#fff" }, main: { background: "#16213e" } },
      ui: {
        header: { text: "ADA" },
        main: { align: "start", components: [{ type: "Text", props: { text: "Hi" } }] },
      },
      presets: { Answer: { type: "Button", props: { event: "answer", label: "", value: "" } } },
    });
  });

  it("sends players who'd see the same screen one frame", async () => {
    const room = await setup({ defaults: { header: "Round 1" } });
    relay.join(room.code, { id: "a" });
    relay.join(room.code, { id: "b" });
    relay.join(room.code, { id: "c" });
    await relay.flush();

    room.show(room.everyone(), (p) => ({
      components: [Text({ text: p.id === "c" ? "You're up" : "Wait" })],
    }));
    await relay.flush();

    const sent = updatesSent().map((f) => (f.payload as { to: unknown }).to);
    expect(sent).toEqual([["a", "b"], "c"]);
  });

  it("warns once about players who never joined", async () => {
    const onWarning = vi.fn();
    const room = await setup({ onWarning });
    room.show("ghost", { components: [] });
    room.show("ghost", { components: [] });
    expect(onWarning).toHaveBeenCalledTimes(1);
    expect(onWarning.mock.calls[0]![0]).toContain('"ghost"');
  });

  it("queues frames sent before the socket opens", async () => {
    const created = await createRoom({ ...relay.options() });
    rooms.push(created);
    created.reload();
    await relay.flush();
    expect(relay.hostFrames.map((f) => f.type)).toEqual(["reload"]);
  });
});

describe("messages", () => {
  it("delivers msg and change as PlayerMessages", async () => {
    const room = await setup();
    const ada = relay.join(room.code, { name: "Ada", id: "ada" });
    await relay.flush();
    const answers: unknown[] = [];
    room.onMessage("answer", (m) => answers.push([m.player.name, m.value, m.ms, m.type]));
    room.onMessage("answer", (m) => answers.push(["change", m.value]), "change");

    ada.change("answer", "A", 100);
    ada.submit("answer", "B", 250);
    ada.submit("other", "X", 1);
    await relay.flush();

    expect(answers).toEqual([
      ["change", "A"],
      ["ADA", "B", 250, "msg"],
    ]);
  });
});

describe("collect", () => {
  async function roundWith(names: string[]) {
    const room = await setup();
    const players = names.map((name) => relay.join(room.code, { name, id: name }));
    await relay.flush();
    return { room, players };
  }

  it("shows a screen, acknowledges, and resolves once everyone answered", async () => {
    const { room, players } = await roundWith(["ada", "grace"]);
    const round = room.collect<string>({
      event: "answer",
      screen: { components: [Button({ event: "answer", label: "A", value: "A" })] },
      acknowledge: (r) => ({ components: [Text({ text: `You said ${r.value}` })] }),
    });
    await relay.flush();
    expect(players[0]!.screen?.ui?.main?.components?.[0]?.type).toBe("Button");

    players[1]!.submit("answer", "B");
    players[1]!.submit("answer", "C"); // only the first answer counts
    players[0]!.submit("answer", "A");
    const result = await round;
    await relay.flush();

    expect(result.responses.map((r) => [r.player.id, r.value])).toEqual([
      ["grace", "B"],
      ["ada", "A"],
    ]);
    expect(result.timedOut).toBe(false);
    expect(result.missing).toEqual([]);
    expect(players[1]!.screen?.ui?.main?.components?.[0]?.props).toEqual({ text: "You said B" });
  });

  it("takes in-progress changes at the timeout", async () => {
    const { room, players } = await roundWith(["ada", "grace", "linus"]);
    const round = room.collect<string>({ event: "answer", timeoutMs: 30 });
    players[0]!.submit("answer", "A");
    players[1]!.change("answer", "draft");
    const result = await round;

    expect(result.timedOut).toBe(true);
    expect(result.byPlayer.get("ada")).toMatchObject({ value: "A", submitted: true });
    expect(result.byPlayer.get("grace")).toMatchObject({ value: "draft", submitted: false });
    expect(result.missing.map((p) => p.id)).toEqual(["linus"]);
  });

  it("finishes early with `until` (first to buzz)", async () => {
    const { room, players } = await roundWith(["ada", "grace"]);
    const round = room.collect({ event: "buzz", until: (r) => r.length === 1 });
    players[1]!.submit("buzz", null, 812);
    players[0]!.submit("buzz", null, 900);
    const result = await round;
    expect(result.responses.map((r) => [r.player.id, r.ms])).toEqual([["grace", 812]]);
  });

  it("rejects when aborted", async () => {
    const { room } = await roundWith(["ada"]);
    const controller = new AbortController();
    const round = room.collect({ event: "answer", signal: controller.signal });
    controller.abort(new Error("route left"));
    await expect(round).rejects.toThrow("route left");
  });

  it("rejects when the relay ends the room", async () => {
    const { room } = await roundWith(["ada"]);
    const round = room.collect({ event: "answer" });
    relay.expire(room.code);
    await expect(round).rejects.toMatchObject({ code: "room-expired" });
  });

  it("resolves immediately with nobody to ask", async () => {
    const room = await setup();
    await expect(room.collect({ event: "answer" })).resolves.toMatchObject({ responses: [] });
  });
});

describe("connection lifecycle", () => {
  it("ends for good on a terminal close, with a typed error", async () => {
    const room = await setup();
    const errors: string[] = [];
    room.on("error", (e) => errors.push(e.code));
    relay.expire(room.code);
    await relay.flush();
    await new Promise((r) => setTimeout(r, 50));

    expect(room.status.get()).toBe("ended");
    expect(room.error.get()?.code).toBe("room-expired");
    expect(errors).toEqual(["room-expired"]);
    expect(relay.socketsOpened).toBe(1);
  });

  it("reconnects after a transient drop", async () => {
    const room = await setup({ transport: { minReconnectDelayMs: 1 } });
    const statuses: string[] = [];
    room.on("status", (s) => statuses.push(s));
    relay.dropHosts(room.code);
    await relay.flush();
    await new Promise((r) => setTimeout(r, 20));
    await relay.flush();

    expect(statuses).toEqual(["reconnecting", "live"]);
    expect(relay.hostConnections(room.code)).toBe(1);
  });

  it("stays connected across a quick release and re-acquire (StrictMode)", async () => {
    const room = await setup({ lingerMs: 20 });
    const release = room.acquire();
    release();
    const releaseAgain = room.acquire();
    await new Promise((r) => setTimeout(r, 40));
    expect(room.status.get()).toBe("live");

    releaseAgain();
    await new Promise((r) => setTimeout(r, 40));
    expect(room.status.get()).toBe("closed");
    expect(relay.hostConnections(room.code)).toBe(0);

    room.acquire();
    await relay.flush();
    expect(room.status.get()).toBe("live");
  });

  it("connectRoom joins an existing room as its host", async () => {
    const room = await setup();
    room.disconnect();
    const again = connectRoom({ ...relay.options(), code: room.code, hostId: room.hostId });
    rooms.push(again);
    await relay.flush();
    expect(again.status.get()).toBe("live");
  });
});
