<script setup lang="ts">
// Cards under the join form, like the banner row under jackbox.tv's Play
// button. The join form stays the first thing on the page; these only point
// people who arrived without a room code somewhere useful.
export interface LobbyPromo {
  title: string;
  text: string;
  href: string;
  external?: boolean;
}

const promos: LobbyPromo[] = [
  {
    title: "Play Millionaire",
    text: "The game show, with Fastest Finger First and Ask the Audience on your phone.",
    href: "https://millionaire.devdev.ca",
    external: true,
  },
  {
    title: "Build a game with AI",
    text: "Point Claude, Cursor or Copilot at Hackbox and have a party game in minutes.",
    href: "/docs/basics/build-with-ai",
  },
  {
    title: "See all games",
    text: "Games and tools that run on Hackbox, and how to list your own.",
    href: "/docs/games/",
  },
];
</script>

<template>
  <ul class="lobby-promos" aria-label="More from Hackbox">
    <li v-for="promo in promos" :key="promo.href">
      <a
        class="lobby-promo"
        :href="promo.href"
        :target="promo.external ? '_blank' : undefined"
        :rel="promo.external ? 'noopener' : undefined"
      >
        <span class="lobby-promo--title">{{ promo.title }}</span>
        <span class="lobby-promo--text">{{ promo.text }}</span>
      </a>
    </li>
  </ul>
</template>

<style scoped>
.lobby-promos {
  display: flex;
  flex-direction: column;
  gap: 10px;
  list-style: none;
  margin: 36px 20px 0;
  padding: 0;
}

.lobby-promo {
  display: flex;
  flex-direction: column;
  gap: 4px;
  padding: 14px 16px;
  border-radius: 8px;
  border: 1px solid #3a2560;
  background: #1e1236;
  color: #dddddd;
  text-decoration: none;
  transition:
    background 0.2s,
    border-color 0.2s;
}

.lobby-promo:hover,
.lobby-promo:focus-visible {
  background: #2a1a4a;
  border-color: #7c2fec;
}

.lobby-promo--title {
  font-family: "Fredoka One", "Helvetica", "sans-serif";
  font-size: 18px;
  color: white;
}

.lobby-promo--text {
  font-size: 13px;
  line-height: 1.35;
  color: #b9b0c9;
}
</style>
