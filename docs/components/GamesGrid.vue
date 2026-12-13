<script setup lang="ts">
import games from "~/data/games.json";

const props = defineProps<{ kind?: "game" | "tool" }>();

const visible = computed(() =>
  games
    .filter((game) => !props.kind || game.kind === props.kind)
    .toSorted((a, b) => b.added.localeCompare(a.added) || a.name.localeCompare(b.name)),
);
</script>

<template>
  <UPageGrid class="not-prose my-6">
    <UPageCard
      v-for="game in visible"
      :key="game.id"
      :title="game.name"
      :description="game.description"
      :to="game.url"
      target="_blank"
      variant="subtle"
    >
      <div class="flex flex-wrap items-center gap-2">
        <UBadge :label="game.platform" color="primary" variant="subtle" />
        <UBadge
          v-for="tag in game.tags"
          :key="tag"
          :label="tag"
          color="neutral"
          variant="outline"
        />
      </div>
      <p class="mt-3 text-sm text-muted">
        By
        <a :href="game.authorUrl" target="_blank" rel="noopener" class="underline" @click.stop>{{
          game.author
        }}</a>
      </p>
    </UPageCard>
  </UPageGrid>
</template>
