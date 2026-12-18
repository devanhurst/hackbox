<script setup lang="ts">
import type { MetricsResponse } from "~/types";

// The relay's Analytics Engine counters (server/utils/metrics.ts): the last 90
// days, past the D1 history's 30. Counts only — nothing here identifies a room
// or a player, so it can't drill into the rooms list.
const apiUrl = useApi();
const { data, status, refresh } = await useFetch<MetricsResponse>(apiUrl("metrics"), {
  query: { tz: new Date().getTimezoneOffset() },
  server: false,
});
defineExpose({ refresh });

const m = computed(() => (data.value?.available ? data.value : null));
const DAY = 86_400_000;
const labels = computed(() => (m.value?.buckets ?? []).map((t) => fmtBucket(t, DAY)));
const axisLabels = labels;

const tiles = computed(() => {
  const t = m.value?.totals;
  if (!t) return [];
  return [
    { label: "Rooms created", value: fmtNumber(t.roomsCreated), hint: "last 90 days" },
    { label: "Players joined", value: fmtNumber(t.playersJoined), hint: "first joins per room" },
    { label: "Player inputs", value: fmtNumber(t.playerInputs), hint: "msg + change frames" },
    { label: "Rooms ended", value: fmtNumber(t.roomsEnded), hint: "expired after 24h" },
  ];
});

function split(all: number[], twitch: number[]) {
  return {
    twitch,
    rest: all.map((v, i) => Math.max(0, v - (twitch[i] ?? 0))),
  };
}
const rooms = computed(() => {
  const s = m.value?.series;
  if (!s) return [];
  const { twitch, rest } = split(s.roomsCreated, s.roomsCreatedTwitch);
  return [
    { key: "open", label: "No login", color: "#9887ef", values: rest },
    { key: "twitch", label: "Twitch required", color: "#6a4ce2", values: twitch },
  ];
});
const players = computed(() => {
  const s = m.value?.series;
  if (!s) return [];
  const { twitch, rest } = split(s.playersJoined, s.playersJoinedTwitch);
  return [
    { key: "anon", label: "No login", color: "#00a888", values: rest },
    { key: "twitch", label: "Signed in with Twitch", color: "#007a63", values: twitch },
  ];
});
</script>

<template>
  <section class="space-y-3">
    <div>
      <h2 class="text-sm font-semibold uppercase tracking-wide text-primary-400">
        Usage · last 90 days
      </h2>
      <p class="text-xs text-muted">
        Anonymous counters from Analytics Engine, kept for three months — past the 30 days of room
        history above. Daily, in your time zone.
      </p>
    </div>

    <div v-if="status === 'pending' && !data" class="text-muted">Loading…</div>
    <UAlert
      v-else-if="data && !data.available"
      color="neutral"
      variant="subtle"
      title="Usage counters unavailable"
      :description="data.reason"
    />

    <template v-if="m">
      <div class="grid grid-cols-2 gap-3 md:grid-cols-4">
        <StatTile v-for="tile in tiles" :key="tile.label" v-bind="tile" />
      </div>
      <UCard>
        <BarChart
          title="Rooms created"
          :labels="labels"
          :axis-labels="axisLabels"
          :series="rooms"
        />
      </UCard>
      <div class="grid grid-cols-1 gap-4 lg:grid-cols-2">
        <UCard>
          <BarChart
            title="Players joined"
            description="First join per player per room"
            :labels="labels"
            :axis-labels="axisLabels"
            :series="players"
          />
        </UCard>
        <UCard>
          <BarChart
            title="Player inputs"
            description="msg and change frames sent by players"
            :labels="labels"
            :axis-labels="axisLabels"
            :series="[
              { key: 'inputs', label: 'Inputs', color: '#9887ef', values: m.series!.playerInputs },
            ]"
          />
        </UCard>
      </div>
    </template>
  </section>
</template>
