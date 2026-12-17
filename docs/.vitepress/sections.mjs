// The docs' reading order: one group per content folder. The sidebar
// (config.mts) and the AI-readable exports (llms.mjs) both read this list, so
// a page added here shows up in both.

/** @type {{ text: string; dir: string; pages: string[] }[]} */
export const sections = [
  {
    text: "Getting started",
    dir: "basics",
    pages: ["getting-started", "build-with-ai", "concepts"],
  },
  {
    text: "Components",
    dir: "components",
    pages: ["overview", "text", "button", "buzzer", "text-input", "choices", "sort", "range"],
  },
  {
    text: "Advanced topics",
    dir: "advanced",
    pages: ["theming", "presets", "twitch", "errors-and-lifecycle", "best-practices"],
  },
  { text: "Tutorials & Playground", dir: "tutorials", pages: ["trivia-walkthrough", "playground"] },
  {
    text: "Unity SDK",
    dir: "unity-sdk",
    pages: ["getting-started", "players-and-messages", "screens", "lifecycle"],
  },
  {
    text: "JavaScript SDK",
    dir: "javascript-sdk",
    pages: ["getting-started", "screens-and-rounds", "frameworks", "lifecycle", "testing"],
  },
  { text: "Games", dir: "games", pages: ["index", "list-your-game"] },
];
