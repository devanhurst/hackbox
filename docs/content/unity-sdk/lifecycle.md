---
title: Lifecycle & errors
description: Connecting, reconnecting, resuming a room after a restart, and what ends a room.
---

The `Host` does the connection housekeeping the [protocol](/advanced/errors-and-lifecycle) asks of every host: it sends a keepalive `ping` every 25 seconds, reconnects with exponential backoff (250 ms, doubling, capped at 10 s), and re-sends each player's last screen once it is back.

## Connection events

All of these are raised on Unity's main thread, with the room code:

| Event | When |
| --- | --- |
| `OnRoomCreated` | A new room was allocated. |
| `OnRoomConnected` | Connected to the room, including after a successful reconnect. |
| `OnRoomDisconnected` | The connection dropped, or you called `Disconnect()`. |
| `OnRoomReconnecting` | A reconnect attempt is starting. |
| `OnRoomReconnectFailed` | Reconnecting gave up. |
| `OnPingPong` | A keepalive went out, for a "connection is alive" indicator. |

And as state you can poll: `host.Connected`, `host.Connecting`, `host.Disconnected`, `host.RoomCode`, `host.UserID` and `host.JoinRoomURL`.

```csharp
host.OnRoomReconnecting.AddListener(_ => banner.Show("Reconnecting…"));
host.OnRoomConnected.AddListener(_ => banner.Hide());
```

`OnRoomConnected` can fire more than once in a session, so treat it as "the room is reachable" rather than "the game started".

## When to connect

Three checkboxes on the `Host` component control the Unity lifecycle:

| Option | Default | |
| --- | --- | --- |
| **Connect On Start** | on | Connect in `Start()`. Turn it off to connect from a menu button with `host.Connect()`. |
| **Reconnect On Enable** | on | Connect again if the component is re-enabled while disconnected. |
| **Disconnect On Disable** | off | Disconnect when the component is disabled. |

The host also disconnects when it is destroyed.

## Connecting by hand

```csharp
host.Connect();                       // create a room, or reuse the current one
host.Connect(forceNewRoom: true);     // always start a fresh room
host.Disconnect();
```

`Connect()` is a no-op while a connect is already in progress, so wiring it to a button is safe.

Set **Twitch Required** on the host to make the room [require Twitch sign-in](/advanced/twitch) from players.

## Resuming a room

A room outlives your game process. To keep the same code and players across a restart, tick **Reload Host**: in the Editor and in standalone builds the host remembers its room code and host id in a small file in Unity's temporary cache folder (one per **Host Name**, or per GameObject name if that is empty), checks the room still exists, and reconnects to it. If the room is gone, it quietly creates a new one.

To resume from a code you stored yourself, say after a crash or a scene reload:

```csharp
host.ConnectExisting(savedRoomCode, savedUserId);
```

You need both values: the host id is the shared secret that proves you own the room. Read them back from `host.RoomCode` and `host.UserID`. With either one empty, it falls back to `Connect()`.

WebGL builds can't write that file, so **Reload Host** does nothing there; persist the two values yourself and call `ConnectExisting`.

## What ends a room

Rooms are [temporary](/advanced/errors-and-lifecycle#room-lifecycle): an idle room expires after 24 hours unless it is made persistent, and an admin can close one. When the relay refuses or ends a connection on purpose it sends an error and closes with a terminal code (4000 or above), and the SDK stops retrying rather than hammering a room that is gone.

When that happens, start over with a fresh room, for example from a "new room" button, or when `OnRoomReconnectFailed` fires:

```csharp
host.Connect(forceNewRoom: true);
```

Players of the old room will need the new code, so show it again from `OnRoomCreated`.

## Debugging

The **Debugging** dropdown on the `Host` sets how much it logs to the Console:

- **Off**: only warnings and errors.
- **Minimal** (default): connection, room and player events, plus warnings and errors.
- **Full**: also every message in each direction, as raw JSON. This is the quickest way to see exactly what you sent a player.

::: tip Check what players see
The [Playground](/tutorials/playground) lets you send the same screens by hand and see what each component does, which is useful when a Unity-built state looks wrong.
:::
