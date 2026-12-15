import { HackboxError } from "./errors.js";
import { DEFAULT_API_URL, Room, type ConnectionOptions, type RoomOptions } from "./room.js";
import type { ScreenDefaults } from "./screen.js";
import type { FetchLike } from "./types.js";

/** The `Storage` subset used to remember a room across reloads. */
export interface StorageLike {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
  removeItem(key: string): void;
}

export interface CreateRoomOptions extends ConnectionOptions {
  /** Require players to log in with Twitch. */
  twitchRequired?: boolean;
  /** Applied to every screen the room shows. */
  defaults?: ScreenDefaults;
  /** The host secret. Default: a fresh random UUID. */
  hostId?: string;
  /**
   * Calls with the same key share one room while it's alive: concurrent calls
   * share one request, and later calls get the same room back. This is what
   * keeps React StrictMode and hot reloads from creating duplicate rooms.
   */
  key?: string;
  /**
   * Remember the room (in `sessionStorage` by default) and reconnect to it on
   * the next page load, if the relay still has it. Default `false`.
   */
  resume?: boolean;
  /**
   * Where `resume` keeps the room. Default `sessionStorage`, which is per tab:
   * a host reopened in a new tab starts a new room. Pass `localStorage` to
   * resume across tabs and browser restarts.
   */
  storage?: StorageLike;
}

interface SavedRoom {
  code: string;
  hostId: string;
  createdAt?: number;
}

interface Registry {
  pending: Map<string, Promise<Room>>;
  rooms: Map<string, Room>;
}

// On globalThis, not in module scope, so a hot-reloaded copy of this module
// finds the rooms the previous copy created instead of opening new ones.
const REGISTRY = Symbol.for("hackbox.sdk.rooms");

function registry(): Registry {
  const holder = globalThis as { [REGISTRY]?: Registry };
  return (holder[REGISTRY] ??= { pending: new Map(), rooms: new Map() });
}

// The relay has forgotten the room; a saved copy is useless.
const GONE = new Set(["room-not-found", "room-expired", "room-deleted"]);

/**
 * Create a room and connect to it as the host.
 *
 * Call it from client-side code (an effect, `onMounted`, `onMount`), never
 * during server rendering: it makes network requests and opens a WebSocket.
 */
export function createRoom(options: CreateRoomOptions = {}): Promise<Room> {
  const { key } = options;
  if (key === undefined) return openRoom(options);

  const reg = registry();
  const live = reg.rooms.get(key);
  if (live && live.status.get() !== "ended") return Promise.resolve(live.connect());

  const pending = reg.pending.get(key);
  if (pending) return pending;

  const promise = openRoom(options);
  reg.pending.set(key, promise);
  const settle = () => {
    if (reg.pending.get(key) === promise) reg.pending.delete(key);
  };
  promise.then(settle, settle);
  return promise;
}

/** Connect as the host to a room you already have the code and host id for. */
export function connectRoom(options: RoomOptions): Room {
  return new Room(options).connect();
}

async function openRoom(options: CreateRoomOptions): Promise<Room> {
  const fetcher = options.fetch ?? defaultFetch();
  const apiUrl = (options.apiUrl ?? DEFAULT_API_URL).replace(/\/+$/, "");
  const storage = options.resume ? (options.storage ?? sessionStorageOrUndefined()) : undefined;
  const storageKey = `hackbox:room:${options.key ?? "default"}`;

  let saved = storage ? readSaved(storage, storageKey) : null;
  if (saved && (await roomIsGone(fetcher, apiUrl, saved))) {
    storage?.removeItem(storageKey);
    saved = null;
  }

  if (!saved) {
    const hostId = options.hostId ?? randomId();
    const code = await postRoom(fetcher, apiUrl, hostId, Boolean(options.twitchRequired));
    saved = { code, hostId, createdAt: Date.now() };
    storage?.setItem(storageKey, JSON.stringify(saved));
  }

  const room = new Room({ ...options, ...saved });
  const { key } = options;

  const forget = () => {
    if (key !== undefined && registry().rooms.get(key) === room) registry().rooms.delete(key);
    storage?.removeItem(storageKey);
  };
  room.onDispose(forget);
  room.on("error", (error) => {
    if (GONE.has(error.code)) forget();
  });
  if (key !== undefined) registry().rooms.set(key, room);

  return room.connect();
}

async function postRoom(
  fetcher: FetchLike,
  apiUrl: string,
  hostId: string,
  twitchRequired: boolean,
): Promise<string> {
  const response = await fetcher(`${apiUrl}/rooms`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ hostId, twitchRequired }),
  });
  const body = (await response.json().catch(() => null)) as {
    ok?: boolean;
    roomCode?: string;
    error?: string;
  } | null;
  if (!response.ok || !body?.ok || !body.roomCode) {
    throw new HackboxError(
      "create-failed",
      `Could not create a room: ${body?.error ?? `HTTP ${response.status}`}`,
    );
  }
  return body.roomCode;
}

/**
 * True only when the api explicitly says the room no longer exists. A network
 * error or a non-OK response proves nothing (a blip or a 5xx during a reload),
 * so the saved room is kept and the connection retries it.
 */
async function roomIsGone(fetcher: FetchLike, apiUrl: string, saved: SavedRoom): Promise<boolean> {
  try {
    const query = new URLSearchParams({ userId: saved.hostId });
    const response = await fetcher(`${apiUrl}/rooms/${encodeURIComponent(saved.code)}?${query}`);
    if (!response.ok) return false;
    const body = (await response.json()) as { exists?: unknown } | null;
    return body?.exists === false;
  } catch {
    return false;
  }
}

function readSaved(storage: StorageLike, key: string): SavedRoom | null {
  try {
    const value = JSON.parse(storage.getItem(key) ?? "null") as Partial<SavedRoom> | null;
    if (typeof value?.code === "string" && typeof value.hostId === "string") {
      return {
        code: value.code,
        hostId: value.hostId,
        ...(typeof value.createdAt === "number" ? { createdAt: value.createdAt } : {}),
      };
    }
  } catch {
    // Unreadable entry; start over.
  }
  return null;
}

function defaultFetch(): FetchLike {
  const fetcher = (globalThis as { fetch?: FetchLike }).fetch;
  if (!fetcher) throw new Error("[hackbox] No fetch implementation found. Pass `fetch`.");
  return (input, init) => fetcher(input, init);
}

function sessionStorageOrUndefined(): StorageLike | undefined {
  try {
    return (globalThis as { sessionStorage?: StorageLike }).sessionStorage;
  } catch {
    // Access can throw when storage is disabled.
    return undefined;
  }
}

/** A v4 UUID. `randomUUID` needs a secure context; `getRandomValues` doesn't. */
function randomId(): string {
  const cryptoApi = globalThis.crypto;
  if (typeof cryptoApi?.randomUUID === "function") return cryptoApi.randomUUID();
  const bytes = cryptoApi.getRandomValues(new Uint8Array(16));
  bytes[6] = (bytes[6]! & 0x0f) | 0x40;
  bytes[8] = (bytes[8]! & 0x3f) | 0x80;
  const hex = [...bytes].map((b) => b.toString(16).padStart(2, "0")).join("");
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
}
