# Hackbox Docs

The public documentation site for Hackbox (hackbox.ca/docs), built with
[VitePress](https://vitepress.dev). It is prerendered to static HTML and served by an
assets-only Cloudflare Worker.

## Layout

- `content/` — the pages, as Markdown. The folders (`basics`, `components`, `advanced`,
  `tutorials`, `unity-sdk`, `javascript-sdk`) become URL paths.
- `.vitepress/config.mts` — site config, including the **sidebar**: a new page has to be
  added to its section's `pages` list there to appear in the navigation. Page titles come from
  each page's frontmatter `title`.
- `.vitepress/theme/` — the theme: VitePress's default theme plus a page-title header and the
  `<Playground />` component.
- `components/` — the Vue components behind the playground (`Playground.vue`,
  `DeviceConnection.vue`), built on `@hackbox/host` and `@hackbox/vue`.

## Writing pages

Standard Markdown plus VitePress's extensions:

- Callouts: `::: tip`, `::: info` or `::: warning` (optionally with a title), closed with `:::`.
- Tabbed code blocks: wrap fences labelled like ` ```bash [React] ` in `::: code-group`.
- The interactive playground: `<Playground />`.

Absolute links such as `/basics/concepts#member-state` get the `/docs/` base added for you.
Heading anchors that start with a digit are prefixed with an underscore
(`#_1-create-a-room`).

## Development

From the repo root, `npm run dev` runs the client and the docs together. To run only the docs:

```bash
cd docs && npm run dev    # http://localhost:9002/docs/
```

```bash
npm -w hackbox-docs run build   # builds the SDK packages, then the site into dist/docs
```

The playground talks to the local Workers in dev (api on `:8787`, relay on `:1999`, player
client on `:9001`). Set `VITE_API_URL` and `VITE_RELAY_HOST` to point it elsewhere.

## Deployment

Workers Builds runs `npm run build` and deploys `dist/` with `wrangler.toml` (`hackbox.ca/docs*`).
VitePress writes to `dist/docs/`, so on-disk paths match the `/docs/*` URLs.
