<script setup lang="ts">
import { computed } from "vue";
import games from "../data/games.json";

const props = defineProps<{ kind?: "game" | "tool" }>();

const visible = computed(() =>
  games
    .filter((game) => !props.kind || game.kind === props.kind)
    .toSorted((a, b) => b.added.localeCompare(a.added) || a.name.localeCompare(b.name)),
);
</script>

<template>
  <div class="games-grid">
    <article v-for="game in visible" :key="game.id" class="game-card">
      <h3>
        <a :href="game.url" target="_blank" rel="noopener">{{ game.name }}</a>
      </h3>
      <p class="description">{{ game.description }}</p>
      <ul class="tags">
        <li class="platform">{{ game.platform }}</li>
        <li v-for="tag in game.tags" :key="tag">{{ tag }}</li>
      </ul>
      <p class="author">
        By <a :href="game.authorUrl" target="_blank" rel="noopener">{{ game.author }}</a>
      </p>
    </article>
  </div>
</template>

<style scoped>
.games-grid {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(240px, 1fr));
  gap: 16px;
  margin: 24px 0;
}

.game-card {
  display: flex;
  flex-direction: column;
  gap: 10px;
  padding: 20px;
  background: var(--vp-c-bg-soft);
  border: 1px solid var(--vp-c-divider);
  border-radius: 12px;
}

.game-card h3 {
  margin: 0;
  font-size: 18px;
  line-height: 1.3;
}

.game-card h3 a {
  color: var(--vp-c-text-1);
  text-decoration: none;
}

.game-card h3 a:hover {
  color: var(--vp-c-brand-1);
}

.description {
  margin: 0;
  color: var(--vp-c-text-2);
  font-size: 14px;
}

.tags {
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
  margin: 0;
  padding: 0;
  list-style: none;
}

.tags li {
  margin: 0;
  padding: 2px 8px;
  font-size: 12px;
  color: var(--vp-c-text-2);
  border: 1px solid var(--vp-c-divider);
  border-radius: 999px;
}

.tags .platform {
  color: var(--vp-c-brand-1);
  border-color: var(--vp-c-brand-soft);
  background: var(--vp-c-brand-soft);
}

.author {
  margin: auto 0 0;
  font-size: 13px;
  color: var(--vp-c-text-3);
}
</style>
