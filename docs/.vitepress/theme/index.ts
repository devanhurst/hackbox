import { h } from "vue";
import DefaultTheme from "vitepress/theme";
import type { Theme } from "vitepress";
import GamesGrid from "../../components/GamesGrid.vue";
import Playground from "../../components/Playground.vue";
import PageTitle from "./PageTitle.vue";
import "./custom.css";

export default {
  extends: DefaultTheme,
  Layout: () => h(DefaultTheme.Layout, null, { "doc-before": () => h(PageTitle) }),
  enhanceApp({ app }) {
    // Used from markdown as <Playground />.
    app.component("Playground", Playground);
    // Used from markdown as <GamesGrid kind="game" />.
    app.component("GamesGrid", GamesGrid);
  },
} satisfies Theme;
