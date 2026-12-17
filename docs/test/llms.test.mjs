import assert from "node:assert/strict";
import { fileURLToPath } from "node:url";
import { test } from "node:test";
import {
  buildLlmsFiles,
  markdownUrl,
  parseFrontmatter,
  toPlainMarkdown,
} from "../.vitepress/llms.mjs";
import { sections } from "../.vitepress/sections.mjs";

const SITE = "https://hackbox.ca/docs";
const contentDir = fileURLToPath(new URL("../content", import.meta.url));
const context = { site: SITE, contentDir, htmlUrl: `${SITE}/x/y` };
const files = buildLlmsFiles({ contentDir, site: SITE, description: "Test description." });

test("every build page gets a markdown copy and an index entry", () => {
  const index = files.get("llms.txt");
  for (const { dir, pages } of sections) {
    if (dir === "games") continue;
    for (const page of pages) {
      assert.ok(files.has(`${dir}/${page}.md`), `${dir}/${page}.md is missing`);
      assert.ok(
        index.includes(`(${SITE}/${dir}/${page}.md)`),
        `llms.txt doesn't link ${dir}/${page}`,
      );
    }
  }
});

test("llms-full.txt holds every page, and no VitePress-only syntax", () => {
  const full = files.get("llms-full.txt");
  for (const [path, contents] of files) {
    if (!path.endsWith(".md")) continue;
    const title = contents.split("\n")[0];
    assert.ok(full.includes(title), `llms-full.txt is missing ${path}`);
  }
  assert.doesNotMatch(full, /^:::/m);
  assert.doesNotMatch(full, /^<<</m);
  assert.doesNotMatch(full, /^<[A-Z]\w*.*\/>$/m);
  assert.doesNotMatch(full, /\]\(\/[^)]/, "a site-relative link was left in");
});

test("the starter is inlined into the Build with AI page", () => {
  const page = files.get("basics/build-with-ai.md");
  assert.match(page, /```html\n<!doctype html>/);
  assert.match(page, /cdn\.jsdelivr\.net\/npm\/@hackbox\/host@/);
});

test("parseFrontmatter reads title and description", () => {
  const { title, description, body } = parseFrontmatter(
    '---\ntitle: "Hi"\ndescription: There\n---\n\nBody',
  );
  assert.equal(title, "Hi");
  assert.equal(description, "There");
  assert.equal(body.trim(), "Body");
});

test("markdownUrl points at the .md copy, keeping anchors", () => {
  assert.equal(markdownUrl(SITE, "/basics/concepts#events"), `${SITE}/basics/concepts.md#events`);
  assert.equal(markdownUrl(SITE, "/games/"), `${SITE}/games/index.md`);
});

test("containers become blockquotes; fenced code is left alone", () => {
  const out = toPlainMarkdown(
    ["::: warning Careful", "Line one", "", "```js", "::: tip", "```", ":::", "after"].join("\n"),
    context,
  );
  assert.equal(
    out,
    ["> **Careful**", ">", "> Line one", ">", "> ```js", "> ::: tip", "> ```", "after"].join("\n"),
  );
});

test("components on their own line become a pointer to the live page", () => {
  assert.equal(
    toPlainMarkdown("<Playground />", context),
    `_(An interactive widget goes here: open ${SITE}/x/y in a browser to use it.)_`,
  );
});
