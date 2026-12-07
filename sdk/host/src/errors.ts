export type HackboxErrorCode =
  | "room-not-found"
  | "room-closed"
  | "room-expired"
  | "room-deleted"
  | "replaced"
  | "missing-user-id"
  | "twitch-required"
  | "twitch-unverified"
  | "create-failed"
  | "unknown";

export class HackboxError extends Error {
  override name = "HackboxError";

  constructor(
    readonly code: HackboxErrorCode,
    message: string,
    /** The WebSocket close code, for errors that ended a connection. */
    readonly closeCode?: number,
  ) {
    super(message);
  }
}

// The relay's terminal `error` messages (relay/src/main.ts, documented in
// docs/content/3.advanced/4.errors-and-lifecycle.md). Matched by prefix so a
// reworded tail doesn't break the mapping.
const RELAY_MESSAGES: [prefix: string, code: HackboxErrorCode][] = [
  ["This room does not exist", "room-not-found"],
  ["Missing user id", "missing-user-id"],
  ["This room is closed", "room-closed"],
  ["Please log in with Twitch", "twitch-required"],
  ["Your Twitch login could not be verified", "twitch-unverified"],
  ["You have connected from another device", "replaced"],
  ["This room has expired", "room-expired"],
  ["This room has been deleted", "room-deleted"],
];

export function errorFromRelay(message: string, closeCode?: number): HackboxError {
  const match = RELAY_MESSAGES.find(([prefix]) => message.startsWith(prefix));
  return new HackboxError(match?.[1] ?? "unknown", message, closeCode);
}
