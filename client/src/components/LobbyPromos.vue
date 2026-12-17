<script setup lang="ts">
// Cards under the join form, like the banner row under jackbox.tv's Play
// button. The join form stays the first thing on the page; these only point
// people who arrived without a room code somewhere useful.
export interface LobbyPromo {
  title: string;
  text: string;
  href: string;
}

const promos: LobbyPromo[] = [
  {
    title: "Build a game",
    text: "Make your own party game that players join from their phones.",
    href: "/docs/basics/getting-started",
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
      <a class="lobby-promo" :href="promo.href">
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
  gap: 12px;
  list-style: none;
  margin: 36px 20px 0;
  padding: 0;
}

.lobby-promo {
  display: flex;
  flex-direction: column;
  gap: 4px;
  padding: 14px 16px;
  border-radius: 14px;
  border: 2px solid #4a2d8a;
  background: #2a1854;
  text-decoration: none;
  transition:
    background 0.2s,
    border-color 0.2s;
}

.lobby-promo:hover,
.lobby-promo:focus-visible {
  background: #33206a;
  border-color: #ffd23f;
}

.lobby-promo--title {
  font-family: "Fredoka One", "Helvetica", "sans-serif";
  font-size: 19px;
  color: white;
}

.lobby-promo--text {
  font-size: 13px;
  line-height: 1.35;
  color: #cbbbe8;
}
</style>
