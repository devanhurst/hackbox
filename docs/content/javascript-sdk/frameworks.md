---
title: React, Vue & Svelte
description: Hooks, composables and stores for hosts built with a UI framework.
---

The framework packages wrap `@hackbox/host` so a room fits your framework's lifecycle:

- The room is created when a component mounts and stays connected while it's mounted.
- Room status and the player list are reactive.
- They're safe with server rendering (Next.js, Remix, Nuxt, SvelteKit): nothing connects on the server, and the server render shows an idle room with no players.
- React StrictMode's double mount and hot reloads during development reuse the same room instead of creating a new one.

::: code-group

```bash [React]
npm install @hackbox/host @hackbox/react
```

```bash [Vue]
npm install @hackbox/host @hackbox/vue
```

```bash [Svelte]
npm install @hackbox/host @hackbox/svelte
```
:::

## Create a room and list players

Create the room high in your component tree — in a layout, for example — so it survives route changes, and share it with the components below.

::: code-group

```tsx [React]
"use client";
import { HackboxProvider, useCreateRoom, usePlayers } from "@hackbox/react";

export function Game() {
  const { room, error } = useCreateRoom({ defaults: { theme } });
  if (error) return <p>Couldn't create a room.</p>;
  if (!room) return <p>Creating a room…</p>;
  return (
    <HackboxProvider room={room}>
      <h1>Join with code {room.code}</h1>
      <Lobby />
    </HackboxProvider>
  );
}

function Lobby() {
  const players = usePlayers();
  const online = [...players.values()].filter((p) => p.online);
  return <ul>{online.map((p) => <li key={p.id}>{p.name}</li>)}</ul>;
}
```

```vue [Vue]
<!-- Game.vue -->
<script setup lang="ts">
import { provideRoom, useCreateRoom } from "@hackbox/vue";

const { room, error } = useCreateRoom({ defaults: { theme } });
provideRoom(room);
</script>

<template>
  <p v-if="error">Couldn't create a room.</p>
  <p v-else-if="!room">Creating a room…</p>
  <template v-else>
    <h1>Join with code {{ room.code }}</h1>
    <Lobby />
  </template>
</template>

<!-- Lobby.vue -->
<script setup lang="ts">
import { computed } from "vue";
import { usePlayers } from "@hackbox/vue";

const players = usePlayers();
const online = computed(() => [...players.value.values()].filter((p) => p.online));
</script>

<template>
  <ul><li v-for="p in online" :key="p.id">{{ p.name }}</li></ul>
</template>
```

```svelte [Svelte]
<!-- +layout.svelte -->
<script lang="ts">
  import { createRoomStore, setRoomContext } from "@hackbox/svelte";

  const game = createRoomStore({ defaults: { theme } });
  setRoomContext(game.room);
</script>

{#if $game.error}
  <p>Couldn't create a room.</p>
{:else if !$game.room}
  <p>Creating a room…</p>
{:else}
  <h1>Join with code {$game.room.code}</h1>
  <slot />
{/if}

<!-- Lobby.svelte -->
<script lang="ts">
  import { getRoomContext, playersStore } from "@hackbox/svelte";

  const players = playersStore(getRoomContext());
</script>

<ul>
  {#each [...$players.values()].filter((p) => p.online) as p (p.id)}<li>{p.name}</li>{/each}
</ul>
```
:::

The room's options are read once, when it's created. Pass `resume: true` to reconnect to the same room after a page reload — see [Lifecycle & errors](/javascript-sdk/lifecycle#resuming-after-a-reload).

## Respond to room events

::: code-group

```tsx [React]
import { useHackboxEvent, useRoom } from "@hackbox/react";

const room = useRoom();
useHackboxEvent("join", (player) => {
  room?.show(player, welcomeScreen);
});
```

```ts [Vue]
import { useHackboxEvent, useRoom } from "@hackbox/vue";

const room = useRoom();
useHackboxEvent("join", (player) => {
  room.value?.show(player, welcomeScreen);
});
```

```ts [Svelte]
import { getRoomContext, onHackboxEvent } from "@hackbox/svelte";

const room = getRoomContext();
onHackboxEvent(room, "join", (player) => {
  $room?.show(player, welcomeScreen);
});
```
:::

The listener is removed when the component unmounts. Any [room event](/javascript-sdk/lifecycle#room-events) works.

## Reference

| | React | Vue | Svelte |
| --- | --- | --- | --- |
| Create a room for a component's lifetime | `useCreateRoom(options)` | `useCreateRoom(options)` | `createRoomStore(options)` |
| Share it with descendants | `<HackboxProvider room>` | `provideRoom(room)` | `setRoomContext(room)` |
| Read the shared room | `useRoom()` | `useRoom()` | `getRoomContext()` |
| Connection status | `useStatus()` | `useStatus()` | `statusStore(room)` |
| Players | `usePlayers()` | `usePlayers()` | `playersStore(room)` |
| Why the room ended | `useRoomError()` | `useRoomError()` | `errorStore(room)` |
| Listen for an event | `useHackboxEvent(event, fn)` | `useHackboxEvent(event, fn)` | `onHackboxEvent(room, event, fn)` |

In React and Vue, each hook uses the shared room unless you pass one as the last argument. In Vue you can pass a ref or a getter, and the composable follows it as it changes; keep rooms in `shallowRef`, not `ref`.

In Svelte, a room's own `status`, `players` and `error` are already stores, so `const { players } = room` and `$players` work directly. In runes mode, read any store with `fromStore(store).current` from `svelte/store`.
