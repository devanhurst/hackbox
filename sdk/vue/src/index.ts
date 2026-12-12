import {
  computed,
  inject,
  onBeforeUnmount,
  onMounted,
  provide,
  ref,
  shallowRef,
  toValue,
  watch,
  type InjectionKey,
  type MaybeRefOrGetter,
  type Ref,
  type ShallowRef,
} from "vue";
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

// Vue bindings for @hackbox/host. SSR-safe: rooms are only created in
// `onMounted`, which never runs on the server, so server renders (Nuxt, Vite
// SSR) see an idle room with no players, matching what the client hydrates.

/** A room, a ref to one, or a getter. `null` while there isn't one yet. */
export type RoomSource = MaybeRefOrGetter<Room | null | undefined>;

const RoomKey: InjectionKey<Readonly<Ref<Room | null>>> = Symbol("hackbox.room");

/** Make a room available to `useRoom()` and the composables below, for this component's descendants. */
export function provideRoom(room: RoomSource): void {
  provide(
    RoomKey,
    computed(() => toValue(room) ?? null),
  );
}

/** The room provided by an ancestor, as a ref (`null` if none). */
export function useRoom(): Readonly<Ref<Room | null>> {
  return inject(RoomKey, () => shallowRef(null), true);
}

export interface CreateRoomState {
  room: Readonly<ShallowRef<Room | null>>;
  error: Readonly<ShallowRef<unknown>>;
  pending: Readonly<Ref<boolean>>;
}

/**
 * Create (or resume) a room when the component mounts, and keep it connected
 * until it unmounts. Calls share `options.key` (default `"default"`), so hot
 * reloads and remounts reuse the same room. Call from `setup()`.
 */
export function useCreateRoom(options: CreateRoomOptions = {}): CreateRoomState {
  const room = shallowRef<Room | null>(null);
  const error = shallowRef<unknown>(null);
  const pending = ref(true);
  let active = true;
  let release: (() => void) | undefined;

  onMounted(() => {
    createRoom({ ...options, key: options.key ?? "default" }).then(
      (created) => {
        const releaseRoom = created.acquire();
        if (!active) {
          releaseRoom();
          return;
        }
        release = releaseRoom;
        room.value = created;
        pending.value = false;
      },
      (reason: unknown) => {
        if (!active) return;
        error.value = reason;
        pending.value = false;
      },
    );
  });

  onBeforeUnmount(() => {
    active = false;
    release?.();
  });

  return { room, error, pending };
}

/** Resolve an explicit room source, falling back to the provided room. */
function resolveSource(room: RoomSource | undefined): RoomSource {
  return room === undefined ? useRoom() : room;
}

/** Mirror one of the room's stores into a ref, following the room as it changes. */
function useRoomStore<T>(
  room: RoomSource | undefined,
  select: (room: Room) => Readable<T>,
  fallback: T,
): Readonly<ShallowRef<T>> {
  const source = resolveSource(room);
  const value = shallowRef(fallback);
  watch(
    () => toValue(source),
    (current, _previous, onCleanup) => {
      if (!current) {
        value.value = fallback;
        return;
      }
      onCleanup(select(current).subscribe((next) => (value.value = next)));
    },
    { immediate: true },
  );
  return value;
}

const EMPTY_PLAYERS: ReadonlyMap<string, Player> = new Map();

/** The room's connection status; `"idle"` without a room and during server rendering. */
export function useStatus(room?: RoomSource): Readonly<ShallowRef<ConnectionStatus>> {
  return useRoomStore<ConnectionStatus>(room, (r) => r.status, "idle");
}

/** Every player who has joined, keyed by id. Filter `online` for who's connected. */
export function usePlayers(room?: RoomSource): Readonly<ShallowRef<ReadonlyMap<string, Player>>> {
  return useRoomStore(room, (r) => r.players, EMPTY_PLAYERS);
}

/** Why the relay ended the room's connection, if it did. */
export function useRoomError(room?: RoomSource): Readonly<ShallowRef<HackboxError | null>> {
  return useRoomStore<HackboxError | null>(room, (r) => r.error, null);
}

/** Listen for a room event until the component (or effect scope) is disposed. */
export function useHackboxEvent<K extends keyof RoomEvents>(
  event: K,
  handler: (...args: RoomEvents[K]) => void,
  room?: RoomSource,
): void {
  const source = resolveSource(room);
  watch(
    () => toValue(source),
    (current, _previous, onCleanup) => {
      if (current) onCleanup(current.on(event, handler));
    },
    { immediate: true },
  );
}
