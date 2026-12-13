---
title: Screens & rounds
description: Show complete screens, read player messages, and run rounds with collect().
---

## Room defaults

Every `member.update` [replaces a player's whole screen](/basics/concepts#state-is-a-full-replacement). Rather than resending your theme and presets every time, give the room **defaults** once:

```ts
import { Button, createRoom } from "@hackbox/host";

const room = await createRoom({
  defaults: {
    theme: {
      header: { color: "#fff", background: "#e94560", fontFamily: "Bungee" },
      main: { background: "#16213e" },
    },
    presets: {
      Answer: Button({ event: "answer", label: "", value: "", style: { width: "100%" } }),
    },
    header: (player) => player.name,
  },
});
```

Each screen you show is merged over them:

| Screen field | Without it | With it |
| --- | --- | --- |
| `header` | the default `header` (text, or a function of the player), else the player's name | replaces the header text |
| `components` | an empty screen | the components, top to bottom |
| `align` | the default `align`, else `"start"` | `"start"`, `"center"` or `"end"` |
| `theme` | the default theme | merged over the default, section by section |
| `presets` | the default presets | merged over the defaults, by name |

You can change `room.defaults` at any time; it applies from the next screen on.

## Showing screens

```ts
room.show(target, screen);
```

`target` is a player id, a `Player`, or any list of them — `room.everyone()`, `room.online()`, an array of ids:

```ts
room.show(room.online(), { header: "Get ready…", components: [Text({ text: "Next question in 3…" })] });
```

Pass a function to give each player their own screen. Players whose screens come out the same share one message on the wire:

```ts
room.show(room.everyone(), (player) => ({
  header: `${player.name} — ${scores[player.id]} pts`,
  components: [Text({ text: winners.has(player.id) ? "✅ Correct!" : "❌ It was **Mars**." })],
}));
```

Showing a screen to someone who never joined logs a warning: the relay ignores updates for unknown players.

To send a raw [member state](/basics/concepts#member-state) without the defaults, use `room.update(target, state)`. `room.reload()` reloads every player's page.

## Components

The SDK has a typed builder for every [component](/components/overview). Each returns a plain `{ type, props }` object:

```ts
import { Button, Buzzer, Choices, Range, Sort, Text, TextInput, preset } from "@hackbox/host";

Text({ text: "**Round 2**", style: { textAlign: "center" } });
Range({ event: "estimate", min: 0, max: 1000, step: 10 });
preset("Answer", { label: "Mars", value: "mars" }); // a preset from the room defaults
```

## Player messages

Interactive components send a [`msg`](/basics/concepts#msg-and-change) when a player submits and a `change` while they edit. Listen for one event by name:

```ts
room.onMessage<string>("answer", (message) => {
  message.player; // who sent it
  message.value; // the component's value
  message.ms; // milliseconds since the component appeared
});

room.onMessage("estimate", (message) => preview(message.value), "change");
```

Or listen to everything with `room.on("msg", …)` and `room.on("change", …)`. Every listener returns a function that removes it.

## Rounds with `collect()`

Most games are a loop of *ask → confirm → reveal*. `collect()` handles the first two:

```ts
const result = await room.collect<string>({
  event: "answer",
  screen: questionScreen,
  acknowledge: (answer) => ({ components: [Text({ text: `You answered **${answer.value}**` })] }),
  timeoutMs: 20_000,
});
```

| Option | |
| --- | --- |
| `event` | The component event to collect. |
| `players` | Who must answer. Default: everyone online when the round starts. |
| `screen` | Shown to those players when the round starts (a screen, or a function of the player). |
| `acknowledge` | Shown to each player as soon as their answer arrives. |
| `timeoutMs` | Stop waiting after this long. Default: wait for everyone. |
| `acceptChanges` | At the timeout, count a player's latest `change` as their answer. Default `true`. |
| `until` | Finish early: `(responses) => boolean`. |
| `signal` | An `AbortSignal` to cancel the round. |

Only a player's first answer counts. The promise resolves with:

- `responses` — in arrival order, each `{ player, value, ms, timestamp, submitted }`. Answers taken from a `change` at the timeout come last, with `submitted: false`.
- `byPlayer` — the same, keyed by player id.
- `missing` — the players who didn't answer.
- `timedOut` — whether the timer ended the round.

It rejects if the signal aborts or the room ends.

### First to buzz

```ts
const { responses } = await room.collect({
  event: "buzz",
  screen: { components: [Buzzer()] },
  until: (responses) => responses.length === 1,
});
const [first] = responses;
```
