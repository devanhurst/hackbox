<script setup lang="ts">
import type { Granularity, RangeKey, StatsResponse } from "~/types";

useHead({ title: "Overview · hackbox admin" });

const apiUrl = useApi();
const route = useRoute();
const router = useRouter();

const COLORS = {
  empty: "#52525b", // context gray: rooms nobody joined
  solo: "#6a4ce2",
  multi: "#9887ef",
  main: "#9887ef",
  aqua: "#00a888",
};

const rangeItems = [
  { label: "Last 24 hours", value: "24h" },
  { label: "Last 7 days", value: "7d" },
  { label: "Last 30 days", value: "30d" },
  { label: "Last 90 days", value: "90d" },
  { label: "Last 365 days", value: "365d" },
  { label: "All time", value: "all" },
];
const RANGE_KEYS = rangeItems.map((r) => r.value);

// Filters live in the URL so a reload or a back-navigation restores the view.
const range = ref<RangeKey>(
  RANGE_KEYS.includes(route.query.range as string) ? (route.query.range as RangeKey) : "7d",
);
// What each range allows (mirrors resolveWindow on the server): hourly up to
// a week, daily up to ~13 months (the server falls back to weekly past that),
// weekly from a month.
const ALLOWED: Record<RangeKey, Granularity[]> = {
  "24h": ["hour", "day"],
  "7d": ["hour", "day"],
  "30d": ["day", "week"],
  "90d": ["day", "week"],
  "365d": ["day", "week"],
  all: ["day", "week"],
};
const DEFAULT_BY: Record<RangeKey, Granularity> = {
  "24h": "hour",
  "7d": "day",
  "30d": "day",
  "90d": "day",
  "365d": "week",
  all: "week",
};
const granularity = ref<Granularity>(
  ALLOWED[range.value].includes(route.query.by as Granularity)
    ? (route.query.by as Granularity)
    : DEFAULT_BY[range.value],
);
watch(range, (r) => {
  if (!ALLOWED[r].includes(granularity.value)) granularity.value = DEFAULT_BY[r];
});
const granularityItems = computed(() => [
  { label: "Hourly", value: "hour", disabled: !ALLOWED[range.value].includes("hour") },
  { label: "Daily", value: "day", disabled: !ALLOWED[range.value].includes("day") },
  { label: "Weekly", value: "week", disabled: !ALLOWED[range.value].includes("week") },
]);
watch([range, granularity], ([r, g]) => {
  router.replace({ query: { ...(r === "7d" ? {} : { range: r }), by: g } });
});

const { data, refresh, status } = await useFetch<StatsResponse>(apiUrl("stats"), {
  query: { range, granularity, tz: new Date().getTimezoneOffset() },
  server: false,
});
const stats = computed(() => (data.value && !data.value.error ? data.value : null));
// The server can fall back (e.g. "all time" spanning under a month is daily),
// so the select shows the granularity it actually used.
const shownGranularity = computed({
  get: () => stats.value?.window.granularity ?? granularity.value,
  set: (g: Granularity) => (granularity.value = g),
});
const loading = computed(() => status.value === "pending");

const size = computed(() => stats.value?.window.size ?? 3_600_000);
const isHourly = computed(() => size.value < 86_400_000);
const isWeekly = computed(() => size.value > 86_400_000);
const labels = computed(() =>
  (stats.value?.buckets ?? []).map((t) =>
    isHourly.value
      ? `${fmtBucket(t, size.value)} – ${fmtBucket(t + size.value, size.value, false)}`
      : isWeekly.value
        ? `Week of ${new Date(t).toLocaleDateString(undefined, { year: "numeric", month: "short", day: "numeric" })}`
        : fmtBucket(t, size.value),
  ),
);
const axisLabels = computed(() =>
  (stats.value?.buckets ?? []).map((t) =>
    isHourly.value && range.value === "24h"
      ? fmtBucket(t, size.value, false)
      : isWeekly.value && stats.value!.window.end - stats.value!.window.start > 200 * 86_400_000
        ? new Date(t).toLocaleDateString(undefined, { year: "2-digit", month: "short" })
        : fmtBucket(t, 86_400_000),
  ),
);

// Buckets wholly before the relay's message retention have no message data.
const missingMessagesBefore = computed(() => {
  const s = stats.value;
  if (!s) return 0;
  return s.buckets.filter((t) => t + s.window.size <= s.messagesSince).length;
});

const t = computed(() => stats.value?.totals);
const tiles = computed(() => {
  const x = t.value;
  if (!x) return [];
  return [
    {
      label: "Rooms created",
      value: fmtNumber(x.roomsCreated),
      hint: `${fmtNumber(x.openRooms)} open right now`,
    },
    {
      label: "Rooms with players",
      value: fmtNumber(x.roomsWithPlayers),
      hint: `${fmtPercent(x.roomsWithPlayers, x.roomsCreated)} of rooms created`,
    },
    {
      label: "Multiplayer rooms",
      value: fmtNumber(x.roomsMultiplayer),
      hint: `2+ players · ${fmtPercent(x.roomsMultiplayer, x.roomsCreated)}`,
    },
    {
      label: "Rooms played",
      value: fmtNumber(x.roomsWithPlayerActivity),
      hint: x.roomsActivityUnknown
        ? `a player sent input · ${fmtNumber(x.roomsActivityUnknown)} older rooms unknown`
        : "a player sent input",
    },
    {
      label: "Unique players",
      value: fmtNumber(x.uniquePlayers),
      hint: missingMessagesBefore.value
        ? `${fmtNumber(x.playerJoins)} room joins · last 90 days only`
        : `${fmtNumber(x.playerJoins)} room joins`,
    },
    {
      label: "Player inputs",
      value: fmtNumber(x.roomInputs),
      hint: "msg + change frames, in these rooms",
    },
    {
      label: "Players per room",
      value: x.medianPlayersPerActiveRoom == null ? "—" : String(x.medianPlayersPerActiveRoom),
      hint:
        x.medianPeakOnline == null
          ? "median, rooms with players"
          : `median · ${x.medianPeakOnline} online at peak`,
    },
    {
      label: "Session length",
      value: fmtDuration(x.medianActivitySpanMs),
      hint: "median first→last frame, played rooms",
    },
  ];
});

const roomsSeries = computed(() => {
  const s = stats.value?.series;
  if (!s) return [];
  return [
    { key: "empty", label: "No players", color: COLORS.empty, values: s.roomsEmpty },
    { key: "solo", label: "1 player", color: COLORS.solo, values: s.roomsSolo },
    { key: "multi", label: "2+ players", color: COLORS.multi, values: s.roomsMulti },
  ];
});

function openBucket(i: number) {
  const s = stats.value;
  if (!s) return;
  const from = s.buckets[i]!;
  router.push({ path: "/rooms", query: { status: "all", from, to: from + s.window.size } });
}

const retentionNote = computed(() => {
  const s = stats.value;
  if (!s || s.messagesSince <= s.window.start) return "";
  return `Message and join history is kept for 90 days, so numbers based on them start ${fmt(s.messagesSince)}.`;
});
</script>

<template>
  <main class="mx-auto max-w-6xl space-y-4 p-4 sm:p-5">
    <div class="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
      <h2 class="text-sm font-semibold uppercase tracking-wide text-primary-400">Overview</h2>
      <div class="flex flex-wrap items-center gap-2">
        <USelect v-model="range" :items="rangeItems" class="w-40" />
        <USelect v-model="shownGranularity" :items="granularityItems" class="w-28" />
        <UButton
          color="neutral"
          variant="subtle"
          icon="i-lucide-refresh-cw"
          :loading="loading"
          @click="refresh()"
        >
          Refresh
        </UButton>
      </div>
    </div>

    <UAlert
      v-if="data?.error"
      color="error"
      variant="subtle"
      title="Couldn't load stats"
      :description="data.error"
    />

    <div v-if="!stats && loading" class="text-muted">Loading…</div>

    <template v-if="stats">
      <div class="grid grid-cols-2 gap-3 md:grid-cols-4">
        <StatTile v-for="tile in tiles" :key="tile.label" v-bind="tile" />
      </div>
      <p v-if="retentionNote" class="text-xs text-muted">{{ retentionNote }}</p>

      <UCard>
        <BarChart
          title="Rooms created"
          description="By how many players ever joined. Click a bar to list those rooms."
          :labels="labels"
          :axis-labels="axisLabels"
          :series="roomsSeries"
          :height="200"
          clickable
          @select="openBucket"
        />
      </UCard>

      <div class="grid grid-cols-1 gap-4 lg:grid-cols-2">
        <UCard>
          <BarChart
            title="Rooms in play"
            description="Rooms where a player sent input during the period"
            :labels="labels"
            :axis-labels="axisLabels"
            :series="[
              {
                key: 'active',
                label: 'Rooms',
                color: COLORS.main,
                values: stats.series.activeRooms,
              },
            ]"
            :missing-before="missingMessagesBefore"
            missing-label="Before message retention"
          />
        </UCard>
        <UCard>
          <BarChart
            title="Player inputs"
            description="msg and change frames sent by players"
            :labels="labels"
            :axis-labels="axisLabels"
            :series="[
              {
                key: 'msgs',
                label: 'Inputs',
                color: COLORS.main,
                values: stats.series.playerMessages,
              },
            ]"
            :missing-before="missingMessagesBefore"
            missing-label="Before message retention"
          />
        </UCard>
        <UCard>
          <BarChart
            title="Players joining"
            description="Distinct players who joined a room during the period"
            :labels="labels"
            :axis-labels="axisLabels"
            :series="[
              {
                key: 'players',
                label: 'Players',
                color: COLORS.aqua,
                values: stats.series.uniquePlayers,
              },
            ]"
            :missing-before="missingMessagesBefore"
            missing-label="Before join retention"
          />
        </UCard>
        <UCard>
          <BarChart
            title="Players per room"
            description="Rooms created in range, by how many players ever joined"
            :labels="
              stats.playersPerRoom.map((b) => `${b.label} player${b.label === '1' ? '' : 's'}`)
            "
            :axis-labels="stats.playersPerRoom.map((b) => b.label)"
            :series="[
              {
                key: 'rooms',
                label: 'Rooms',
                color: COLORS.main,
                values: stats.playersPerRoom.map((b) => b.rooms),
              },
            ]"
          />
        </UCard>
      </div>

      <div class="grid grid-cols-1 gap-4 lg:grid-cols-[minmax(0,2fr)_minmax(0,1fr)]">
        <UCard>
          <h3 class="mb-2 text-sm font-semibold text-highlighted">Biggest rooms</h3>
          <p v-if="stats.topRooms.length === 0" class="text-sm text-muted">
            No rooms with players in this range.
          </p>
          <table v-else class="w-full text-sm">
            <thead class="text-xs text-muted">
              <tr>
                <th class="py-1 text-left font-medium">Room</th>
                <th class="py-1 text-left font-medium">Created</th>
                <th class="py-1 text-right font-medium">Players</th>
                <th class="py-1 text-right font-medium">Peak</th>
                <th class="py-1 text-right font-medium">Inputs</th>
                <th class="py-1 text-right font-medium">Session</th>
              </tr>
            </thead>
            <tbody class="tabular-nums">
              <tr v-for="r in stats.topRooms" :key="r.id" class="border-t border-default">
                <td class="py-1.5">
                  <ULink
                    :to="`/rooms/${r.id}`"
                    class="font-bold tracking-wider text-primary hover:underline"
                  >
                    {{ r.code }}
                  </ULink>
                </td>
                <td class="py-1.5 text-muted">{{ fmt(r.createdAt) }}</td>
                <td class="py-1.5 text-right">{{ r.players }}</td>
                <td class="py-1.5 text-right text-muted">{{ fmtNumber(r.peakOnline) }}</td>
                <td class="py-1.5 text-right">{{ fmtNumber(r.playerMessages) }}</td>
                <td class="py-1.5 text-right text-muted">{{ fmtDuration(r.activitySpanMs) }}</td>
              </tr>
            </tbody>
          </table>
        </UCard>

        <UCard>
          <h3 class="mb-2 text-sm font-semibold text-highlighted">How rooms ended</h3>
          <p class="mb-2 text-xs text-muted">Rooms created in range</p>
          <table class="w-full text-sm">
            <tbody class="tabular-nums">
              <tr
                v-for="r in stats.endReasons"
                :key="r.reason"
                class="border-t border-default first:border-0"
              >
                <td class="py-1.5">{{ r.reason }}</td>
                <td class="py-1.5 text-right">{{ fmtNumber(r.rooms) }}</td>
                <td class="py-1.5 text-right text-muted">
                  {{ fmtPercent(r.rooms, stats.totals.roomsCreated) }}
                </td>
              </tr>
            </tbody>
          </table>
        </UCard>
      </div>
    </template>
  </main>
</template>
