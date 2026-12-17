import { afterEach, describe, expect, it } from "vitest";
import { setBrowserChrome } from "../src/lib/browserChrome";

const themeColor = () =>
  document.querySelector<HTMLMetaElement>('meta[name="theme-color"]')?.content;

afterEach(() => {
  document.documentElement.style.backgroundColor = "";
  document.querySelectorAll('meta[name="theme-color"]').forEach((m) => m.remove());
});

describe("setBrowserChrome", () => {
  it("gives the page background and the theme-color tag the header colour", () => {
    setBrowserChrome("#7c2fec");

    expect(document.documentElement.style.backgroundColor).toBe("rgb(124, 47, 236)");
    expect(themeColor()).toBe("#7c2fec");
  });

  it("follows the header when a game changes its colour", () => {
    const meta = document.createElement("meta");
    meta.name = "theme-color";
    meta.content = "#000000";
    document.head.appendChild(meta);

    setBrowserChrome("#7c2fec");
    setBrowserChrome("red");

    expect(document.querySelectorAll('meta[name="theme-color"]')).toHaveLength(1);
    expect(themeColor()).toBe("red");
    expect(document.documentElement.style.backgroundColor).toBe("red");
  });

  it("keeps the last colour when a header background isn't a colour", () => {
    setBrowserChrome("#7c2fec");
    setBrowserChrome("linear-gradient(red, blue)");

    expect(document.documentElement.style.backgroundColor).toBe("rgb(124, 47, 236)");
    expect(themeColor()).toBe("#7c2fec");
  });
});
