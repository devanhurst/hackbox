---
title: Screens
description: Build themes, presets and states in C#, or author them as assets in the inspector.
---

A player's screen is a **state**: a theme, a header, and an ordered list of components. This page maps the [member state](/basics/concepts) onto the C# types that build it.

| C# type | Is | Docs |
| --- | --- | --- |
| `Theme` | Default colours and sizes for the header and main area. | [Theming](/advanced/theming) |
| `Preset` | Reusable look and settings for one kind of component. | [Presets](/advanced/presets) |
| `UIComponent` | One thing on screen: a preset plus its own values. | [Components](/components/overview) |
| `State` | The whole screen: theme, header, main area, components. | |

All of them live in `Hackbox.UI` (builders in `Hackbox.Builders`).

::: warning State is a full replacement
Every `UpdateMemberState` replaces the player's entire screen. Send the complete screen each time, not just the part that changed. See [Concepts](/basics/concepts).
:::

## Sending a state

```csharp
host.UpdateMemberState(member, state);           // one player
host.UpdateMemberStates(members, state);         // a group, in one message
host.UpdateAllMemberStates(state);               // everyone
```

The state is serialised when it is sent, so build it, send it, and build a fresh one for the next screen. `member.State` holds the last state you sent that player, and the host re-sends it automatically after a reconnect.

## Builders

The builders in `Hackbox.Builders` are the quickest way to make screens in code. Every method returns the builder, and each builder converts to its result implicitly, so you can assign one straight to a `Theme`, `Preset` or `State`.

```csharp
using Hackbox;
using Hackbox.Builders;
using Hackbox.UI;
using UnityEngine;

// Build the theme and presets once...
Theme theme = ThemeBuilder.Create("Quiz")
    .SetHeaderBackgroundColor(Color.white)
    .SetHeaderColor(Color.black)
    .SetMainBackgroundColor(new Color(0.12f, 0.1f, 0.2f))
    .SetMainColor(Color.white);

Preset answerButton = PresetBuilder.Create("answer", Preset.PresetType.Button)
    .SetBackgroundColor(new Color(0.43f, 0.16f, 0.85f))
    .SetColor(Color.white)
    .SetBorderRadius(12f)
    .SetHeight(64f);

// ...then build a screen whenever you need one.
State question = StateBuilder.Create(theme)
    .SetHeaderText("Question 3")
    .AddTextComponent("Which planet is closest to the Sun?", "prompt")
    .AddButtonComponent(answerButton, "answer", "Mercury", "mercury", "a")
    .AddButtonComponent(answerButton, "answer", "Venus", "venus", "b")
    .AddButtonComponent(answerButton, "answer", "Earth", "earth", "c");

host.UpdateAllMemberStates(question);
```

### `ThemeBuilder`

`SetHeaderColor`, `SetHeaderBackground` (any CSS background), `SetHeaderBackgroundColor`, `SetHeaderBackgroundLinearGradient`, `SetHeaderBackgroundRadialGradient`, `SetHeaderBackgroundImage`, `SetHeaderMinimumHeight`/`SetHeaderMaximumHeight`, `SetHeaderFontFamily`, and the matching `SetMain…` methods for the main area, including `SetMainMinimumWidth`/`SetMainMaximumWidth`.

### `PresetBuilder`

`PresetBuilder.Create(name, type)` where the type is one of `Text`, `TextInput`, `Buzzer`, `Button`, `Choices`, `Range` or `Sort`, matching the [component catalogue](/components/overview).

- **Behaviour:** `SetEvent`, `SetLabel`, `SetText`, `SetType` (a text input's `type`, such as `number`), `SetMinimum`/`SetMaximum`/`SetRange`/`SetStep`, `SetPersistent`, `SetMultiSelect`, `SetChoices`, `SetSortOptions`, `SetSubmit`, `SetHover`.
- **Style:** `SetBackgroundColor` and gradients, `SetBorder`, `SetBorderRadius`, `SetColor`, `SetFontFamily`, `SetFontSize`, `SetGrid`, `SetHeight`, `SetWidth`, `SetMargin`, `SetPadding`, `SetAlignment`.

Most setters have a `string` overload that takes any CSS value (`SetHeight("20vh")`) and a numeric overload with a unit (`SetHeight(64f)`, `SetBorderRadius(12f, "px")`).

### `StateBuilder`

- **Header:** `SetHeaderText`, `SetHeaderColor`, `SetHeaderBackground…`, `SetHeaderMinimumHeight`, `SetHeaderMaximumHeight`.
- **Main area:** `SetMainAlignment`, `SetMainBackground…`, `SetMainMinimumWidth`, `SetMainMaximumWidth`.
- **Components:** `AddTextComponent`, `AddTextInputComponent`, `AddBuzzerComponent`, `AddButtonComponent`, `AddChoicesComponent`, `AddSortComponent`, `AddRangeComponent`.

Each `Add…Component` comes in two flavours:

- **With a preset**, as above: `AddButtonComponent(preset, eventName, label, value, name, …)`. The preset must be of the matching type.
- **Without one**: `AddButtonComponent(eventName, label, value, name, …)` creates a plain preset named after the component. Good for one-offs.

All of them take the same optional trailing arguments: a `key`, `styleOverrides` for this one component, and a `componentAction` callback that receives the new `UIComponent` for anything the builder doesn't cover.

`AddChoicesComponent` and `AddSortComponent` accept their options as `string[]` (label = value), `(string label, string value)[]` tuples, or parallel label and value arrays. Choices can also carry `keys`, keyboard shortcuts for players on a keyboard.

::: tip Preset names must be unique
Presets are sent to the player keyed by name, so two different presets with the same name overwrite each other. (The overloads without a preset name the preset after the component, so give those components distinct names.) Name every distinct preset, and reuse one `Preset` object for components that should look alike.
:::

## Changing a state you already have

A `State` can be modified in place before you send it again. This is handy for a screen that is mostly the same each round:

```csharp
state.HeaderText = "Round 4";
state.SetComponentText("prompt", "Which planet is the largest?");
state.SetComponentLabel("go", "Lock it in");
state.SetComponentParameterValue("timer", "max", 30);

host.UpdateAllMemberStates(state);
```

Components are addressed by their **name** or their index, and there are getters and setters for `text`, `label`, `value`, and any parameter or style parameter. `state.TryGetComponent(name, out var component)` returns the `UIComponent` itself.

Remember it is the same object everywhere you sent it: if two members share one `State` and you mutate it, you have changed both players' record of what they were shown. Copy first with `new State(state)` when you need a variation.

## Authoring in the inspector

You don't have to build screens in code. `Theme`, `Preset` and `StateAsset` are ScriptableObjects, so you can create them from **Assets → Create → Hackbox**, edit them with the custom inspectors (colour pickers, a JSON preview, parameter lists with help text), and assign them to fields on your own components:

```csharp
[SerializeField] private StateAsset lobbyScreen;

private void OnJoined(Member member)
{
    host.UpdateMemberState(member, lobbyScreen);   // StateAsset converts to State
}
```

Designers can then tune the lobby, countdown and results screens without a code change.

## Presets in code

If you prefer no builders, the underlying objects are plain and public:

```csharp
Theme theme = Theme.Create("Quiz");
Preset buzzer = Preset.Create("big-buzzer", Preset.PresetType.Buzzer);
buzzer.Add("event", "buzz");

State state = new State(theme) { HeaderText = "Ready?" };
state.Add("buzz", UIComponent.Create("buzz", buzzer));
```
