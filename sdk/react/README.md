# @hackbox/react

React bindings for [`@hackbox/host`](https://www.npmjs.com/package/@hackbox/host). Works with React 18 and 19, in
StrictMode, and with server rendering (Next.js, Remix / React Router, Vite
SSR). Server renders and the first client render see an idle room with no
players.

```tsx
"use client";
import { HackboxProvider, useCreateRoom, usePlayers, useHackboxEvent } from "@hackbox/react";

export function Game() {
  const { room, error } = useCreateRoom({ resume: true, defaults: { theme } });
  if (error) return <p>Couldn't create a room.</p>;
  if (!room) return <p>Creating a room…</p>;
  return (
    <HackboxProvider room={room}>
      <h1>Join at {room.joinUrl}</h1>
      <Lobby />
    </HackboxProvider>
  );
}

function Lobby() {
  const players = usePlayers();
  useHackboxEvent("join", (player) => console.log(`${player.name} joined`));
  return (
    <ul>
      {[...players.values()].filter((p) => p.online).map((p) => <li key={p.id}>{p.name}</li>)}
    </ul>
  );
}
```

| Export | |
| --- | --- |
| `useCreateRoom(options)` | Creates or resumes a room on mount and keeps it connected while mounted. Returns `{ room, error, pending }`. StrictMode's double mount and hot reloads reuse the same room (`options.key`, default `"default"`). |
| `HackboxProvider` / `useRoom()` | Provide a room to a subtree, then read it. |
| `useStatus(room?)` | `"idle"`, `"connecting"`, `"live"`, `"reconnecting"`, `"closed"` or `"ended"`. |
| `usePlayers(room?)` | Every player who has joined, keyed by id. |
| `useRoomError(room?)` | The `HackboxError` that ended the connection, if any. |
| `useHackboxEvent(event, handler, room?)` | Subscribe while mounted. The handler can change on every render without resubscribing. |

Each hook uses the provider's room unless you pass one. Put the room high in
the tree, e.g. in a layout, so it survives route changes. In the Next.js App
Router, use these hooks in client components.

Full documentation: <https://hackbox.ca/docs/javascript-sdk/frameworks>.
