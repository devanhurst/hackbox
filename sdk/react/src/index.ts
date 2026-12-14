"use client";

import {
  createContext,
  createElement,
  useCallback,
  useContext,
  useEffect,
  useRef,
  useState,
  useSyncExternalStore,
  type ReactNode,
} from "react";
import {
  createRoom,
  type ConnectionStatus,
  type CreateRoomOptions,
  type HackboxError,
  type Player,
  type Readable,
  type Room,
  type RoomEvents,
} from "@hackbox/host";

// React bindings for @hackbox/host. Everything here is SSR-safe: nothing
// connects during render, and server renders see an idle room with no players
// (the same snapshot the client hydrates with).

const RoomContext = createContext<Room | null>(null);

/** Make a room available to `useRoom()` and the other hooks below. */
export function HackboxProvider(props: { room: Room | null; children?: ReactNode }) {
  return createElement(RoomContext.Provider, { value: props.room }, props.children);
}

/** The room from the nearest `HackboxProvider`, or `null`. */
export function useRoom(): Room | null {
  return useContext(RoomContext);
}

export interface CreateRoomState {
  room: Room | null;
  error: unknown;
  pending: boolean;
}

/**
 * Create (or resume) a room when the component mounts, and keep it connected
 * while mounted. StrictMode's double mount and hot reloads reuse the same room:
 * calls share `options.key` (default `"default"`).
 *
 * Options are read once, on mount; change `key` to switch rooms.
 */
export function useCreateRoom(options: CreateRoomOptions = {}): CreateRoomState {
  const key = options.key ?? "default";
  const optionsRef = useRef(options);
  optionsRef.current = options;
  const [state, setState] = useState<CreateRoomState>({ room: null, error: null, pending: true });

  useEffect(() => {
    let active = true;
    let release: (() => void) | undefined;
    setState((s) =>
      s.pending && !s.room && !s.error ? s : { room: null, error: null, pending: true },
    );

    createRoom({ ...optionsRef.current, key }).then(
      (room) => {
        // Hold the room even if this effect was already cleaned up, then let it
        // go: a StrictMode remount re-acquires it within the linger window.
        const releaseRoom = room.acquire();
        if (!active) {
          releaseRoom();
          return;
        }
        release = releaseRoom;
        setState({ room, error: null, pending: false });
      },
      (error: unknown) => {
        if (active) setState({ room: null, error, pending: false });
      },
    );

    return () => {
      active = false;
      release?.();
    };
  }, [key]);

  return state;
}

const EMPTY_PLAYERS: ReadonlyMap<string, Player> = new Map();
const noop = () => {};

function useReadable<T>(store: Readable<T> | undefined, fallback: T): T {
  const subscribe = useCallback(
    (onChange: () => void) => (store ? store.listen(onChange) : noop),
    [store],
  );
  return useSyncExternalStore(
    subscribe,
    () => (store ? store.get() : fallback),
    () => fallback,
  );
}

/** Resolve an explicit room argument, falling back to the provider's room. */
function useRoomArg(room: Room | null | undefined): Room | null {
  const fromContext = useRoom();
  return room === undefined ? fromContext : room;
}

/** The room's connection status; `"idle"` without a room and during server rendering. */
export function useStatus(room?: Room | null): ConnectionStatus {
  return useReadable(useRoomArg(room)?.status, "idle");
}

/** Every player who has joined, keyed by id. Filter `online` for who's connected. */
export function usePlayers(room?: Room | null): ReadonlyMap<string, Player> {
  return useReadable(useRoomArg(room)?.players, EMPTY_PLAYERS);
}

/** Why the relay ended the room's connection, if it did. */
export function useRoomError(room?: Room | null): HackboxError | null {
  return useReadable(useRoomArg(room)?.error, null);
}

/**
 * Listen for a room event while mounted. The handler can change on every
 * render without resubscribing.
 */
export function useHackboxEvent<K extends keyof RoomEvents>(
  event: K,
  handler: (...args: RoomEvents[K]) => void,
  room?: Room | null,
): void {
  const target = useRoomArg(room);
  const handlerRef = useRef(handler);
  useEffect(() => {
    handlerRef.current = handler;
  });
  useEffect(() => {
    if (!target) return;
    return target.on(event, (...args) => handlerRef.current(...args));
  }, [target, event]);
}
