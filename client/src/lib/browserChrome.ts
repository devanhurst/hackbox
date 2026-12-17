// Safari (and Chrome on Android) colour their own toolbars from the page.
// Older Safari reads the theme-color meta tag for the top bar; Safari on
// iOS 26 ignores it and samples the page's background instead, so a page
// whose html element has no background gets plain grey bars. Set both.
export interface BrowserChromeColours {
  /** Colour behind the page, used for the bars and any overscroll. */
  page: string;
  /** Colour for the top bar where the browser uses theme-color. */
  top: string;
}

const isColour = (value: string): boolean =>
  typeof CSS === "undefined" || typeof CSS.supports !== "function" || CSS.supports("color", value);

export const setBrowserChrome = ({ page, top }: BrowserChromeColours): void => {
  if (typeof document === "undefined") return;

  if (isColour(page)) document.documentElement.style.backgroundColor = page;

  if (isColour(top)) {
    let meta = document.querySelector<HTMLMetaElement>('meta[name="theme-color"]');
    if (!meta) {
      meta = document.createElement("meta");
      meta.name = "theme-color";
      document.head.appendChild(meta);
    }
    meta.content = top;
  }
};
