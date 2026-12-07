// @hackbox/host — build Hackbox hosts in JavaScript.
// No side effects at import time: safe to import during server rendering.

export { createRoom, connectRoom } from "./create.js";
export type { CreateRoomOptions, StorageLike } from "./create.js";
export { Room, DEFAULT_API_URL, DEFAULT_PLAYER_URL, DEFAULT_RELAY_URL } from "./room.js";
export type {
  CollectOptions,
  CollectResponse,
  CollectResult,
  ConnectionOptions,
  RoomEvents,
  RoomOptions,
  Target,
} from "./room.js";
export { composeScreen } from "./screen.js";
export type { Screen, ScreenDefaults } from "./screen.js";
export { HackboxError } from "./errors.js";
export type { HackboxErrorCode } from "./errors.js";
export type { Readable } from "./store.js";
export * from "./components.js";
export type * from "./types.js";
