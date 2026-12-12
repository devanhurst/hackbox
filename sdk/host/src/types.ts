// Wire-level shapes. These mirror the relay's `MemberState`
// (relay/src/roomState.ts) and the documented public protocol — keep them in
// step with that file and with docs/content/1.basics/2.concepts.md.

/** A CSS-in-JS style object: any standard CSS property, camelCased. */
export type Style = Record<
  string,
  string | number | boolean | undefined | Record<string, string | number>
>;

/** A component on a player's screen: `{ type, props }`. */
export interface Component<P extends object = object> {
  type: string;
  props: P;
}

export type Align = "start" | "center" | "end";

export interface Theme {
  header?: {
    color?: string;
    background?: string;
    fontFamily?: string;
  };
  main?: {
    background?: string;
  };
}

/** The `data` of a `member.update`: a player's complete screen. */
export interface MemberState {
  theme?: Theme;
  ui?: {
    header?: { text?: string };
    main?: { align?: Align; components?: Component[] };
  };
  presets?: Record<string, Component>;
}

export interface TwitchIdentity {
  id: string;
  username: string;
  photo: string;
}

/** A player in the room's roster. Snapshots are immutable. */
export interface Player {
  readonly id: string;
  /** Display name, uppercased by the relay. */
  readonly name: string;
  readonly online: boolean;
  /** Present when the player logged in with Twitch. */
  readonly twitch?: TwitchIdentity;
  readonly metadata: Readonly<Record<string, unknown>>;
}

/** A `msg` (submitted) or `change` (in progress) from a player. */
export interface PlayerMessage<T = unknown> {
  type: "msg" | "change";
  /** The player, as the roster knew them when the message arrived. */
  player: Player;
  /** The component's `event` prop. */
  event: string;
  /** The component's value; its shape depends on the component. */
  value: T;
  /** Milliseconds from the component appearing to the interaction. */
  ms: number | undefined;
  /** Relay time when the message was received. */
  timestamp: number;
  /** The component's raw emission, as the relay forwarded it. */
  raw: Record<string, unknown>;
}

/**
 * - `idle`: not connected yet.
 * - `connecting` / `reconnecting`: opening a socket (after a transient drop, for `reconnecting`).
 * - `live`: connected.
 * - `closed`: disconnected on purpose; `connect()` resumes.
 * - `ended`: the relay ended the connection for good (room expired, deleted, ...). See `room.error`.
 */
export type ConnectionStatus = "idle" | "connecting" | "live" | "reconnecting" | "closed" | "ended";

/** The `fetch` subset the SDK uses, so any fetch implementation fits. */
export type FetchLike = (
  input: string,
  init?: { method?: string; headers?: Record<string, string>; body?: string },
) => Promise<{ ok: boolean; status: number; json(): Promise<unknown> }>;

// Method-style (bivariant) so the DOM's `(ev: MessageEvent) => any` handlers fit.
type Handler<E> = { bivarianceHack(event: E): void }["bivarianceHack"] | null;

/** The WebSocket subset the SDK uses: browsers, Node 22+, Bun, Deno and `ws` all fit. */
export interface WebSocketLike {
  readonly readyState: number;
  onopen: Handler<unknown>;
  onmessage: Handler<{ data: unknown }>;
  onclose: Handler<{ code: number; reason: string }>;
  onerror: Handler<unknown>;
  send(data: string): void;
  close(code?: number, reason?: string): void;
}

export type WebSocketConstructor = new (url: string) => WebSocketLike;
