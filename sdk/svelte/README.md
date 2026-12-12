# @hackbox/svelte

Svelte bindings for [`@hackbox/host`](https://www.npmjs.com/package/@hackbox/host), for Svelte 4 and 5 and
SvelteKit. A room's `status`, `players` and `error` already follow the Svelte
store contract, so `$players` works on them directly. This package adds room
creation tied to a component's lifetime, context, and stores that follow a
room that doesn't exist yet. Rooms are only created in the browser, so server
renders see an idle room with no players.

```svelte
<!-- +layout.svelte -->
<script lang="ts">
  import { createRoomStore, setRoomContext } from "@hackbox/svelte";

  const game = createRoomStore({ resume: true, defaults: { theme } });
  setRoomContext(game.room);
</script>

{#if $game.error}
  <p>Couldn't create a room.</p>
{:else if !$game.room}
  <p>Creating a room…</p>
{:else}
  <h1>Join at {$game.room.joinUrl}</h1>
  <slot />
{/if}
```

```svelte
<!-- Lobby.svelte -->
<script lang="ts">
  import { getRoomContext, onHackboxEvent, playersStore } from "@hackbox/svelte";

  const room = getRoomContext();
  const players = playersStore(room);
  onHackboxEvent(room, "join", (player) => console.log(`${player.name} joined`));
</script>

<ul>
  {#each [...$players.values()].filter((p) => p.online) as p (p.id)}<li>{p.name}</li>{/each}
</ul>
```

In Svelte 5 runes mode, read any of these stores with
`fromStore(store).current` (from `svelte/store`), or keep using `$store`.

| Export | |
| --- | --- |
| `createRoomStore(options)` | A store of `{ room, error, pending }` that creates or resumes a room on first subscribe and disconnects after the last unsubscribe. `.room` is a store of just the room. Calls share `options.key` (default `"default"`). |
| `setRoomContext(room)` / `getRoomContext()` | Provide a room, or a store of one, to descendants, then read it as a store. |
| `statusStore(room)` / `playersStore(room)` / `errorStore(room)` | Stores that follow a room, or a store of one, falling back to idle / empty / `null`. |
| `onHackboxEvent(room, event, handler)` | Subscribe until the component is destroyed. |
| `subscribeHackboxEvent(room, event, handler)` | The same, but returns the unsubscribe function, e.g. to return from `$effect`. |

Full documentation: <https://hackbox.ca/docs/javascript-sdk/frameworks>.
