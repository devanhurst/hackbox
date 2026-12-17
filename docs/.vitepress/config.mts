import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { defineConfig } from "vitepress";
import { writeLlmsFiles } from "./llms.mjs";
import { sections } from "./sections.mjs";

const SITE = "https://hackbox.ca/docs";
const DESCRIPTION =
  "Hackbox is a real-time multiplayer platform and developer SDK for building interactive, host-driven experiences where players use their mobile devices as live controllers. Bring your own WebSocket-compatible host and Hackbox handles the realtime sync.";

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
  // Plain-markdown copies of the docs for AI coding tools: llms.txt (an
  // index), llms-full.txt (every page in one file) and a .md beside each page.
  buildEnd: ({ outDir, srcDir }) =>
    writeLlmsFiles({ outDir, contentDir: srcDir, site: SITE, description: DESCRIPTION }),
  // Dark by default, like the player lobby; the toggle still offers light.
  appearance: "dark",
  head: [
    ["meta", { name: "theme-color", content: "#7c2fec" }],
    ["link", { rel: "preconnect", href: "https://fonts.googleapis.com" }],
    ["link", { rel: "preconnect", href: "https://fonts.gstatic.com", crossorigin: "" }],
    [
      "link",
      {
        rel: "stylesheet",
        href: "https://fonts.googleapis.com/css2?family=Fredoka+One&family=Nunito:wght@400;600;800&display=swap",
      },
    ],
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
    // The wordmark is always lowercase; prose (and the browser tab title) can say "Hackbox".
    siteTitle: "hackbox",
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
    socialLinks: [
      { icon: "github", link: "https://github.com/devanhurst/hackbox" },
      { icon: "discord", link: "https://discord.gg/skns6YEavV" },
    ],
    search: { provider: "local" },
    editLink: {
      pattern: "https://github.com/devanhurst/hackbox/edit/main/docs/content/:path",
      text: "Edit this page on GitHub",
    },
    outline: { level: [2, 3] },
  },
});
