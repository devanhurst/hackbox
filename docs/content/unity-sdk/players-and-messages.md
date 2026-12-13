---
title: Players & messages
description: The roster, join and kick events, and listening to what players send.
---

## Players are `Member`s

Every player in the room is a `Member`. The host keeps the roster for you:

| Member | |
| --- | --- |
| `UserID` | The player's stable id. Use it as a dictionary key. |
| `Name` | The display name they joined with. |
| `Twitch` | Twitch identity (`ID`, `UserName`, `AvatarURL`), or `null` unless the room [requires Twitch](/advanced/twitch). |
| `State` | The last screen you sent them. |

And on the host:

```csharp
host.AllMembers;                     // Member[]
host.HasMembers;                     // bool
host.GetMemberByID(userId);          // Member or null
host.GetMemberByName("Sam");         // case-insensitive, Member or null
```

### Joining and leaving

```csharp
host.OnMemberJoined.AddListener(member => Debug.Log($"{member.Name} joined"));
host.OnMemberKicked.AddListener(member => Debug.Log($"{member.Name} was removed"));
```

`OnMemberJoined` fires **once per player**, the first time they appear in the room. A player who reloads their page and reconnects is the same `Member` and doesn't fire it again, so send the opening screen from `OnMemberJoined` and rely on Hackbox to put it back in front of them after a reconnect.

`OnMemberKicked` fires when a player drops out of the room's roster.

## Messages

When a player presses a button, submits text or confirms a choice, you get a `Message`:

| Message | |
| --- | --- |
| `Member` | Who sent it. |
| `Event` | The event name configured on the component. |
| `Value` | The value as a string. A multi-select joins its values with commas. |
| `Values` | The value as a `string[]` (one item for a single value). |
| `Milliseconds` | How long after the component appeared on the player's screen they responded (`0` if absent). Handy for "fastest correct answer". |
| `Timestamp` | When it was received. |
| `ID` | A unique id for the message. |

### Three ways to listen

**Everything**, from every player:

```csharp
host.OnMessage.AddListener(message =>
{
    Debug.Log($"{message.Member.Name}: {message.Event} = {message.Value}");
});
```

**One event name**, from every player. This is usually what a game wants:

```csharp
host.MessageEvents.AddListener("answer", OnAnswer);

private void OnAnswer(Message message)
{
    scores.Submit(message.Member, message.Value, message.Milliseconds);
}
```

**One player**: each `Member` has the same `OnMessage` and `MessageEvents`:

```csharp
member.MessageEvents.AddListener("answer", OnSamsAnswer);
```

Remove listeners the same way you added them (`RemoveListener`, `RemoveAllListeners(eventName)`) when a round ends, or a late tap from the previous round will land in this round's handler.

### Live changes: `change`

While a player is typing or dragging a slider, Hackbox sends a debounced `change` event as the value moves, before any submit. It has its own set of listeners with the same shape:

```csharp
host.OnValueChange.AddListener(...);
host.ValueChangeEvents.AddListener("guess", message => preview.text = message.Value);
member.ValueChangeEvents.AddListener("guess", ...);
```

## `MessageEventQueue`: process messages in order

Events arrive whenever the player taps, which is not always when your game wants to look at them. **MessageEventQueue** is a component that collects messages and lets you pull them out on your schedule, for example "the first correct buzz wins":

1. Add a `MessageEventQueue` to a GameObject.
2. Set **Host** and the **Event Names** to capture (for example `buzz`). Leave **Members** empty to hear everyone, or fill it in to listen to only those players.
3. Tick **Clear On Enable** to start each round with an empty queue.

```csharp
[SerializeField] private MessageEventQueue buzzes;

private void Update()
{
    if (buzzes.HasMessages)
    {
        Message first = buzzes.Dequeue();   // or Peek() to look without removing
        Debug.Log($"{first.Member.Name} buzzed first");
        buzzes.Clear();
    }
}
```

The queue collects `msg` events (not `change`). Disabling the component stops it collecting, which makes enabling and disabling a handy "round is open" switch.
