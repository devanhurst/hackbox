import { mount } from "@vue/test-utils";
import { describe, expect, it } from "vitest";
import LobbyFooter from "../src/components/LobbyFooter.vue";
import LobbyPromos from "../src/components/LobbyPromos.vue";

describe("lobby promos", () => {
  it("links to Millionaire, Build with AI and the games page", () => {
    const links = mount(LobbyPromos).findAll("a");

    expect(links.map((a) => a.attributes("href"))).toEqual([
      "https://millionaire.devdev.ca",
      "/docs/basics/build-with-ai",
      "/docs/games/",
    ]);
  });

  it("opens only external links in a new tab", () => {
    const [external, ...internal] = mount(LobbyPromos).findAll("a");

    expect(external.attributes("target")).toBe("_blank");
    expect(external.attributes("rel")).toBe("noopener");
    for (const a of internal) expect(a.attributes("target")).toBeUndefined();
  });
});

describe("lobby footer", () => {
  it("shows docs and GitHub links and the build version", () => {
    const footer = mount(LobbyFooter);

    expect(footer.find('a[href="/docs/"]').exists()).toBe(true);
    expect(footer.find('a[href="https://github.com/devanhurst/hackbox"]').exists()).toBe(true);
    expect(footer.text()).toContain("test");
  });
});
