<script setup lang="ts">
// The build's commit, set at build time in vite.config.ts.
const version = __APP_VERSION__;
</script>

<template>
  <footer class="lobby-footer">
    <span class="lobby-footer--version">{{ version }}</span>
  </footer>
</template>

<style scoped>
.lobby-footer {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 8px;
  margin-top: 40px;
  padding-bottom: 24px;
  color: #a99cc4;
  font-size: 12px;
}

.lobby-footer--version {
  font-family: ui-monospace, monospace;
}
</style>
