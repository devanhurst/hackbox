import type { FetchLike, MemberState, WebSocketConstructor, WebSocketLike } from "../types.js";

// An in-memory stand-in for the Hackbox api + relay, for testing hosts without
// a network or a phone. It follows the public protocol (room creation, the
// `state.host` roster, `member.update` routing and replay, `msg`/`change`,
// terminal errors), but stores screens as sent rather than merged onto the
// relay's defaults.
//
//   const relay = new FakeRelay();
//   const room = await createRoom({ ...relay.options() });
//   const ada = relay.join(room.code, { name: "Ada" });
//   await relay.flush();
//   ada.submit("answer", "B");

const CONNECTING = 0;
const OPEN = 1;
const CLOSED = 3;

interface FakeMember {
  id: string;
  name: string;
  metadata: Record<string, unknown>;
  state: MemberState | null;
  connection: FakePlayer | null;
}

interface FakeRoom {
  code: string;
  hostId: string;
  twitchRequired: boolean;
  members: Map<string, FakeMember>;
  hosts: Set<FakeSocket>;
}

export interface FakeRelayOptions {
  /** Codes handed out by room creation, in order. Default: random 4-letter codes. */
  codes?: string[];
}

export class FakeRelay {
  readonly apiUrl = "http://hackbox.test/api";
  readonly relayUrl = "ws://hackbox.test";
  readonly playerUrl = "http://hackbox.test";
  readonly rooms = new Map<string, FakeRoom>();
  /** Every `POST /api/rooms` that created a room. */
  roomsCreated = 0;
  /** Every host WebSocket ever opened. */
  socketsOpened = 0;
  /** Every frame a host sent (keepalive pings excluded). */
  readonly hostFrames: { code: string; type: string; payload: unknown }[] = [];

  private readonly codes: string[];

  constructor(options: FakeRelayOptions = {}) {
    this.codes = [...(options.codes ?? [])];
  }

  /** Spread into `createRoom()` / `connectRoom()`. */
  options(): {
    apiUrl: string;
    relayUrl: string;
    playerUrl: string;
    fetch: FetchLike;
    WebSocket: WebSocketConstructor;
  } {
    return {
      apiUrl: this.apiUrl,
      relayUrl: this.relayUrl,
      playerUrl: this.playerUrl,
      fetch: this.fetch,
      WebSocket: this.WebSocket,
    };
  }

  /** Wait for every in-flight fake network delivery to land. */
  async flush(): Promise<void> {
    for (let i = 0; i < 5; i++) await new Promise((resolve) => setTimeout(resolve, 0));
  }

  /** Host connections currently open to a room. */
  hostConnections(code: string): number {
    return this.rooms.get(code.toUpperCase())?.hosts.size ?? 0;
  }

  /** Join a room as a player (or reconnect, with the same id). */
  join(code: string, options: { name?: string; id?: string } = {}): FakePlayer {
    return new FakePlayer(this, code.toUpperCase(), options.id ?? randomId(), options.name ?? "");
  }

  /** Expire a room as the relay's 24h alarm would. */
  expire(code: string): void {
    this.end(code.toUpperCase(), "This room has expired.");
  }

  /** Delete a room as an admin would. */
  delete(code: string): void {
    this.end(code.toUpperCase(), "This room has been deleted.");
  }

  /** Drop every host socket with a transient (non-terminal) close. */
  dropHosts(code: string): void {
    const room = this.rooms.get(code.toUpperCase());
    for (const socket of Array.from(room?.hosts ?? [])) socket.serverClose(1006, "network drop");
  }

  readonly fetch: FetchLike = async (input, init) => {
    const url = new URL(input);
    const respond = (status: number, body: unknown) => ({
      ok: status < 400,
      status,
      json: async () => body,
    });

    if (init?.method === "POST" && url.pathname === "/api/rooms") {
      const body = JSON.parse(init.body ?? "{}") as { hostId?: string; twitchRequired?: boolean };
      if (!body.hostId) return respond(400, { ok: false, error: "hostId required" });
      const code = this.codes.shift() ?? randomCode();
      this.rooms.set(code, {
        code,
        hostId: body.hostId,
        twitchRequired: Boolean(body.twitchRequired),
        members: new Map(),
        hosts: new Set(),
      });
      this.roomsCreated++;
      return respond(200, { ok: true, roomCode: code });
    }

    const match = /^\/api\/rooms\/([^/]+)$/.exec(url.pathname);
    if (match) {
      const room = this.rooms.get(decodeURIComponent(match[1]!).toUpperCase());
      return respond(
        200,
        room ? { exists: true, twitchRequired: room.twitchRequired } : { exists: false },
      );
    }

    return respond(404, { ok: false, error: "not found" });
  };

  /** A WebSocket class whose sockets connect to this relay. */
  readonly WebSocket: WebSocketConstructor = socketClassFor(this);

  // --- relay behaviour --------------------------------------------------------

  /** @internal */
  hostConnected(socket: FakeSocket, code: string, userId: string): void {
    const room = this.rooms.get(code);
    if (!room) return socket.serverFail("This room does not exist.");
    if (userId !== room.hostId) {
      return socket.serverFail(
        "FakeRelay only accepts host sockets; use relay.join() for players.",
      );
    }
    this.socketsOpened++;
    room.hosts.add(socket);
    this.sendRoster(room);
  }

  /** @internal */
  hostFrame(socket: FakeSocket, code: string, data: string): void {
    if (data === "ping") return socket.deliver("pong");
    const room = this.rooms.get(code);
    if (!room) return;
    let frame: { type?: string; payload?: unknown };
    try {
      frame = JSON.parse(data);
    } catch {
      return;
    }
    this.hostFrames.push({ code, type: String(frame.type), payload: frame.payload });

    if (frame.type === "member.update") {
      const { to, data: state } = (frame.payload ?? {}) as {
        to?: string | string[];
        data?: MemberState;
      };
      if (to === undefined || state === undefined) return;
      for (const id of [to].flat()) {
        const member = room.members.get(id);
        if (!member) continue;
        member.state = structuredClone(state);
        member.connection?.receive(member.state);
      }
    } else if (frame.type === "reload") {
      for (const member of room.members.values()) member.connection?.reloaded();
    }
  }

  /** @internal */
  hostClosed(socket: FakeSocket, code: string): void {
    this.rooms.get(code)?.hosts.delete(socket);
  }

  /** @internal */
  playerConnected(player: FakePlayer): string | null {
    const room = this.rooms.get(player.code);
    if (!room) return "This room does not exist.";
    let member = room.members.get(player.id);
    if (!member) {
      member = {
        id: player.id,
        name: player.name.toUpperCase(),
        metadata: {},
        state: null,
        connection: null,
      };
      room.members.set(player.id, member);
    }
    const previous = member.connection;
    member.connection = player;
    if (previous && previous !== player) previous.kicked("You have connected from another device.");
    if (member.state) player.receive(member.state);
    this.sendRoster(room);
    return null;
  }

  /** @internal */
  playerDisconnected(player: FakePlayer): void {
    const room = this.rooms.get(player.code);
    const member = room?.members.get(player.id);
    if (!room || member?.connection !== player) return;
    member.connection = null;
    this.sendRoster(room);
  }

  /** @internal */
  playerMessage(
    player: FakePlayer,
    type: "msg" | "change",
    message: Record<string, unknown>,
  ): void {
    const room = this.rooms.get(player.code);
    if (!room || room.members.get(player.id)?.connection !== player) return;
    const envelope = JSON.stringify({
      type,
      payload: { from: player.id, event: message.event, message, timestamp: Date.now() },
    });
    for (const host of room.hosts) host.deliver(envelope);
  }

  private sendRoster(room: FakeRoom): void {
    const members: Record<string, unknown> = {};
    for (const member of room.members.values()) {
      members[member.id] = {
        id: member.id,
        name: member.name,
        online: member.connection !== null,
        metadata: member.metadata,
      };
    }
    const envelope = JSON.stringify({ type: "state.host", payload: { members } });
    for (const host of room.hosts) host.deliver(envelope);
  }

  private end(code: string, message: string): void {
    const room = this.rooms.get(code);
    if (!room) return;
    this.rooms.delete(code);
    for (const host of Array.from(room.hosts)) host.serverFail(message);
    for (const member of room.members.values()) member.connection?.kicked(message);
  }
}

/** A simulated player on their phone. */
export class FakePlayer {
  /** The latest screen the host sent, or `null` before any. */
  screen: MemberState | null = null;
  /** Every screen received, oldest first. */
  readonly screens: MemberState[] = [];
  /** How many times the host reloaded this player's page. */
  reloads = 0;
  /** Set when the relay refused or evicted this player. */
  error: string | null = null;
  connected = false;
  private started: number = Date.now();

  constructor(
    private readonly relay: FakeRelay,
    readonly code: string,
    readonly id: string,
    readonly name: string,
  ) {
    this.connect();
  }

  /** Submit a component value (a `msg`). `ms` defaults to the time since the last screen. */
  submit(event: string, value: unknown, ms?: number): void {
    this.relay.playerMessage(this, "msg", { event, value, ms: ms ?? Date.now() - this.started });
  }

  /** Send an in-progress value (a `change`). */
  change(event: string, value: unknown, ms?: number): void {
    this.relay.playerMessage(this, "change", { event, value, ms: ms ?? Date.now() - this.started });
  }

  disconnect(): void {
    if (!this.connected) return;
    this.connected = false;
    this.relay.playerDisconnected(this);
  }

  /** Reconnect this player (the relay replays their last screen). */
  connect(): void {
    if (this.connected) return;
    const error = this.relay.playerConnected(this);
    this.error = error;
    this.connected = error === null;
  }

  /** @internal */
  receive(state: MemberState): void {
    this.screen = state;
    this.screens.push(state);
    this.started = Date.now();
  }

  /** @internal */
  reloaded(): void {
    this.reloads++;
  }

  /** @internal */
  kicked(message: string): void {
    this.connected = false;
    this.error = message;
  }
}

class FakeSocket implements WebSocketLike {
  readyState = CONNECTING;
  onopen: WebSocketLike["onopen"] = null;
  onmessage: WebSocketLike["onmessage"] = null;
  onclose: WebSocketLike["onclose"] = null;
  onerror: WebSocketLike["onerror"] = null;
  private readonly code: string;
  private readonly userId: string;

  constructor(
    private readonly relay: FakeRelay,
    url: string,
  ) {
    const parsed = new URL(url);
    const [prefix, code] = parsed.pathname.split("/").filter(Boolean);
    this.code = prefix === "r" && code ? code.toUpperCase() : "";
    this.userId = parsed.searchParams.get("userId") ?? "";
    setTimeout(() => {
      if (this.readyState !== CONNECTING) return;
      this.readyState = OPEN;
      this.onopen?.({});
      this.relay.hostConnected(this, this.code, this.userId);
    }, 0);
  }

  send(data: string): void {
    if (this.readyState !== OPEN) throw new Error("FakeSocket: send() while not open");
    setTimeout(() => {
      if (this.readyState === OPEN) this.relay.hostFrame(this, this.code, data);
    }, 0);
  }

  close(code = 1000, reason = ""): void {
    if (this.readyState === CLOSED) return;
    this.readyState = CLOSED;
    this.relay.hostClosed(this, this.code);
    setTimeout(() => this.onclose?.({ code, reason }), 0);
  }

  /** @internal Relay → host frame. */
  deliver(data: string): void {
    setTimeout(() => {
      if (this.readyState === OPEN) this.onmessage?.({ data });
    }, 0);
  }

  /** @internal Terminal error, as the relay's `fail()`. */
  serverFail(message: string): void {
    this.deliver(JSON.stringify({ type: "error", payload: { message } }));
    setTimeout(() => this.serverClose(4000, message), 0);
  }

  /** @internal */
  serverClose(code: number, reason: string): void {
    if (this.readyState === CLOSED) return;
    this.readyState = CLOSED;
    this.relay.hostClosed(this, this.code);
    setTimeout(() => this.onclose?.({ code, reason }), 0);
  }
}

function socketClassFor(relay: FakeRelay): WebSocketConstructor {
  return class extends FakeSocket {
    constructor(url: string) {
      super(relay, url);
    }
  };
}

function randomCode(): string {
  const letters = "ABCDEFGHJKLMNPQRSTUVWXYZ";
  let code = "";
  for (let i = 0; i < 4; i++) code += letters[Math.floor(Math.random() * letters.length)];
  return code;
}

function randomId(): string {
  return globalThis.crypto.randomUUID();
}
