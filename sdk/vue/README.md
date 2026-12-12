# @hackbox/vue

Vue 3 bindings for [`@hackbox/host`](https://www.npmjs.com/package/@hackbox/host). Safe with server rendering
(Nuxt, Vite SSR): rooms are only created in `onMounted`, so server renders see
an idle room with no players.

```vue
<script setup lang="ts">
import { provideRoom, useCreateRoom } from "@hackbox/vue";

const { room, error } = useCreateRoom({ resume: true, defaults: { theme } });
provideRoom(room);
</script>

<template>
  <p v-if="error">Couldn't create a room.</p>
  <p v-else-if="!room">Creating a room…</p>
  <template v-else>
    <h1>Join at {{ room.joinUrl }}</h1>
    <Lobby />
  </template>
</template>
```

```vue
<!-- Lobby.vue -->
<script setup lang="ts">
import { computed } from "vue";
import { useHackboxEvent, usePlayers } from "@hackbox/vue";

const players = usePlayers();
const online = computed(() => [...players.value.values()].filter((p) => p.online));
useHackboxEvent("join", (player) => console.log(`${player.name} joined`));
</script>

<template>
  <ul><li v-for="p in online" :key="p.id">{{ p.name }}</li></ul>
</template>
```

| Export | |
| --- | --- |
| `useCreateRoom(options)` | Creates or resumes a room on mount and keeps it connected until unmount. Returns refs `{ room, error, pending }`. Remounts and hot reloads reuse the same room (`options.key`, default `"default"`). |
| `provideRoom(room)` / `useRoom()` | Provide a room (or a ref or getter of one) to descendants, then read it. |
| `useStatus(room?)` | Ref of `"idle"`, `"connecting"`, `"live"`, `"reconnecting"`, `"closed"` or `"ended"`. |
| `usePlayers(room?)` | Ref of every player who has joined, keyed by id. |
| `useRoomError(room?)` | Ref of the `HackboxError` that ended the connection, if any. |
| `useHackboxEvent(event, handler, room?)` | Subscribe until the component unmounts. |

Each composable uses the provided room unless you pass one. Passing a ref or
getter makes it follow the room as it changes. Keep rooms in `shallowRef`,
not `ref`. Rooms opt out of Vue's deep reactivity, and a deep `ref` would get
their type wrong. In Nuxt, provide the room from a layout or `app.vue` so it
survives route changes.

Full documentation: <https://hackbox.ca/docs/javascript-sdk/frameworks>.
