import type { HackboxError } from "./errors.js";
import { composeScreen, type Screen, type ScreenDefaults } from "./screen.js";
import { readonly, writable, type Readable } from "./store.js";
import { Transport, type TransportOptions } from "./transport.js";
import type {
  ConnectionStatus,
  FetchLike,
  MemberState,
  Player,
  PlayerMessage,
  TwitchIdentity,
  WebSocketConstructor,
} from "./types.js";

export const DEFAULT_API_URL = "https://hackbox.ca/api";
export const DEFAULT_RELAY_URL = "wss://hackbox.ca";
export const DEFAULT_PLAYER_URL = "https://hackbox.ca";

/** Where Hackbox lives and how to reach it. Every field has a production default. */
export interface ConnectionOptions {
  /** Default `https://hackbox.ca/api`. Locally: `http://localhost:8787/api`. */
  apiUrl?: string;
  /** Default `wss://hackbox.ca`. Locally: `ws://localhost:1999`. */
  relayUrl?: string;
  /** Where players join, for `room.joinUrl`. Default `https://hackbox.ca`. */
  playerUrl?: string;
  fetch?: FetchLike;
  WebSocket?: WebSocketConstructor;
  /** Developer warnings (e.g. showing a screen to a player who never joined). Default `console.warn`. */
  onWarning?: (message: string) => void;
  /** How long a room stays connected after its last `acquire()` is released. Default 50ms. */
  lingerMs?: number;
  /** Keepalive and reconnect timing. The defaults match the relay's expectations. */
  transport?: Omit<TransportOptions, "url" | "WebSocket">;
}

export interface RoomOptions extends ConnectionOptions {
  code: string;
  /** The room's host secret. Never log or share it. */
  hostId: string;
  defaults?: ScreenDefaults;
  /** When the room was created, if known. Rooms expire 24h later. */
  createdAt?: number;
}

/** One player id, a player, or any iterable of them (an array, `players.values()`, ...). */
export type Target = string | Player | Iterable<string | Player>;

export interface RoomEvents {
  /** A player joined for the first time. */
  join: [player: Player];
  /** A player went offline. Players never "leave" a room; they may come back. */
  leave: [player: Player];
  /** An offline player reconnected. */
  return: [player: Player];
  rename: [player: Player, previousName: string];
  /** The roster changed. */
  roster: [players: ReadonlyMap<string, Player>];
  /** A player submitted. */
  msg: [message: PlayerMessage];
  /** A player is still editing (dragging a slider, typing, selecting). */
  change: [message: PlayerMessage];
  status: [status: ConnectionStatus];
  /** The relay ended the connection for good. */
  error: [error: HackboxError];
}

type Listener<K extends keyof RoomEvents> = (...args: RoomEvents[K]) => void;

export interface CollectResponse<T> {
  player: Player;
  value: T;
  ms: number | undefined;
  timestamp: number;
  /** `false` when taken from the player's latest `change` at the timeout. */
  submitted: boolean;
}

export interface CollectOptions<T> {
  /** The component event to collect. */
  event: string;
  /** Who must answer. Default: the players online when `collect()` is called. */
  players?: Target;
  /** Shown to the players when collection starts. */
  screen?: Screen | ((player: Player) => Screen);
  /** Stop waiting after this long. Default: wait for everyone. */
  timeoutMs?: number;
  signal?: AbortSignal;
  /** At the timeout, count a player's latest `change` as their answer. Default `true`. */
  acceptChanges?: boolean;
  /** Shown to each player as soon as their answer arrives. */
  acknowledge?: Screen | ((response: CollectResponse<T>) => Screen);
  /** Finish early, e.g. `(r) => r.length === 1` for "first to buzz". */
  until?: (responses: readonly CollectResponse<T>[]) => boolean;
}

export interface CollectResult<T> {
  /** In arrival order; answers taken from `change` come last, by time. */
  responses: CollectResponse<T>[];
  byPlayer: ReadonlyMap<string, CollectResponse<T>>;
  /** Players who didn't answer. */
  missing: Player[];
  timedOut: boolean;
}

interface RawMember {
  id: string;
  name?: string;
  online?: boolean;
  metadata?: Record<string, unknown>;
  twitchData?: TwitchIdentity;
}

const EMPTY_ROSTER: ReadonlyMap<string, Player> = new Map();

/**
 * A connection to a Hackbox room, as its host. Create one with `createRoom()`
 * or `connectRoom()`.
 */
export class Room {
  readonly code: string;
  readonly hostId: string;
  /** Link players can open to join (the lobby prefills the code). */
  readonly joinUrl: string;
  readonly createdAt: number | null;
  /** When the relay will expire the room (24h after creation), if known. */
  readonly expiresAt: number | null;

  readonly status: Readable<ConnectionStatus>;
  /** Every player who has joined, keyed by id, including offline ones. */
  readonly players: Readable<ReadonlyMap<string, Player>>;
  /** Why the relay ended the connection, once `status` is `ended`. */
  readonly error: Readable<HackboxError | null>;

  /** Applied to every screen `show()` sends. */
  defaults: ScreenDefaults;

  private readonly statusStore = writable<ConnectionStatus>("idle");
  private readonly playersStore = writable(EMPTY_ROSTER);
  private readonly errorStore = writable<HackboxError | null>(null);
  private readonly listeners = new Map<keyof RoomEvents, Set<unknown>>();
  private readonly transport: Transport;
  private readonly warn: (message: string) => void;
  private readonly lingerMs: number;
  private refs = 0;
  private lingerTimer: ReturnType<typeof setTimeout> | undefined;
  private rosterReceived = false;
  private readonly warned = new Set<string>();
  private readonly disposeHooks = new Set<() => void>();

  constructor(options: RoomOptions) {
    // Tell Vue's reactivity to leave rooms unproxied (as `markRaw` would) if
    // one lands in reactive state. Hold rooms in `shallowRef` for the types.
    Object.defineProperty(this, "__v_skip", { value: true });
    this.code = options.code.toUpperCase();
    this.hostId = options.hostId;
    this.defaults = options.defaults ?? {};
    this.createdAt = options.createdAt ?? null;
    this.expiresAt = this.createdAt === null ? null : this.createdAt + 24 * 60 * 60 * 1000;
    this.joinUrl = `${trimSlash(options.playerUrl ?? DEFAULT_PLAYER_URL)}/?room=${this.code}`;
    this.warn = options.onWarning ?? ((message) => console.warn(message));
    this.lingerMs = options.lingerMs ?? 50;

    this.status = readonly(this.statusStore);
    this.players = readonly(this.playersStore);
    this.error = readonly(this.errorStore);

    const relayUrl = trimSlash(options.relayUrl ?? DEFAULT_RELAY_URL);
    const query = new URLSearchParams({ userId: this.hostId });
    this.transport = new Transport(
      {
        ...options.transport,
        url: `${relayUrl}/r/${this.code}?${query}`,
        WebSocket: options.WebSocket,
      },
      {
        onFrame: (type, payload) => this.handleFrame(type, payload),
        onStatus: (status) => {
          if (status === this.statusStore.get()) return;
          this.statusStore.set(status);
          this.emit("status", status);
        },
        onFatal: (error) => {
          this.errorStore.set(error);
          this.emit("error", error);
        },
      },
    );
  }

  // --- connection -----------------------------------------------------------

  /** Open the connection (a no-op if already open). */
  connect(): this {
    clearTimeout(this.lingerTimer);
    this.transport.open();
    return this;
  }

  /** Close the connection. The room itself lives on; `connect()` resumes it. */
  disconnect(): void {
    clearTimeout(this.lingerTimer);
    this.transport.close();
  }

  /**
   * Hold the connection open; returns a release function. When the last holder
   * releases, the room disconnects after `lingerMs`, so a quick release and
   * re-acquire (React StrictMode, a route change) keeps a single socket.
   */
  acquire(): () => void {
    this.refs++;
    clearTimeout(this.lingerTimer);
    const status = this.statusStore.get();
    if (status === "idle" || status === "closed") this.connect();

    let released = false;
    return () => {
      if (released) return;
      released = true;
      this.refs--;
      if (this.refs > 0) return;
      clearTimeout(this.lingerTimer);
      this.lingerTimer = setTimeout(() => {
        if (this.refs === 0) this.disconnect();
      }, this.lingerMs);
    };
  }

  /**
   * Disconnect and forget this room: a later `createRoom()` with the same key
   * creates a new room instead of resuming this one. The relay keeps the room
   * until it expires.
   */
  dispose(): void {
    this.disconnect();
    for (const hook of Array.from(this.disposeHooks)) hook();
    this.disposeHooks.clear();
  }

  /** @internal Used by `createRoom()` to drop this room from its registry. */
  onDispose(hook: () => void): void {
    this.disposeHooks.add(hook);
  }

  // --- events ---------------------------------------------------------------

  /** Listen for a room event. Returns an unsubscribe function. */
  on<K extends keyof RoomEvents>(event: K, listener: Listener<K>): () => void {
    let set = this.listeners.get(event);
    if (!set) {
      set = new Set();
      this.listeners.set(event, set);
    }
    set.add(listener);
    return () => {
      set.delete(listener);
    };
  }

  /** Listen for one component event (`msg` by default; pass `"change"` for edits). */
  onMessage<T = unknown>(
    event: string,
    listener: (message: PlayerMessage<T>) => void,
    type: "msg" | "change" = "msg",
  ): () => void {
    return this.on(type, (message) => {
      if (message.event === event) listener(message as PlayerMessage<T>);
    });
  }

  // --- roster helpers -------------------------------------------------------

  /** Every player who has joined, online or not. */
  everyone(): Player[] {
    return [...this.playersStore.get().values()];
  }

  /** Players connected right now. */
  online(): Player[] {
    return this.everyone().filter((player) => player.online);
  }

  // --- sending --------------------------------------------------------------

  /**
   * Show a screen. The room's `defaults` fill in whatever the screen leaves
   * out, so every player gets a complete state. Pass a function for
   * per-player screens; players who'd see the same screen share one frame.
   */
  show(target: Target, screen: Screen | ((player: Player) => Screen)): void {
    const groups = new Map<string, { data: MemberState; ids: string[] }>();
    for (const id of this.resolveTargets(target)) {
      this.warnIfUnknown(id, "show");
      const player = this.playersStore.get().get(id) ?? unknownPlayer(id);
      const data = composeScreen(
        this.defaults,
        typeof screen === "function" ? screen(player) : screen,
        player,
      );
      const key = JSON.stringify(data);
      const group = groups.get(key);
      if (group) group.ids.push(id);
      else groups.set(key, { data, ids: [id] });
    }
    for (const { data, ids } of groups.values()) this.sendUpdate(ids, data);
  }

  /** Send a raw member state, without the room's defaults. It still replaces the whole screen. */
  update(target: Target, data: MemberState): void {
    const ids = this.resolveTargets(target);
    for (const id of ids) this.warnIfUnknown(id, "update");
    if (ids.length > 0) this.sendUpdate(ids, data);
  }

  /** Reload every connected player's page. */
  reload(): void {
    this.transport.send("reload");
  }

  /** Send any envelope. Prefer `show()`/`update()`/`reload()`. */
  send(type: string, payload?: unknown): void {
    this.transport.send(type, payload);
  }

  // --- rounds ---------------------------------------------------------------

  /**
   * Collect one answer per player for `event`: optionally show a screen,
   * acknowledge each answer, and stop when everyone answered, `until` says so,
   * or the timeout passes (taking in-progress `change` values by default).
   * Rejects if the signal aborts or the relay ends the room.
   */
  collect<T = unknown>(options: CollectOptions<T>): Promise<CollectResult<T>> {
    const { event, signal, timeoutMs, acknowledge, until } = options;
    const acceptChanges = options.acceptChanges ?? true;

    return new Promise<CollectResult<T>>((resolve, reject) => {
      if (signal?.aborted) {
        reject(signal.reason);
        return;
      }

      const ids = new Set(
        options.players === undefined
          ? this.online().map((player) => player.id)
          : this.resolveTargets(options.players),
      );
      const byPlayer = new Map<string, CollectResponse<T>>();
      const responses: CollectResponse<T>[] = [];
      const drafts = new Map<string, CollectResponse<T>>();
      const cleanups: (() => void)[] = [];
      let done = false;

      const stop = () => {
        done = true;
        for (const cleanup of cleanups) cleanup();
      };

      const finish = (timedOut: boolean) => {
        if (done) return;
        stop();
        if (timedOut && acceptChanges) {
          const late = [...drafts.values()]
            .filter((draft) => !byPlayer.has(draft.player.id))
            .sort((a, b) => a.timestamp - b.timestamp);
          for (const draft of late) {
            byPlayer.set(draft.player.id, draft);
            responses.push(draft);
          }
        }
        const roster = this.playersStore.get();
        const missing = [...ids]
          .filter((id) => !byPlayer.has(id))
          .map((id) => roster.get(id) ?? unknownPlayer(id));
        resolve({ responses, byPlayer, missing, timedOut });
      };

      const fail = (reason: unknown) => {
        if (done) return;
        stop();
        reject(reason);
      };

      const toResponse = (message: PlayerMessage, submitted: boolean): CollectResponse<T> => ({
        player: message.player,
        value: message.value as T,
        ms: message.ms,
        timestamp: message.timestamp,
        submitted,
      });

      cleanups.push(
        this.on("msg", (message) => {
          const id = message.player.id;
          if (message.event !== event || !ids.has(id) || byPlayer.has(id)) return;
          const response = toResponse(message, true);
          byPlayer.set(id, response);
          responses.push(response);
          if (acknowledge) {
            this.show(id, typeof acknowledge === "function" ? acknowledge(response) : acknowledge);
          }
          if (byPlayer.size === ids.size || until?.(responses)) finish(false);
        }),
      );

      if (acceptChanges) {
        cleanups.push(
          this.on("change", (message) => {
            const id = message.player.id;
            if (message.event !== event || !ids.has(id)) return;
            drafts.set(id, toResponse(message, false));
          }),
        );
      }

      cleanups.push(this.on("error", fail));

      if (timeoutMs !== undefined) {
        const timer = setTimeout(() => finish(true), timeoutMs);
        cleanups.push(() => clearTimeout(timer));
      }

      if (signal) {
        const onAbort = () => fail(signal.reason);
        signal.addEventListener("abort", onAbort, { once: true });
        cleanups.push(() => signal.removeEventListener("abort", onAbort));
      }

      if (options.screen && ids.size > 0) this.show(ids, options.screen);
      if (ids.size === 0) finish(false);
    });
  }

  // --- internals ------------------------------------------------------------

  private emit<K extends keyof RoomEvents>(event: K, ...args: RoomEvents[K]): void {
    const set = this.listeners.get(event);
    if (!set) return;
    // Iterate a copy: a listener may unsubscribe while we notify.
    for (const listener of Array.from(set)) {
      try {
        (listener as Listener<K>)(...args);
      } catch (error) {
        console.error(`[hackbox] "${event}" listener threw`, error);
      }
    }
  }

  private handleFrame(type: string, payload: unknown): void {
    if (type === "state.host") {
      this.applyRoster((payload as { members?: Record<string, RawMember> } | undefined)?.members);
      return;
    }
    if (type === "msg" || type === "change") {
      const frame = (payload ?? {}) as {
        from?: string;
        event?: string;
        message?: Record<string, unknown>;
        timestamp?: number;
      };
      if (typeof frame.from !== "string") return;
      const raw = frame.message ?? {};
      const message: PlayerMessage = {
        type,
        player: this.playersStore.get().get(frame.from) ?? unknownPlayer(frame.from),
        event:
          typeof frame.event === "string"
            ? frame.event
            : typeof raw.event === "string"
              ? raw.event
              : "",
        value: raw.value,
        ms: typeof raw.ms === "number" ? raw.ms : undefined,
        timestamp: frame.timestamp ?? Date.now(),
        raw,
      };
      this.emit(type, message);
    }
    // `error` frames precede a terminal close; the transport reports those.
  }

  private applyRoster(members: Record<string, RawMember> | undefined): void {
    const previous = this.playersStore.get();
    const next = new Map<string, Player>();
    const events: (() => void)[] = [];
    let changed = false;

    for (const raw of Object.values(members ?? {})) {
      if (!raw || typeof raw.id !== "string") continue;
      const player = toPlayer(raw);
      const old = previous.get(player.id);
      if (old && samePlayer(old, player)) {
        next.set(player.id, old);
        continue;
      }
      changed = true;
      next.set(player.id, player);
      if (!old) {
        events.push(() => this.emit("join", player));
        continue;
      }
      if (old.online !== player.online) {
        events.push(() => this.emit(player.online ? "return" : "leave", player));
      }
      if (old.name !== player.name) {
        events.push(() => this.emit("rename", player, old.name));
      }
    }

    this.rosterReceived = true;
    if (!changed && next.size === previous.size) return;
    this.playersStore.set(next);
    for (const fire of events) fire();
    this.emit("roster", next);
  }

  private sendUpdate(ids: string[], data: MemberState): void {
    this.transport.send("member.update", { to: ids.length === 1 ? ids[0] : ids, data });
  }

  private resolveTargets(target: Target): string[] {
    if (typeof target === "string") return [target];
    if (isPlayer(target)) return [target.id];
    const ids: string[] = [];
    for (const item of target) ids.push(typeof item === "string" ? item : item.id);
    return [...new Set(ids)];
  }

  private warnIfUnknown(id: string, method: string): void {
    if (!this.rosterReceived || this.playersStore.get().has(id) || this.warned.has(id)) return;
    this.warned.add(id);
    this.warn(
      `[hackbox] ${method}(): no player "${id}" has joined room ${this.code}; the relay ignores updates for players who haven't joined.`,
    );
  }
}

function isPlayer(target: Target): target is Player {
  return (
    typeof target === "object" && target !== null && "id" in target && !(Symbol.iterator in target)
  );
}

function toPlayer(raw: RawMember): Player {
  const player: Player = {
    id: raw.id,
    name: raw.name ?? "",
    online: Boolean(raw.online),
    metadata: raw.metadata ?? {},
    ...(raw.twitchData ? { twitch: raw.twitchData } : {}),
  };
  return Object.freeze(player);
}

function samePlayer(a: Player, b: Player): boolean {
  return (
    a.name === b.name &&
    a.online === b.online &&
    JSON.stringify(a.twitch) === JSON.stringify(b.twitch) &&
    JSON.stringify(a.metadata) === JSON.stringify(b.metadata)
  );
}

function unknownPlayer(id: string): Player {
  return Object.freeze({ id, name: "", online: false, metadata: {} });
}

function trimSlash(url: string): string {
  return url.replace(/\/+$/, "");
}
