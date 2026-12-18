<script setup lang="ts">
const route = useRoute();
const links = computed(() => [
  { label: "Overview", to: "/", icon: "i-lucide-chart-column", active: route.path === "/" },
  {
    label: "Rooms",
    to: "/rooms",
    icon: "i-lucide-door-open",
    active: route.path.startsWith("/rooms"),
  },
]);
</script>

<template>
  <div class="min-h-screen">
    <header
      class="sticky top-0 z-20 flex items-center gap-4 bg-primary px-4 py-2 text-white sm:px-5"
    >
      <NuxtLink to="/" class="text-lg font-extrabold">hackbox admin</NuxtLink>
      <nav class="flex items-center gap-1">
        <NuxtLink
          v-for="l in links"
          :key="l.to"
          :to="l.to"
          class="flex items-center gap-1.5 rounded-md px-2.5 py-1.5 text-sm font-medium text-white/80 hover:bg-white/10 hover:text-white"
          :class="l.active ? 'bg-white/15 text-white' : ''"
        >
          <UIcon :name="l.icon" class="size-4" />
          {{ l.label }}
        </NuxtLink>
      </nav>
    </header>
    <slot />
  </div>
</template>
