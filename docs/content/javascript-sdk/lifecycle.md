---
title: Lifecycle & errors
description: Connection status, reconnecting, resuming rooms, and what ends a room.
---

## Connection status

`room.status` is one of:

| Status | Meaning |
| --- | --- |
| `idle` | Not connected yet. |
| `connecting` | Opening the connection. |
| `live` | Connected. |
| `reconnecting` | The connection dropped; the SDK is reconnecting with a short backoff. |
| `closed` | You disconnected on purpose. `room.connect()` resumes. |
| `ended` | The relay ended the connection for good. See `room.error`. |

Read it with `room.status.get()`, or follow it with `room.status.subscribe(fn)` (called right away and on every change). `room.players` and `room.error` work the same way.

The SDK sends the [keepalive](/advanced/errors-and-lifecycle#keepalive) for you. Screens you show while the connection is reconnecting are queued and sent once it's back, and players keep seeing their [last screen](/advanced/errors-and-lifecycle#reconnecting-and-state-replay) in the meantime.

## Room events

```ts
room.on("join", (player) => {}); // a player joined for the first time
room.on("leave", (player) => {}); // a player went offline (they may come back)
room.on("return", (player) => {}); // an offline player reconnected
room.on("rename", (player, previousName) => {});
room.on("roster", (players) => {}); // the roster changed
room.on("msg", (message) => {}); // a player submitted
room.on("change", (message) => {}); // a player is editing
room.on("status", (status) => {});
room.on("error", (error) => {}); // the room ended
```

`room.players.get()` is every player who has joined, keyed by id — offline players included, since players don't "leave" a room. `room.online()` and `room.everyone()` return them as arrays. A `Player` is `{ id, name, online, twitch?, metadata }`; `twitch` is set for players who [logged in with Twitch](/advanced/twitch).

## Errors

When the relay [ends a connection](/advanced/errors-and-lifecycle#error-frames), the room's status becomes `ended`, and `room.error` and the `error` event carry a `HackboxError` whose `code` says why:

| `code` | Why |
| --- | --- |
| `room-expired` | The room reached its 24-hour limit. `room.expiresAt` says when that will be. |
| `room-deleted` | An admin deleted the room. |
| `room-not-found` | No room has that code. |
| `replaced` | Another connection opened with the same id. |
| `room-closed`, `twitch-required`, `twitch-unverified`, `missing-user-id` | Refusals that apply to players; you won't normally see them as a host. |

If `createRoom()` fails, it throws a `HackboxError` with code `create-failed`.

## Resuming after a reload

Pass `resume: true` and the SDK saves the room in `sessionStorage`. After a reload, `createRoom()` reconnects to the same room if the relay still has it, so players keep their seats. If the existence check can't be completed (you're offline, or the api returns an error), the saved room is kept and the connection retries; it is dropped only when the relay says the room is gone.

```ts
const room = await createRoom({ resume: true });
```

`sessionStorage` is per tab, so a host reopened in a new tab or after a browser restart starts a new room. Pass `storage: localStorage` to resume across tabs and restarts:

```ts
const room = await createRoom({ resume: true, storage: localStorage });
```

Your game state is your own to keep: the relay remembers players and their screens, not your scores.

## Connecting and disconnecting

- `room.disconnect()` closes the connection; `room.connect()` opens it again. The room itself lives on until it expires.
- `room.dispose()` disconnects and forgets the room, so the next `createRoom()` creates a new one.
- Calls to `createRoom()` with the same `key` share one room while it's alive. The framework bindings use this so remounts don't create duplicate rooms.
- `connectRoom({ code, hostId })` connects to a room you created elsewhere. Keep the `hostId` secret: anyone with it can host the room.
