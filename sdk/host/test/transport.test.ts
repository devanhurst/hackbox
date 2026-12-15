import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { Transport } from "../src/transport.js";
import type { ConnectionStatus, WebSocketLike } from "../src/types.js";

// A hand-driven socket, to test the transport rules on their own.
class MockSocket implements WebSocketLike {
  static instances: MockSocket[] = [];
  readyState = 0;
  sent: string[] = [];
  onopen: WebSocketLike["onopen"] = null;
  onmessage: WebSocketLike["onmessage"] = null;
  onclose: WebSocketLike["onclose"] = null;
  onerror: WebSocketLike["onerror"] = null;

  constructor(readonly url: string) {
    MockSocket.instances.push(this);
  }
  send(data: string) {
    this.sent.push(data);
  }
  close() {
    this.readyState = 3;
  }
  open() {
    this.readyState = 1;
    this.onopen?.({});
  }
  receive(data: string) {
    this.onmessage?.({ data });
  }
  serverClose(code: number, reason = "") {
    this.readyState = 3;
    this.onclose?.({ code, reason });
  }
}

function setup() {
  const frames: [string, unknown][] = [];
  const statuses: ConnectionStatus[] = [];
  const fatal: string[] = [];
  const events: string[] = [];
  const transport = new Transport(
    { url: "wss://hackbox.test/r/ABCD?userId=h", WebSocket: MockSocket },
    {
      onFrame: (type, payload) => frames.push([type, payload]),
      onStatus: (s) => {
        statuses.push(s);
        events.push(`status:${s}`);
      },
      onFatal: (e) => {
        fatal.push(`${e.code}:${e.closeCode}`);
        events.push("fatal");
      },
    },
  );
  transport.open();
  return { transport, frames, statuses, fatal, events, socket: () => MockSocket.instances.at(-1)! };
}

beforeEach(() => {
  vi.useFakeTimers();
  MockSocket.instances = [];
});
afterEach(() => vi.useRealTimers());

describe("Transport", () => {
  it("speaks { type, payload } envelopes and ignores pong and garbage", () => {
    const { transport, frames, socket } = setup();
    socket().open();
    transport.send("member.update", { to: "a", data: {} });
    transport.send("reload");
    expect(socket().sent).toEqual([
      JSON.stringify({ type: "member.update", payload: { to: "a", data: {} } }),
      JSON.stringify({ type: "reload" }),
    ]);

    socket().receive("pong");
    socket().receive("not json");
    socket().receive(JSON.stringify({ payload: 1 }));
    socket().receive(JSON.stringify({ type: "state.host", payload: { members: {} } }));
    expect(frames).toEqual([["state.host", { members: {} }]]);
  });

  it("sends a keepalive ping every 25s while open", () => {
    const { socket } = setup();
    socket().open();
    vi.advanceTimersByTime(25_000);
    vi.advanceTimersByTime(25_000);
    expect(socket().sent).toEqual(["ping", "ping"]);
  });

  it("treats close codes >= 4000 as terminal, reporting the error frame's message", () => {
    const { statuses, fatal, events, socket } = setup();
    socket().open();
    socket().receive(
      JSON.stringify({ type: "error", payload: { message: "This room has been deleted." } }),
    );
    socket().serverClose(4000, "This room has been deleted.");
    vi.advanceTimersByTime(10_000);

    expect(fatal).toEqual(["room-deleted:4000"]);
    expect(statuses.at(-1)).toBe("ended");
    // The error is set before "ended" is announced, so a status listener can read it.
    expect(events.slice(-2)).toEqual(["fatal", "status:ended"]);
    expect(MockSocket.instances).toHaveLength(1);
  });

  it("reconnects after a transient close with backoff, then flushes queued frames", () => {
    const { transport, statuses, socket } = setup();
    socket().open();
    socket().serverClose(1006);
    transport.send("reload");
    expect(statuses.at(-1)).toBe("reconnecting");

    vi.advanceTimersByTime(250);
    expect(MockSocket.instances).toHaveLength(2);
    socket().open();
    expect(statuses.at(-1)).toBe("live");
    expect(socket().sent).toEqual([JSON.stringify({ type: "reload" })]);
  });

  it("retries a socket that never opens", () => {
    setup();
    vi.advanceTimersByTime(4_000);
    vi.advanceTimersByTime(250);
    expect(MockSocket.instances).toHaveLength(2);
  });

  it("close() stops for good until open() is called again", () => {
    const { transport, statuses, socket } = setup();
    socket().open();
    transport.close();
    vi.advanceTimersByTime(60_000);
    expect(statuses.at(-1)).toBe("closed");
    expect(MockSocket.instances).toHaveLength(1);
    transport.open();
    expect(MockSocket.instances).toHaveLength(2);
  });
});
