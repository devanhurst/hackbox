---
title: Getting started
description: Build a Hackbox host in JavaScript or TypeScript with @hackbox/host.
---

Hackbox's protocol is small enough to speak from any language, but if your host runs JavaScript — a browser tab on the big screen, a Node or Bun process, a web game — the **JavaScript SDK** handles everything around it:

- **Rooms**: create one in a single call, or pick a room back up after a page reload.
- **Connection**: keepalives, reconnecting with backoff, and terminal errors as typed exceptions.
- **Players**: a live roster, plus `join` / `leave` / `return` events.
- **Screens**: room-wide themes and presets, so every screen you send is complete.
- **Rounds**: show a question, collect one answer per player, confirm each answer, handle the timer.
- **Testing**: an in-memory relay with simulated players, so you can test without phones.

It has no dependencies and runs in browsers, Node 22+, Bun and Deno. For React, Vue and Svelte there are small [framework bindings](/javascript-sdk/frameworks).

## Install

```bash
npm install @hackbox/host
```

## Create a room

```ts
import { createRoom, Text } from "@hackbox/host";

const room = await createRoom();

console.log(`Join with code ${room.code} at ${room.joinUrl}`);
```

`createRoom()` creates the room, connects to it as the host, and returns a `Room`. Show `room.code` (or `room.joinUrl`, which pre-fills the code) on your big screen.

## Greet players

The room keeps the roster for you and tells you when it changes:

```ts
room.on("join", (player) => {
  room.show(player, {
    header: "You're in!",
    components: [Text({ text: `Welcome, **${player.name}**! The game starts soon.` })],
  });
});
```

`room.show()` sends a player a screen. Every screen is a [full replacement](/basics/concepts#state-is-a-full-replacement), so the SDK fills the room's defaults (theme, presets, header) into each one for you — see [Screens & rounds](/javascript-sdk/screens-and-rounds).

## Run a round

```ts
import { Choices, Text } from "@hackbox/host";

const { responses, missing } = await room.collect<string>({
  event: "answer",
  timeoutMs: 20_000,
  screen: {
    header: "Question 1",
    components: [
      Text({ text: "Which planet is the **Red Planet**?" }),
      Choices({
        event: "answer",
        choices: [
          { label: "Venus", value: "venus" },
          { label: "Mars", value: "mars" },
        ],
      }),
    ],
  },
  acknowledge: (answer) => ({ components: [Text({ text: `Locked in: **${answer.value}**` })] }),
});

for (const { player, value, ms } of responses) {
  console.log(`${player.name} answered ${value} in ${ms}ms`);
}
```

`collect()` shows the question to everyone online, confirms each answer as it lands, and resolves when everyone has answered or the timer runs out.

## Developing locally

By default the SDK talks to `hackbox.ca`. To run against the Workers locally (see the repository README), point it at them:

```ts
const room = await createRoom({
  apiUrl: "http://localhost:8787/api",
  relayUrl: "ws://localhost:1999",
  playerUrl: "http://localhost:9001",
});
```

::: warning
**Where your host runs.** A host holds a WebSocket open for the whole game, so run it in a browser tab or a long-running process — not in a serverless function, which would be torn down mid-game. In apps that render on the server (Next.js, Nuxt, SvelteKit), create the room from client-side code; the [framework bindings](/javascript-sdk/frameworks) do this for you.
:::

## Next

- [**Screens & rounds**](/javascript-sdk/screens-and-rounds) — defaults, per-player screens, messages, and `collect()` in full.
- [**React, Vue & Svelte**](/javascript-sdk/frameworks) — hooks, composables and stores.
- [**Lifecycle & errors**](/javascript-sdk/lifecycle) — connection status, resuming rooms, and what ends a room.
- [**Testing**](/javascript-sdk/testing) — test your game against an in-memory relay.
