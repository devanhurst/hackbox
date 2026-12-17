import { afterEach, describe, expect, it } from "vitest";
import { setBrowserChrome } from "../src/lib/browserChrome";

const themeColor = () =>
  document.querySelector<HTMLMetaElement>('meta[name="theme-color"]')?.content;

afterEach(() => {
  document.documentElement.style.backgroundColor = "";
  document.querySelectorAll('meta[name="theme-color"]').forEach((m) => m.remove());
});

describe("setBrowserChrome", () => {
  it("colours the page behind the app and the theme-color tag", () => {
    setBrowserChrome({ page: "#1b0f33", top: "#7c2fec" });

    expect(document.documentElement.style.backgroundColor).toBe("rgb(27, 15, 51)");
    expect(themeColor()).toBe("#7c2fec");
  });

  it("updates an existing theme-color tag instead of adding another", () => {
    const meta = document.createElement("meta");
    meta.name = "theme-color";
    meta.content = "#000000";
    document.head.appendChild(meta);

    setBrowserChrome({ page: "black", top: "red" });

    expect(document.querySelectorAll('meta[name="theme-color"]')).toHaveLength(1);
    expect(themeColor()).toBe("red");
  });

  it("leaves the page colour alone when a game's background isn't a colour", () => {
    setBrowserChrome({ page: "#1b0f33", top: "#7c2fec" });
    setBrowserChrome({ page: "url(stars.png) center", top: "#7c2fec" });

    expect(document.documentElement.style.backgroundColor).toBe("rgb(27, 15, 51)");
  });
});
