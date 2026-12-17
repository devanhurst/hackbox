<script setup lang="ts">
// The build's commit, set at build time in vite.config.ts.
const version = __APP_VERSION__;
</script>

<template>
  <footer class="lobby-footer">
    <a class="lobby-footer--logo" href="/docs/">hackbox</a>
    <nav class="lobby-footer--links" aria-label="Hackbox links">
      <a href="/docs/">Docs</a>
      <a href="https://github.com/devanhurst/hackbox" target="_blank" rel="noopener">GitHub</a>
    </nav>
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

.lobby-footer--logo {
  font-family: "Fredoka One", "Helvetica", "sans-serif";
  font-size: 24px;
  color: #ffd23f;
  text-decoration: none;
}

.lobby-footer--links {
  display: flex;
  gap: 16px;
}

.lobby-footer--links a {
  color: #f3eaff;
  text-decoration: none;
}

.lobby-footer--links a:hover,
.lobby-footer--logo:hover {
  text-decoration: underline;
}

.lobby-footer--version {
  font-family: ui-monospace, monospace;
}
</style>
