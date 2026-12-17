// Safari (and Chrome on Android) colour their own toolbars from the page.
// Older Safari and Chrome read the theme-color meta tag; Safari on iOS 26
// ignores it and samples the page's background instead, so a page whose html
// element has no background gets plain grey bars. Hackbox sets both to the
// header's colour, so the bars always read as part of the header.
const isColour = (value: string): boolean => {
  if (typeof CSS !== "undefined" && typeof CSS.supports === "function") {
    return CSS.supports("color", value);
  }
  // Without CSS.supports, an element's style drops a value it can't parse.
  const probe = document.createElement("div").style;
  probe.color = value;
  return probe.color !== "";
};

export const setBrowserChrome = (headerColour: string): void => {
  if (typeof document === "undefined") return;
  // A header background can be an image or a gradient, which the bars can't
  // show. Keep the last colour rather than falling back to grey.
  if (!isColour(headerColour)) return;

  document.documentElement.style.backgroundColor = headerColour;

  let meta = document.querySelector<HTMLMetaElement>('meta[name="theme-color"]');
  if (!meta) {
    meta = document.createElement("meta");
    meta.name = "theme-color";
    document.head.appendChild(meta);
  }
  meta.content = headerColour;
};
