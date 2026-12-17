---
title: Getting started
description: Connect any WebSocket client to Hackbox in five short steps.
---

Hackbox speaks a small JSON-over-WebSocket protocol, so **any WebSocket client in any language can host a game** — no SDK required. This guide walks the whole loop: create a room, connect as the host, listen for players, and push UI to their screens.

::: tip Unity
Building in **Unity**? The [Unity SDK](/unity-sdk/getting-started) wraps this protocol in a C#-friendly API. You can still skim this page to understand what it's doing under the hood.
:::

::: tip JavaScript
Building in **JavaScript or TypeScript**? The [JavaScript SDK](/javascript-sdk/getting-started) handles rooms, reconnecting, players and rounds for you, with bindings for React, Vue and Svelte.
:::

::: tip Using an AI coding tool?
[Build with AI](/basics/build-with-ai) has a prompt to paste, a single-file starter game, and these docs as plain markdown for your tool to read.
:::

Want the bigger picture first? Read [Core concepts](/basics/concepts) for the mental model. Otherwise, dive in.

## 1. Create a room

Your host creates a room with a `POST` to `https://hackbox.ca/api/rooms`. Rooms are ephemeral — they stay open for 24 hours (see [Lifecycle](/advanced/errors-and-lifecycle#room-lifecycle)).

```json
// POST https://hackbox.ca/api/rooms
// Content-Type: application/json

// Body
{
  "hostId": "11111111-2222-3333-4444-555555555555", // A UUID you generate to identify your host. (required)
  "twitchRequired": false // Require players to log in with Twitch before joining. (optional, default: false)
}

// Response
{
  "ok": true,
  "roomCode": "HKBX"
}
```

Hold on to your `hostId` — it's a shared secret. Anyone who connects with it becomes the host of the room.

## 2. Connect as the host

Open a WebSocket to **`wss://hackbox.ca/r/<roomCode>`**, passing your `userId` as a query parameter. Connecting with the room's `hostId` is what makes you the host:

```
wss://hackbox.ca/r/HKBX?userId=11111111-2222-3333-4444-555555555555
```

Every frame on the wire — in both directions — is a JSON envelope:

```json
{
  "type": "<event-name>",
  "payload": <data>
}
```

`type` is the event name; `payload` is its data. That's the entire protocol — the rest of these docs just describe each event's payload.

::: tip
**Keepalive:** send a `ping` text frame every ~25 seconds; the server replies `pong`. This keeps the connection alive through network idle timeouts. See [Errors & lifecycle](/advanced/errors-and-lifecycle#keepalive).
:::

## 3. Listen for your players

As host, you'll receive a `state.host` event whenever the room's roster changes — a player joins, reconnects, or goes offline. The `payload.members` object is keyed by `userId`:

```json
{
  "type": "state.host",
  "payload": {
    "members": {
      "aaaa...": {
        "id": "aaaa...",
        "name": "DEV",
        "online": true
      },
      "bbbb...": {
        "id": "bbbb...",
        "name": "ASH",
        "online": false
      }
    }
  }
}
```

Players also send you events when they interact with their screen — `msg` when they submit, and `change` for in-progress edits. Both are covered in [Core concepts](/basics/concepts#events-from-players).

## 4. Send a player some UI

New players see a default "Hang tight!" screen until you push them something. Send a `member.update` to render UI on their device. Here's a single buzzer button:

```json
{
  "type": "member.update",
  "payload": {
    "to": "aaaa...", // a userId, or an array of userIds
    "data": {
      "ui": {
        "main": {
          "components": [
            {
              "type": "Button",
              "props": {
                "event": "buzz",
                "label": "Buzz in!",
                "value": "BUZZ"
              }
            }
          ]
        }
      }
    }
  }
}
```

::: warning
**Each `member.update` replaces that player's whole screen.** The `data` is merged onto a blank canvas, not onto what they're currently seeing — so always send the complete UI you want shown. This is the single most important thing to internalize; see [Core concepts](/basics/concepts#state-is-a-full-replacement).
:::

You can also force every player's client to reload with `{ "type": "reload" }`.

## 5. Receive your first event

When the player taps **Buzz in!**, your host receives a `msg`:

```json
{
  "type": "msg",
  "payload": {
    "from": "aaaa...",
    "event": "buzz",
    "message": {
      "event": "buzz",
      "value": "BUZZ",
      "ms": 1432
    },
    "timestamp": 1769260462112
  }
}
```

`message` is exactly what the component emitted: the `event` name, its `value`, and `ms` — the milliseconds since that component appeared on screen (a free reaction timer). That's the full round trip.

## Where to go next

- [**Core concepts**](/basics/concepts) — the room, the envelope, member state, and the full event catalog.
- [**Components**](/components/overview) — every UI component and its props.
- [**Theming & layout**](/advanced/theming) — colors, fonts, and headers.
- [**Build a trivia game**](/tutorials/trivia-walkthrough) — a complete worked example.
- [**Playground**](/tutorials/playground) — build UI payloads live against a real device.

## Migrating from the old socket.io endpoint

Older versions of Hackbox used a socket.io endpoint at `app.hackbox.ca`. **That server has been shut down** — hosts still pointing at it can no longer create rooms or connect, and there is no longer a fallback. Hackbox runs on raw WebSockets now, but the **event names and payloads are unchanged** — only the transport moved:

- Create rooms at `https://hackbox.ca/api/rooms` (was `https://app.hackbox.ca/rooms`).
- Connect to `wss://hackbox.ca/r/<roomCode>?userId=<hostId>` and exchange `{ type, payload }` envelopes instead of socket.io events.
- **Unity hosts:** update to the latest [Unity SDK](/unity-sdk/getting-started), which handles the new transport for you.
