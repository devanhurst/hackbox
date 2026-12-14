---
title: List your game
description: Add your Hackbox game or tool to the games page with a pull request.
---

The [games page](/games/) is a short, hand-reviewed list of things that run on Hackbox. Adding yours takes one pull request.

## What qualifies

- It runs on Hackbox: a host connects to a room and drives players' phones.
- Someone can use it today: a web link, a download, or a release page that works.
- It's yours, or you have the author's blessing to list it.

Games are things people play. Tools and hosts are things that help you run or build games, such as a host that maps taps to keypresses.

## How to add it

1. Fork [devanhurst/hackbox](https://github.com/devanhurst/hackbox).
2. Add an object to `docs/data/games.json`:

```json
{
  "id": "my-game",
  "name": "My Game",
  "kind": "game",
  "description": "One or two sentences on what it is and how it plays.",
  "author": "Your Name",
  "authorUrl": "https://github.com/you",
  "url": "https://example.com/my-game",
  "platform": "Web",
  "tags": ["Trivia", "Party"],
  "added": "2026-12-13"
}
```

3. Open a pull request. The test suite checks the entry's shape and that the links are `https`.

| Field | Notes |
| --- | --- |
| `id` | Lowercase letters, digits and hyphens. Must be unique. |
| `kind` | `game` or `tool`. |
| `description` | Under 200 characters. |
| `url` | Where someone gets or plays it. Must be `https`. |
| `platform` | Where the host runs: `Web`, `Unity`, `Desktop (macOS, Windows)`, and so on. |
| `tags` | Up to four short labels. |
| `added` | The date you added it, as `YYYY-MM-DD`. |

Entries can be removed or changed on request, and links that stop working get taken down.
