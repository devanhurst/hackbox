<script setup lang="ts">
defineProps<{ label: string; value: string; hint?: string }>();
</script>

<template>
  <div class="rounded-lg border border-default bg-elevated/40 px-3 py-2.5">
    <div class="text-xs text-muted">{{ label }}</div>
    <div class="mt-0.5 text-2xl font-semibold tabular-nums text-highlighted">{{ value }}</div>
    <div v-if="hint" class="text-xs text-dimmed">{{ hint }}</div>
  </div>
</template>
