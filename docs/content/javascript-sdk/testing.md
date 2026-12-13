---
title: Testing
description: Test your game against an in-memory relay with simulated players.
---

`@hackbox/host/testing` includes `FakeRelay`: an in-memory stand-in for the Hackbox API and relay. It follows the same protocol, so your game code runs unchanged, with simulated players instead of phones.

```ts
import { createRoom, Text } from "@hackbox/host";
import { FakeRelay } from "@hackbox/host/testing";
import { expect, test } from "vitest";

test("everyone gets the question, and answers are collected", async () => {
  const relay = new FakeRelay();
  const room = await createRoom({ ...relay.options() });

  const ada = relay.join(room.code, { name: "Ada" });
  const grace = relay.join(room.code, { name: "Grace" });
  await relay.flush();

  const round = room.collect({
    event: "answer",
    screen: { components: [Text({ text: "Which planet is the **Red Planet**?" })] },
  });
  await relay.flush();
  expect(ada.screen?.ui?.main?.components?.[0]).toMatchObject({ type: "Text" });

  ada.submit("answer", "mars");
  grace.submit("answer", "venus");
  const { responses } = await round;
  expect(responses.map((r) => r.value)).toEqual(["mars", "venus"]);
});
```

Deliveries are asynchronous, as on a real network: `await relay.flush()` lets them land.

## The relay

| | |
| --- | --- |
| `relay.options()` | Spread into `createRoom()` or `connectRoom()`. |
| `relay.join(code, { name?, id? })` | Join as a simulated player. Joining again with the same `id` reconnects that player. |
| `relay.flush()` | Wait for in-flight messages to land. |
| `relay.expire(code)` / `relay.delete(code)` | End a room, as the 24-hour expiry or an admin would. |
| `relay.dropHosts(code)` | Drop the host's connection briefly, to test reconnecting. |
| `relay.hostFrames` | Every message the host sent. |
| `relay.roomsCreated`, `relay.socketsOpened`, `relay.hostConnections(code)` | Counters, e.g. to check your UI creates only one room. |

## A simulated player

| | |
| --- | --- |
| `player.screen` | The last screen the host sent this player. `player.screens` has all of them. |
| `player.submit(event, value, ms?)` | Send a `msg`, as if they submitted a component. |
| `player.change(event, value, ms?)` | Send a `change`, as if they're still editing. |
| `player.disconnect()` / `player.connect()` | Go offline and come back. The relay replays their last screen. |
| `player.error` | Why the relay refused or removed the player, if it did. |

`FakeRelay` stores screens exactly as you sent them. The real relay also fills in its own defaults, so test what your game sends, not how the player client renders it.
