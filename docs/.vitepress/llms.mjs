// Plain-markdown exports of the docs for AI coding tools, following the
// llms.txt convention (https://llmstxt.org):
//
// - llms.txt       an index: what Hackbox is, the rules that matter most, and
//                  a link to every page.
// - llms-full.txt  every page, in reading order, in one file.
// - <page>.md      each page on its own, beside its HTML (basics/concepts.md).
//
// The sources are VitePress markdown, so this turns the VitePress-only syntax
// (frontmatter, ::: containers, <<< file includes, Vue components) into plain
// markdown, and makes site links absolute so they work outside the site.

import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { sections } from "./sections.mjs";

// The games pages are a directory of other people's games, not build docs.
const SKIPPED_DIRS = new Set(["games"]);

const CONTAINER_TITLES = {
  tip: "Tip",
  info: "Info",
  warning: "Warning",
  danger: "Danger",
  details: "Details",
};

/** Split `---` frontmatter off a page and read its title and description. */
export function parseFrontmatter(source) {
  const match = /^---\n([\s\S]*?)\n---\n?/.exec(source);
  if (!match) return { title: undefined, description: undefined, body: source };
  const field = (name) => {
    const value = new RegExp(`^${name}:\\s*(.+)$`, "m").exec(match[1])?.[1]?.trim();
    return value?.replace(/^["']|["']$/g, "");
  };
  return {
    title: field("title"),
    description: field("description"),
    body: source.slice(match[0].length),
  };
}

/** A site path (`/basics/concepts#x`, `/games/`) as an absolute link to its markdown copy. */
export function markdownUrl(site, path) {
  const [pathname, hash] = path.split("#");
  const page = pathname.endsWith("/") ? `${pathname}index` : pathname;
  return `${site}${page.replace(/\.md$/, "")}.md${hash ? `#${hash}` : ""}`;
}

/**
 * Turn one VitePress page body into plain markdown.
 *
 * @param {string} body the page without its frontmatter
 * @param {{ site: string; contentDir: string; htmlUrl: string }} context
 */
export function toPlainMarkdown(body, { site, contentDir, htmlUrl }) {
  const out = [];
  let fence = null; // the opening fence of the code block we're in, if any
  let quoting = false; // inside a ::: container, rendered as a blockquote

  for (const line of body.split("\n")) {
    const fenceMatch = /^\s*(`{3,}|~{3,})/.exec(line);
    if (fence) {
      if (fenceMatch && fenceMatch[1][0] === fence[0] && fenceMatch[1].length >= fence.length)
        fence = null;
      out.push(quoting ? `> ${line}` : line);
      continue;
    }
    if (fenceMatch) {
      fence = fenceMatch[1];
      out.push(quoting ? `> ${line}` : line);
      continue;
    }

    const open = /^:::\s*(\w+)\s*(.*)$/.exec(line);
    if (open && !quoting) {
      const kind = open[1];
      const title = open[2].trim() || CONTAINER_TITLES[kind] || kind;
      out.push(`> **${title}**`, ">");
      quoting = true;
      continue;
    }
    if (/^:::\s*$/.test(line) && quoting) {
      quoting = false;
      continue;
    }

    // <<< @/public/starter.html — a file included as a code block.
    const include = /^<<<\s*@\/(\S+?)(?:\{(\w+)\})?\s*$/.exec(line);
    if (include) {
      const file = readFileSync(resolve(contentDir, include[1]), "utf8").replace(/\n$/, "");
      const lang = include[2] ?? include[1].split(".").pop();
      out.push("```" + lang, ...file.split("\n"), "```");
      continue;
    }

    // A Vue component on its own line (<Playground />) only works on the site.
    if (/^<[A-Z][\w-]*(\s[^>]*)?\/?>\s*$/.test(line)) {
      out.push(`_(An interactive widget goes here: open ${htmlUrl} in a browser to use it.)_`);
      continue;
    }

    const linked = line.replace(/\]\((\/[^)\s]*)\)/g, (_, path) => `](${markdownUrl(site, path)})`);
    out.push(quoting ? (linked ? `> ${linked}` : ">") : linked);
  }

  return out
    .join("\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

/**
 * Build every export as a map of output path (relative to the site root) to
 * contents.
 *
 * @param {{ contentDir: string; site: string; description: string }} options
 *   `site` is the docs' public URL without a trailing slash.
 */
export function buildLlmsFiles({ contentDir, site, description }) {
  const files = new Map();
  const groups = [];

  for (const { text, dir, pages } of sections) {
    if (SKIPPED_DIRS.has(dir)) continue;
    const entries = [];
    for (const page of pages) {
      const path = `${dir}/${page}`;
      const source = readFileSync(join(contentDir, `${path}.md`), "utf8");
      const { title, description: summary, body } = parseFrontmatter(source);
      if (!title) throw new Error(`content/${path}.md needs a frontmatter title`);
      const htmlUrl = `${site}/${page === "index" ? `${dir}/` : path}`;
      const markdown = toPlainMarkdown(body, { site, contentDir, htmlUrl });
      const document = [
        `# ${title}`,
        summary ? `> ${summary}` : null,
        `Source: ${htmlUrl}`,
        markdown,
      ]
        .filter(Boolean)
        .join("\n\n");
      files.set(`${path}.md`, `${document}\n`);
      entries.push({ title, summary, url: markdownUrl(site, `/${path}`), document });
    }
    groups.push({ text, entries });
  }

  const index = [
    "# Hackbox",
    `> ${description}`,
    [
      "Hackbox gives a game the networking and hosting for phone controllers. A **host** (your game: a browser tab, a Node/Bun process, Unity, anything that speaks WebSocket) creates a room and shows its four-letter code; **players** open https://hackbox.ca on their phones, enter the code, and see whatever UI the host sends them. Their taps come back to the host as events. There's no server for you to run.",
      "",
      "Things to know before writing code:",
      "",
      "- In JavaScript or TypeScript, use the `@hackbox/host` SDK (npm, or `https://cdn.jsdelivr.net/npm/@hackbox/host@0.1/+esm` with no build step). Don't write your own WebSocket server or relay.",
      "- Every screen sent to a player **replaces** their whole screen. Always send the complete UI.",
      "- The host must stay connected for the whole game, so run it in a browser tab or a long-running process, never in a serverless function.",
      "- Players' phones only render the components in these docs (Text, Button, Buzzer, TextInput, Choices, Sort, Range). Game logic, scoring and the shared big-screen view live in the host.",
      `- A complete single-file starter game: ${site}/starter.html`,
    ].join("\n"),
    ...groups.map(
      ({ text, entries }) =>
        `## ${text}\n\n` +
        entries
          .map(({ title, summary, url }) => `- [${title}](${url})${summary ? `: ${summary}` : ""}`)
          .join("\n"),
    ),
    `## Optional\n\n- [Every page in one file](${site}/llms-full.txt): all of the above, concatenated.`,
  ].join("\n\n");
  files.set("llms.txt", `${index}\n`);

  const full = [
    `# Hackbox documentation\n\n> ${description}\n\nThe complete Hackbox docs in one file, in reading order. Index: ${site}/llms.txt`,
    ...groups.flatMap(({ entries }) => entries.map(({ document }) => document)),
  ].join("\n\n---\n\n");
  files.set("llms-full.txt", `${full}\n`);

  return files;
}

/** Write the exports into the built site (VitePress's buildEnd hook). */
export function writeLlmsFiles({ outDir, ...options }) {
  for (const [path, contents] of buildLlmsFiles(options)) {
    const target = join(outDir, path);
    mkdirSync(dirname(target), { recursive: true });
    writeFileSync(target, contents);
  }
}
