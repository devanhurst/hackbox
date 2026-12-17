import { mount } from "@vue/test-utils";
import { describe, expect, it } from "vitest";
import LobbyFooter from "../src/components/LobbyFooter.vue";
import LobbyPromos from "../src/components/LobbyPromos.vue";

describe("lobby promos", () => {
  it("links to the build guide and the games page, in the same tab", () => {
    const links = mount(LobbyPromos).findAll("a");

    expect(links.map((a) => a.attributes("href"))).toEqual([
      "/docs/basics/getting-started",
      "/docs/games/",
    ]);
    for (const a of links) expect(a.attributes("target")).toBeUndefined();
  });

  it("says Build a game without mentioning AI", () => {
    const text = mount(LobbyPromos).text();

    expect(text).toContain("Build a game");
    expect(text).not.toMatch(/\bAI\b/);
    expect(text).not.toContain("Millionaire");
  });
});

describe("lobby footer", () => {
  it("shows the docs link (not GitHub) and the build version", () => {
    const footer = mount(LobbyFooter);

    expect(footer.find('a[href="/docs/"]').exists()).toBe(true);
    expect(footer.find('a[href="https://github.com/devanhurst/hackbox"]').exists()).toBe(false);
    expect(footer.text()).toContain("test");
  });
});
