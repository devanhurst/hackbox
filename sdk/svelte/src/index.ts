import { getContext, onDestroy, setContext } from "svelte";
import { derived, readable, type Readable as SvelteReadable } from "svelte/store";
import {
  createRoom,
  type ConnectionStatus,
  type CreateRoomOptions,
  type HackboxError,
  type Player,
  type Room,
  type RoomEvents,
} from "@hackbox/host";

// Svelte bindings for @hackbox/host. A room's own `status`, `players` and
// `error` already follow the Svelte store contract, so `$status` works on
// them directly:
//
//   const { status, players } = room;   // then $status, $players
//
// In Svelte 5 runes mode, wrap any store with `fromStore()` from svelte/store.
// These helpers add room creation tied to a store's lifetime, context, and
// stores that follow a room that doesn't exist yet. Rooms are only created in
// the browser, so server renders see an idle room with no players.

/** A room, or a store of one (`null` while there isn't one yet). */
export type RoomSource = Room | null | SvelteReadable<Room | null>;

export interface CreateRoomState {
  room: Room | null;
  error: unknown;
  pending: boolean;
}

export interface RoomStore extends SvelteReadable<CreateRoomState> {
  /** Just the room: `null` until it's ready. */
  room: SvelteReadable<Room | null>;
}

const INITIAL: CreateRoomState = { room: null, error: null, pending: true };

/**
 * A store that creates (or resumes) a room when it gets its first subscriber
 * and keeps it connected until the last one leaves. Calls share
 * `options.key` (default `"default"`), so remounts and hot reloads reuse the
 * same room. Does nothing during server rendering.
 */
export function createRoomStore(options: CreateRoomOptions = {}): RoomStore {
  const state = readable<CreateRoomState>(INITIAL, (set) => {
    if (typeof window === "undefined") return;
    let active = true;
    let release: (() => void) | undefined;

    createRoom({ ...options, key: options.key ?? "default" }).then(
      (room) => {
        const releaseRoom = room.acquire();
        if (!active) {
          releaseRoom();
          return;
        }
        release = releaseRoom;
        set({ room, error: null, pending: false });
      },
      (error: unknown) => {
        if (active) set({ room: null, error, pending: false });
      },
    );

    return () => {
      active = false;
      release?.();
      set(INITIAL);
    };
  });

  return { subscribe: state.subscribe, room: derived(state, (s) => s.room) };
}

const ROOM_KEY = Symbol.for("hackbox.svelte.room");

/** Make a room available to descendants. Call during component initialisation. */
export function setRoomContext(room: RoomSource): void {
  setContext(ROOM_KEY, toRoomStore(room));
}

/** The room set by an ancestor, as a store (`null` if none). Call during component initialisation. */
export function getRoomContext(): SvelteReadable<Room | null> {
  return getContext<SvelteReadable<Room | null> | undefined>(ROOM_KEY) ?? toRoomStore(null);
}

function isStore(source: RoomSource): source is SvelteReadable<Room | null> {
  return (
    typeof source === "object" &&
    source !== null &&
    "subscribe" in source &&
    typeof source.subscribe === "function"
  );
}

function toRoomStore(source: RoomSource): SvelteReadable<Room | null> {
  return isStore(source) ? source : readable(source);
}

/** Follow one of a room's stores, through a source that may change rooms. */
function follow<T>(
  source: RoomSource,
  select: (room: Room) => SvelteReadable<T>,
  fallback: T,
): SvelteReadable<T> {
  return derived<SvelteReadable<Room | null>, T>(
    toRoomStore(source),
    (room, set) => (room ? select(room).subscribe(set) : set(fallback)),
    fallback,
  );
}

const EMPTY_PLAYERS: ReadonlyMap<string, Player> = new Map();

/** The room's connection status; `"idle"` without a room. */
export function statusStore(source: RoomSource): SvelteReadable<ConnectionStatus> {
  return follow<ConnectionStatus>(source, (room) => room.status, "idle");
}

/** Every player who has joined, keyed by id. Filter `online` for who's connected. */
export function playersStore(source: RoomSource): SvelteReadable<ReadonlyMap<string, Player>> {
  return follow(source, (room) => room.players, EMPTY_PLAYERS);
}

/** Why the relay ended the room's connection, if it did. */
export function errorStore(source: RoomSource): SvelteReadable<HackboxError | null> {
  return follow<HackboxError | null>(source, (room) => room.error, null);
}

/**
 * Listen for a room event, following a source that may change rooms. Returns
 * an unsubscribe function (usable as a Svelte 5 `$effect` return value).
 */
export function subscribeHackboxEvent<K extends keyof RoomEvents>(
  source: RoomSource,
  event: K,
  handler: (...args: RoomEvents[K]) => void,
): () => void {
  let off: (() => void) | undefined;
  const unsubscribe = toRoomStore(source).subscribe((room) => {
    off?.();
    off = room?.on(event, handler);
  });
  return () => {
    unsubscribe();
    off?.();
    off = undefined;
  };
}

/** `subscribeHackboxEvent`, unsubscribed when the component is destroyed. Call during component initialisation. */
export function onHackboxEvent<K extends keyof RoomEvents>(
  source: RoomSource,
  event: K,
  handler: (...args: RoomEvents[K]) => void,
): void {
  onDestroy(subscribeHackboxEvent(source, event, handler));
}
