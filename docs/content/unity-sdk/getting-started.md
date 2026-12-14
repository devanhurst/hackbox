---
title: Getting started
description: Host a Hackbox room from Unity with the hackbox-unity package.
---

The **Unity SDK** ([hackbox-unity](https://github.com/devanhurst/hackbox-unity)) wraps Hackbox's protocol in a Unity-friendly API, so a game can host a room without touching a WebSocket:

- **A `Host` component** that creates a room, connects, and reconnects.
- **Players as `Member` objects**, with join and kick events.
- **Messages as UnityEvents**: listen to everything, to one event name, or to one player.
- **Screens in C#**: themes, presets and states, built with a fluent builder API or configured in the inspector.
- **Standalone and WebGL** builds, using the platform's own WebSocket (no third-party socket library).

It needs **Unity 2019.3 or newer**, and pulls in `com.unity.nuget.newtonsoft-json` automatically.

## Install

In Unity, open **Window → Package Manager**, choose **+ → Add package from git URL…** and enter:

```text
https://github.com/devanhurst/hackbox-unity.git
```

The package is `com.atb.hackbox`. Everything lives in the `Hackbox` namespace (builders in `Hackbox.Builders`, themes and presets in `Hackbox.UI`).

## Add a host

1. Add an empty GameObject to your scene and attach the **Host** component.
2. Press Play. With **Connect On Start** ticked (the default) it creates a room and connects.
3. Read the room code from `host.RoomCode`, or from the `OnRoomCreated` / `OnRoomConnected` events.

Players join at `host.JoinRoomURL` (`https://hackbox.ca/?room=<code>`) or by typing the code at [hackbox.ca](https://hackbox.ca).

```csharp
using Hackbox;
using UnityEngine;

public class ShowRoomCode : MonoBehaviour
{
    [SerializeField] private Host host;

    private void OnEnable() => host.OnRoomConnected.AddListener(OnConnected);
    private void OnDisable() => host.OnRoomConnected.RemoveListener(OnConnected);

    private void OnConnected(string roomCode)
    {
        Debug.Log($"Join with code {roomCode} at {host.JoinRoomURL}");
    }
}
```

Host callbacks are raised on Unity's main thread, so it is safe to touch scene objects from them.

## Send a first screen

A player who joins sees a blank screen until the host sends one. Build a state and send it from `OnMemberJoined`:

```csharp
using Hackbox;
using Hackbox.Builders;
using Hackbox.UI;
using UnityEngine;

public class Welcome : MonoBehaviour
{
    [SerializeField] private Host host;

    private Theme theme;

    private void Awake()
    {
        theme = ThemeBuilder.Create("Welcome")
            .SetHeaderBackgroundColor(Color.white)
            .SetMainBackgroundColor(new Color(0.43f, 0.16f, 0.85f));
    }

    private void OnEnable() => host.OnMemberJoined.AddListener(OnJoined);
    private void OnDisable() => host.OnMemberJoined.RemoveListener(OnJoined);

    private void OnJoined(Member member)
    {
        State screen = StateBuilder.Create(theme)
            .SetHeaderText($"Hi {member.Name}!")
            .AddTextComponent("Waiting for the host to start…", "intro");

        host.UpdateMemberState(member, screen);
    }
}
```

::: warning A state needs a theme
A state with no theme can't be serialised, so the update fails. `StateBuilder.Create(theme)` and `new State(theme)` take one for that reason.
:::

State is a **full replacement**: every update replaces the player's whole screen, so always send the complete screen. See [Screens](/unity-sdk/screens) for components, presets and styling.

## Hear from players

Players' taps and typing arrive as messages. Each component names the event it raises, so a button created with the event `answer` raises `answer`:

```csharp
host.MessageEvents.AddListener("answer", message =>
{
    Debug.Log($"{message.Member.Name} chose {message.Value}");
});
```

See [Players & messages](/unity-sdk/players-and-messages).

## Next

- [Players & messages](/unity-sdk/players-and-messages): the roster, `Message`, per-event and per-player listeners, `MessageEventQueue`.
- [Screens](/unity-sdk/screens): themes, presets, components, and `StateAsset`.
- [Lifecycle & errors](/unity-sdk/lifecycle): connecting, reconnecting, resuming a room, and what ends one.

::: tip Under the hood
The package speaks the same [wire protocol](/basics/getting-started) as every other host. [Concepts](/basics/concepts) explains the room, host and player model the SDK builds on.
:::
