# @hackbox/host

Build [Hackbox](https://hackbox.ca) hosts in JavaScript or TypeScript. Hackbox
renders the UI you describe on players' phones; this package handles the
room, the connection and the bookkeeping around it, so your code is just the
game.

- **Rooms**: create one in a single call, or resume one after a page reload.
- **Connection**: keepalive, reconnect with backoff, terminal errors as typed exceptions.
- **Players**: a live roster plus `join` / `leave` / `return` / `rename` events.
- **Screens**: room-wide theme, presets and header defaults, so every screen you send is complete.
- **Rounds**: `collect()` shows a question, gathers one answer per player, acknowledges each one and handles timeouts.
- **Testing**: an in-memory `FakeRelay` with simulated players.

It has no dependencies and runs in browsers, Node 22+, Bun and Deno. For
React, Vue and Svelte, see [`@hackbox/react`](https://www.npmjs.com/package/@hackbox/react), [`@hackbox/vue`](https://www.npmjs.com/package/@hackbox/vue)
and [`@hackbox/svelte`](https://www.npmjs.com/package/@hackbox/svelte). Full documentation: <https://hackbox.ca/docs/javascript-sdk/getting-started>.

## Quick start

```ts
import { createRoom, Button, Text } from "@hackbox/host";

const room = await createRoom({
  defaults: {
    theme: { header: { background: "#e94560" }, main: { background: "#16213e" } },
  },
});
console.log(`Join at ${room.joinUrl}`);

room.on("join", (player) => {
  room.show(player, { header: "Welcome!", components: [Text({ text: "Hang tight…" })] });
});

// Later: ask everyone online a question.
const { responses, missing } = await room.collect<string>({
  event: "answer",
  timeoutMs: 20_000,
  screen: {
    header: "Question 1",
    components: [
      Text({ text: "Which planet is the **Red Planet**?" }),
      Button({ event: "answer", label: "Venus", value: "venus" }),
      Button({ event: "answer", label: "Mars", value: "mars" }),
    ],
  },
  acknowledge: (r) => ({ components: [Text({ text: `You answered **${r.value}**.` })] }),
});
```

## Rooms

`createRoom(options)` creates a room and connects to it as the host. Options:

| Option | Default | |
| --- | --- | --- |
| `defaults` | `{}` | Theme, presets, header and alignment applied to every screen. |
| `twitchRequired` | `false` | Require players to log in with Twitch. |
| `key` | none | Calls with the same key share one room while it's alive. Use this in UI frameworks (the adapters do it for you). |
| `resume` | `false` | Save the room in `sessionStorage` and reconnect to it after a reload, if the relay still has it. |
| `hostId` | random UUID | The host secret. Never log or share it. |
| `apiUrl` / `relayUrl` / `playerUrl` | `hackbox.ca` | For local development: `http://localhost:8787/api` and `ws://localhost:1999`. |

`connectRoom({ code, hostId })` connects to a room you already have.

A `Room` exposes `code`, `joinUrl`, `expiresAt` (rooms live 24 hours), and
three reactive values: `status`, `players` and `error`. Each has `get()`,
`subscribe()` and `listen()`, and follows the Svelte store contract.

`room.disconnect()` closes the connection; `room.connect()` reopens it.
`room.dispose()` disconnects and forgets the room, so the next
`createRoom({ key })` makes a new one. The relay itself keeps the room until it
expires.

## Players

```ts
room.players.get();            // ReadonlyMap<id, Player>, including offline players
room.online();                 // Player[] connected now
room.on("join", (p) => …);     // first time a player joins
room.on("leave", (p) => …);    // went offline (they may come back)
room.on("return", (p) => …);   // came back online
```

A `Player` is an immutable snapshot: `{ id, name, online, twitch?, metadata }`.
Snapshots keep their identity until something about the player changes.

## Screens

Every `member.update` replaces a player's whole screen. `room.show()` fills
the room's `defaults` into whatever a screen leaves out, so nothing gets wiped
by accident:

```ts
room.show(target, { header, components, align, theme, presets });
room.show(room.everyone(), (player) => ({ header: `${player.name}: ${scores[player.id]}` }));
```

`target` is a player id, a `Player`, or any iterable of them. When a function
produces the same screen for several players, they share one frame. Showing a
screen to someone who never joined logs a warning, because the relay ignores
it. `room.update(target, memberState)` sends a raw state without defaults.

The component builders (`Text`, `Button`, `Buzzer`, `TextInput`, `Choices`,
`Sort`, `Range`, `preset`) return plain `{ type, props }` objects with typed
props. See the [component docs](https://hackbox.ca/docs/components/overview).

## Messages and rounds

```ts
room.onMessage<string>("answer", (m) => {
  m.player; m.value; m.ms; m.timestamp;
});
room.onMessage("guess", (m) => preview(m.value), "change"); // in-progress edits
```

`room.collect(options)` runs one round:

- `event`: the component event to collect.
- `players`: who must answer. Defaults to everyone online.
- `screen`: shown when the round starts.
- `acknowledge`: shown to each player as their answer lands.
- `timeoutMs`: stop waiting. At the timeout, each missing player's latest `change` counts (`acceptChanges: false` to disable).
- `until`: finish early, e.g. `(r) => r.length === 1` for first-to-buzz.
- `signal`: an `AbortSignal` to cancel.

It resolves with `{ responses, byPlayer, missing, timedOut }`. It rejects if
the signal aborts or the room ends.

## Errors

When the relay ends a connection for good, `room.status` becomes `"ended"`,
and `room.error` and the `error` event carry a `HackboxError` with a `code`:
`room-not-found`, `room-expired`, `room-deleted`, `room-closed`, `replaced`,
`twitch-required`, `twitch-unverified`, `missing-user-id`. A failed
`createRoom()` throws one with code `create-failed`. Transient drops reconnect
on their own, and frames sent in the meantime are queued.

## Server rendering

Importing the package has no side effects. `createRoom()` makes network
requests and opens a WebSocket, so call it from client-side code (an effect,
`onMounted`, `onMount`). A host needs a long-lived connection: run it in a
browser tab or a long-running process, not in a serverless function.

## Testing

```ts
import { createRoom } from "@hackbox/host";
import { FakeRelay } from "@hackbox/host/testing";

const relay = new FakeRelay();
const room = await createRoom({ ...relay.options() });
const ada = relay.join(room.code, { name: "Ada" });
await relay.flush();

ada.submit("answer", "mars");
ada.screen; // the last screen Ada received
relay.expire(room.code); // simulate the 24h expiry
```
