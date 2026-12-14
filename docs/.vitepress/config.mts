import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { defineConfig } from "vitepress";

const SITE = "https://hackbox.ca/docs";
const DESCRIPTION =
  "Hackbox is a real-time multiplayer platform and developer SDK for building interactive, host-driven experiences where players use their mobile devices as live controllers. Bring your own WebSocket-compatible host and Hackbox handles the realtime sync.";

// Sidebar: one group per content folder, in reading order. Page titles come
// from each page's frontmatter so they're written in one place.
const sections: { text: string; dir: string; pages: string[] }[] = [
  { text: "Getting started", dir: "basics", pages: ["getting-started", "concepts"] },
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

function pageTitle(dir: string, page: string): string {
  const source = readFileSync(resolve(__dirname, "../content", dir, `${page}.md`), "utf8");
  const title = /^title:\s*(.+)$/m.exec(source)?.[1]?.trim();
  if (!title) throw new Error(`content/${dir}/${page}.md needs a frontmatter title`);
  return title.replace(/^["']|["']$/g, "");
}

function sidebarGroups(groups: typeof sections) {
  return groups.map(({ text, dir, pages }) => ({
    text,
    items: pages.map((page) => ({
      text: pageTitle(dir, page),
      link: page === "index" ? `/${dir}/` : `/${dir}/${page}`,
    })),
  }));
}

export default defineConfig({
  title: "Hackbox",
  description: DESCRIPTION,
  lang: "en",
  // Served behind the hackbox.ca/docs* Worker route (see wrangler.toml), so the
  // whole site, links and assets included, lives under /docs.
  base: "/docs/",
  srcDir: "content",
  // wrangler's [assets] directory is ./dist and request paths map to files
  // literally, so emit into dist/docs to line up with the /docs/* URLs.
  outDir: "dist/docs",
  cleanUrls: true,
  lastUpdated: false,
  sitemap: { hostname: `${SITE}/` },
  head: [
    ["meta", { name: "theme-color", content: "#6d28d9" }],
    ["meta", { property: "og:site_name", content: "Hackbox" }],
    ["meta", { property: "og:type", content: "website" }],
  ],
  // A canonical URL per page, since the same content is reachable with and
  // without a trailing slash.
  transformHead({ pageData }) {
    const path = pageData.relativePath.replace(/(^|\/)index\.md$/, "$1").replace(/\.md$/, "");
    return [["link", { rel: "canonical", href: `${SITE}/${path}` }]];
  },
  themeConfig: {
    nav: [
      {
        text: "Build",
        link: "/basics/getting-started",
        activeMatch: "^/(basics|components|advanced|tutorials|unity-sdk|javascript-sdk)/",
      },
      { text: "Browse", link: "/games/", activeMatch: "^/games/" },
    ],
    // One sidebar per path: build pages get the build guides, games pages get
    // the games pages. The more specific key wins.
    sidebar: {
      "/games/": sidebarGroups(sections.filter(({ dir }) => dir === "games")),
      "/": sidebarGroups(sections.filter(({ dir }) => dir !== "games")),
    },
    socialLinks: [{ icon: "github", link: "https://github.com/devanhurst/hackbox" }],
    search: { provider: "local" },
    editLink: {
      pattern: "https://github.com/devanhurst/hackbox/edit/main/docs/content/:path",
      text: "Edit this page on GitHub",
    },
    outline: { level: [2, 3] },
  },
});
