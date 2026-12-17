<script setup lang="ts">
// Docus rendered each page's frontmatter title and description as a heading;
// VitePress doesn't, so do the same above the content.
import { useData } from "vitepress";

const { frontmatter } = useData();
</script>

<template>
  <header v-if="frontmatter.title && frontmatter.layout !== 'home'" class="page-title">
    <h1>{{ frontmatter.title }}</h1>
    <p v-if="frontmatter.description">{{ frontmatter.description }}</p>
  </header>
</template>

<style scoped>
.page-title {
  margin-bottom: 24px;
}
.page-title h1 {
  font-size: 32px;
  line-height: 40px;
  font-family: var(--hb-display);
  font-weight: 400;
  letter-spacing: 0.5px;
}
.page-title p {
  margin: 8px 0 0;
  font-size: 18px;
  line-height: 28px;
  color: var(--vp-c-text-2);
}
</style>
