---
title: Build with AI
description: Point Claude, Cursor, Copilot or any AI coding tool at Hackbox and have a working party game in minutes.
---

AI coding tools can write a whole party game for you. The part they tend to get wrong is the networking: they write a WebSocket server you then have to host, or a peer-to-peer setup that falls over on venue Wi-Fi. Hackbox takes care of that. Your AI writes the game, players join from their phones with a room code, and there's no server to run.

This page has everything you need to give your AI tool so it builds on Hackbox correctly.

## Start from one HTML file

[The starter](#the-starter) is a complete quiz game in one HTML file, with no install or build step. <a href="/docs/starter.html" target="_blank">Open it</a> and it shows a room code; join on your phone at **hackbox.ca** and play. Then <a href="/docs/starter.html" download="index.html">download it</a>, open it in your editor, and ask your AI to turn it into your game.

## Paste this prompt

Start a conversation in your AI tool with this, then describe your game underneath it:

```text
Build this game on Hackbox (https://hackbox.ca), which
handles the networking and hosting so players can use
their phones as controllers.

Before writing code, read
https://hackbox.ca/docs/llms-full.txt. Then:

- Use the @hackbox/host JavaScript SDK. In a plain HTML
  page, import it from
  https://cdn.jsdelivr.net/npm/@hackbox/host@0.1/+esm
  With a bundler, `npm install @hackbox/host`.
  Don't write a WebSocket server or relay.
- The page you build is the shared "big screen" (a
  laptop or TV). It creates the room and shows the room
  code large. Players join at hackbox.ca with that code;
  their phones only show the UI the game sends them.
- Every room.show() replaces a player's whole screen, so
  always send the complete screen.
- Use only the player components the docs list (Text,
  Button, Buzzer, TextInput, Choices, Sort, Range). Use
  room.collect() for rounds where everyone answers.
- Use createRoom({ resume: true }) so reloading the page
  keeps the same room.
- Game logic and scoring live in the host. Never run the
  host in a serverless function: it must stay connected
  for the whole game.

My game:
```

If your tool can't browse the web, download [llms-full.txt](https://hackbox.ca/docs/llms-full.txt) and attach it to the conversation instead.

## Keep it in your project

To make your AI tool follow these rules in every session, add them to the instructions file it reads: `CLAUDE.md` for Claude Code, `AGENTS.md` for Codex and others, `.cursor/rules` for Cursor, `.github/copilot-instructions.md` for Copilot.

```md
## Hackbox

This game uses Hackbox (https://hackbox.ca) for
multiplayer: players join on their phones with a room
code. Docs for AI tools:
https://hackbox.ca/docs/llms-full.txt
(or add .md to any docs page's URL).

- Use @hackbox/host. Never add a WebSocket server, relay
  or backend for multiplayer.
- room.show() replaces a player's whole screen; always
  send the complete screen.
- The host must stay connected for the whole game: a
  browser tab or a long-running process, never a
  serverless function.
- Test game logic without phones using FakeRelay from
  @hackbox/host/testing.
```

## Docs in AI-readable form

These docs are published as plain markdown for AI tools, following the [llms.txt](https://llmstxt.org) convention:

| URL | What it is |
| --- | --- |
| [hackbox.ca/docs/llms.txt](https://hackbox.ca/docs/llms.txt) | An index: the essentials and a link to every page. |
| [hackbox.ca/docs/llms-full.txt](https://hackbox.ca/docs/llms-full.txt) | Every page in one file. The best single thing to give an AI tool. |
| `hackbox.ca/docs/<page>.md` | Any page on its own: add `.md` to its URL, as in [concepts.md](https://hackbox.ca/docs/basics/concepts.md). |

## Tips for good results

- **Describe the game, not the networking.** "One player gets a secret word and types clues; everyone else types guesses, and the fastest right guess scores" works better than asking for multiplayer features.
- **Test on a real phone early.** Open the room code on your phone as soon as the first screen works; phone layouts are where AI-written UI goes wrong most often.
- **Prototype screens in the [Playground](/tutorials/playground)** and paste the JSON into your prompt when you want a specific look.
- **Ask for tests.** The SDK's [in-memory relay](/javascript-sdk/testing) lets your AI test rounds and scoring with simulated players, no phones needed.
- **Building in Unity?** Point your tool at the [Unity SDK](/unity-sdk/getting-started) pages instead of the JavaScript ones.

## The starter

The complete file. Change `QUESTIONS` for a different quiz, or `playRound()` for a different game.

<<< @/public/starter.html
