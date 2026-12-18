<script setup lang="ts">
import { h, resolveComponent } from "vue";
import type { TableColumn } from "@nuxt/ui";
import type { AdminMember, AdminRoom, LivePresence, RoomResponse, RoomSummary } from "~/types";
import type { MonitorFilter } from "~/components/RoomMonitor.vue";

const route = useRoute();
const router = useRouter();
const toast = useToast();
const actions = useRoomActions();
const apiUrl = useApi();

const roomId = computed(() => String(route.params.id));

const room = ref<AdminRoom | null>(null);
const loading = ref(false);

useHead({
  title: () => (room.value ? `Room ${room.value.code} · hackbox admin` : "Room · hackbox admin"),
});

const UButton = resolveComponent("UButton");

function sortIcon(dir: false | "asc" | "desc"): string {
  if (dir === "asc") return "i-lucide-arrow-up-narrow-wide";
  if (dir === "desc") return "i-lucide-arrow-down-wide-narrow";
  return "i-lucide-arrow-up-down";
}

// Online-first (desc puts `true` on top), then name A→Z within each group.
const sorting = ref([
  { id: "online", desc: true },
  { id: "userName", desc: false },
]);

// A roster row joined with what that player did (from the summary).
type PlayerRow = AdminMember & {
  msgs: number;
  changes: number;
  screens: number;
  lastActiveAt: number | null;
};

const memberColumns: TableColumn<PlayerRow>[] = [
  {
    accessorKey: "online",
    header: ({ column }) =>
      h(UButton, {
        color: "neutral",
        variant: "ghost",
        label: "Status",
        icon: sortIcon(column.getIsSorted()),
        class: "-mx-2.5",
        onClick: () => column.toggleSorting(column.getIsSorted() === "asc"),
      }),
  },
  {
    accessorKey: "userName",
    header: ({ column }) =>
      h(UButton, {
        color: "neutral",
        variant: "ghost",
        label: "Name",
        icon: sortIcon(column.getIsSorted()),
        class: "-mx-2.5",
        onClick: () => column.toggleSorting(column.getIsSorted() === "asc"),
      }),
  },
  { accessorKey: "joinedAt", header: "Joined" },
  {
    accessorKey: "msgs",
    header: ({ column }) =>
      h(UButton, {
        color: "neutral",
        variant: "ghost",
        label: "Inputs",
        icon: sortIcon(column.getIsSorted()),
        class: "-mx-2.5",
        onClick: () => column.toggleSorting(column.getIsSorted() === "asc"),
      }),
  },
  { accessorKey: "screens", header: "Screens" },
  { accessorKey: "lastActiveAt", header: "Last input" },
  { accessorKey: "twitch", header: "Twitch" },
  { accessorKey: "userId", header: "User ID" },
  { id: "actions", header: "" },
];

// ── What happened: aggregates from the room's D1 message log ──
const summary = ref<RoomSummary | null>(null);
async function loadSummary(id: string) {
  try {
    const s = await $fetch<RoomSummary>(apiUrl(`room/${encodeURIComponent(id)}/summary`));
    if (roomId.value === id) summary.value = s;
  } catch {
    /* the summary is an extra; the page works without it */
  }
}

const players = computed<PlayerRow[]>(() => {
  const byId = new Map((summary.value?.players ?? []).map((p) => [p.userId, p]));
  return (room.value?.members ?? []).map((m) => {
    const p = byId.get(m.userId);
    return {
      ...m,
      msgs: (p?.msgs ?? 0) + (p?.changes ?? 0),
      changes: p?.changes ?? 0,
      screens: p?.screens ?? 0,
      lastActiveAt: p?.lastActiveAt ?? null,
    };
  });
});

// Host → player frames from the room's durable totals, once the log is gone.
function screensFromTotals(r: AdminRoom): number | null {
  if (r.messageCount == null || r.playerInputs == null) return null;
  return Math.max(0, r.messageCount - r.playerInputs);
}

const summaryTiles = computed(() => {
  const r = room.value;
  const t = summary.value?.totals;
  if (!r || !t) return [];
  const active = players.value.filter((p) => p.msgs > 0).length;
  // Once the message log has been purged, the room's own rollup still has the
  // totals (null for rooms from before it was recorded).
  const fromLog = t.frames > 0;
  const firstAt = fromLog ? t.firstAt : r.firstActivityAt;
  const lastAt = fromLog ? t.lastAt : r.lastActivityAt;
  const inputs = fromLog ? t.playerMessages + t.playerChanges : r.playerInputs;
  return [
    {
      label: "Players",
      value: String(r.memberCount || r.members?.length || 0),
      hint:
        r.peakOnline != null
          ? `${r.peakOnline} online at peak`
          : fromLog
            ? `${active} sent input`
            : "",
    },
    {
      label: "Player inputs",
      value: fmtNumber(inputs),
      hint: fromLog
        ? `${fmtNumber(t.playerMessages)} msg · ${fmtNumber(t.playerChanges)} change`
        : inputs == null
          ? "not recorded for this room"
          : "from the room's totals",
    },
    {
      label: "Screens sent",
      value: fromLog ? fmtNumber(t.screens) : fmtNumber(screensFromTotals(r)),
      hint: fromLog
        ? "host → player updates"
        : screensFromTotals(r) == null
          ? "message log expired"
          : "from the room's totals",
    },
    {
      label: "Session",
      value: firstAt && lastAt ? fmtDuration(lastAt - firstAt) : "—",
      hint: firstAt ? "first → last frame" : "no activity recorded",
    },
  ];
});

const chart = computed(() => {
  const c = summary.value?.chart;
  if (!c) return null;
  const labels = c.fromPlayers.map(
    (_, i) => `${fmt(c.start + i * c.size)} · +${fmtDuration(i * c.size)}`,
  );
  const axisLabels = c.fromPlayers.map((_, i) =>
    i === 0 ? "start" : `+${fmtDuration(i * c.size)}`,
  );
  return {
    labels,
    axisLabels,
    bucket: fmtDuration(c.size),
    series: [
      { key: "players", label: "From players", color: "#9887ef", values: c.fromPlayers },
      { key: "host", label: "From host", color: "#00a888", values: c.fromHost },
    ],
  };
});

// Lifecycle as a readable story: created → joins → activity → end. Long
// join runs collapse so a 100-player room doesn't bury the rest.
const timeline = computed(() => {
  const r = room.value;
  if (!r) return [];
  const items: { at: number; icon: string; text: string; muted?: boolean }[] = [];
  items.push({ at: r.createdAt, icon: "i-lucide-plus", text: "Room created" });
  const joins = (r.members ?? [])
    .filter((m) => m.joinedAt)
    .sort((a, b) => a.joinedAt! - b.joinedAt!);
  const shown = joins.length > 8 ? joins.slice(0, 6) : joins;
  for (const m of shown) {
    items.push({
      at: m.joinedAt!,
      icon: "i-lucide-user-plus",
      text: `${m.userName || m.userId} joined`,
    });
  }
  if (joins.length > shown.length) {
    const rest = joins.slice(shown.length);
    items.push({
      at: rest[0]!.joinedAt!,
      icon: "i-lucide-users",
      text: `${rest.length} more joined, until ${fmt(rest[rest.length - 1]!.joinedAt)}`,
      muted: true,
    });
  }
  const t = summary.value?.totals;
  const inputs = (summary.value?.players ?? [])
    .map((p) => p.firstActiveAt)
    .filter((x): x is number => x != null);
  if (inputs.length) {
    items.push({
      at: Math.min(...inputs),
      icon: "i-lucide-mouse-pointer-click",
      text: "First player input",
    });
  }
  if (t?.lastAt)
    items.push({ at: t.lastAt, icon: "i-lucide-activity", text: "Last recorded activity" });
  if (r.endedAt) {
    items.push({ at: r.endedAt, icon: "i-lucide-flag", text: `Ended (${r.endReason || "ended"})` });
  } else if (!r.persistent && r.expiresAt) {
    items.push({ at: r.expiresAt, icon: "i-lucide-timer", text: "Expires", muted: true });
  }
  return items.sort((a, b) => a.at - b.at);
});

// The activity log's filter; the players and events tables point it.
const ALL_TYPES = ["msg", "change", "state.member"] as const;
const logFilter = ref<MonitorFilter>({ types: [...ALL_TYPES], user: null, event: null });
const monitorEl = ref<HTMLElement | null>(null);
function showInLog(f: Partial<MonitorFilter>) {
  logFilter.value = { types: [...ALL_TYPES], user: null, event: null, ...f };
  monitorEl.value?.scrollIntoView({ behavior: "smooth", block: "start" });
}
const eventNames = computed(() => [...new Set((summary.value?.events ?? []).map((e) => e.event))]);

const edit = reactive({ twitchRequired: false, persistent: false, closed: false });
const saving = ref(false);
const reviving = ref(false);
const deleting = ref(false);
const confirmDelete = ref(false);

async function load(id: string) {
  loading.value = true;
  room.value = null;
  confirmDelete.value = false;
  try {
    const data = await $fetch<RoomResponse>(apiUrl(`room/${encodeURIComponent(id)}`));
    if (data.room) {
      room.value = data.room;
      edit.twitchRequired = data.room.twitchRequired;
      edit.persistent = data.room.persistent;
      edit.closed = data.room.closed;
    }
  } catch {
    toast.add({ title: "Failed to load room", color: "error" });
  } finally {
    loading.value = false;
  }
}

// Merge the live overlay onto the durable roster in place: never replaces the
// whole room object (so `edit.*` is untouched), flips each member's `online`
// against the overlay, and appends live members the D1 roster hasn't seen yet.
function applyPresence(p: LivePresence) {
  const r = room.value;
  if (!r) return;
  const list = r.members ?? [];
  const byId = new Map(list.map((m) => [m.userId, m]));
  for (const lm of p.members) {
    if (!byId.has(lm.userId)) {
      const m: AdminMember = {
        userId: lm.userId,
        userName: lm.userName,
        twitch: lm.twitch,
        online: false,
      };
      list.push(m);
      byId.set(lm.userId, m);
      r.memberCount = list.length;
    }
  }
  const online = new Set(p.members.filter((m) => m.online).map((m) => m.userId));
  for (const m of list) m.online = online.has(m.userId);
  r.members = list;
  r.hasHost = p.hasHost;
  r.onlineCount = p.onlineCount;
  r.expiresAt = p.expiresAt;
}

let presenceTimer: ReturnType<typeof setInterval> | null = null;
function stopPresence() {
  if (presenceTimer) clearInterval(presenceTimer);
  presenceTimer = null;
}

let presenceTicks = 0;
async function pollPresence() {
  const r = room.value;
  if (!r || !isLive(r)) return;
  // The summary is heavier (D1 aggregates); refresh it every ~15s.
  if (++presenceTicks % 8 === 0) loadSummary(r.id);
  try {
    const p = await $fetch<LivePresence>(apiUrl(`room/${encodeURIComponent(r.id)}/live`));
    applyPresence(p);
  } catch {
    /* transient; next tick retries */
  }
}

// (Re)start the 2s poll, but only for live rooms — ended rooms have no DO to
// poll, so their roster stays as loaded (all offline).
function syncPresence() {
  stopPresence();
  if (room.value && isLive(room.value)) {
    pollPresence();
    presenceTimer = setInterval(pollPresence, 2000);
  }
}

// Reload the durable roster + settings, then resync the presence poll (room
// liveness can change across a reload — e.g. after a revive).
async function reload(id: string) {
  summary.value = null;
  await Promise.all([load(id), loadSummary(id)]);
  syncPresence();
}

watch(roomId, (id) => id && reload(id), { immediate: true });
onBeforeUnmount(stopPresence);

async function saveSettings() {
  if (!room.value) return;
  saving.value = true;
  const ok = await actions.saveSettings(room.value.id, { ...edit });
  if (ok) await reload(room.value.id);
  saving.value = false;
}

async function revive() {
  if (!room.value) return;
  reviving.value = true;
  const ok = await actions.reviveRoom(room.value.id);
  reviving.value = false;
  if (ok) await reload(room.value.id);
}

async function destroy() {
  if (!room.value) return;
  deleting.value = true;
  const ok = await actions.deleteRoom(room.value.id);
  deleting.value = false;
  if (ok) router.push("/rooms");
}

// Prefer browser back so the list's filters and scroll position survive the round
// trip; fall back to the list root when the detail page was opened directly.
function goBack() {
  if (window.history.length > 1) router.back();
  else router.push("/rooms");
}

const info = computed(() => {
  const r = room.value;
  if (!r) return [];
  return [
    { k: "Players", v: `${r.onlineCount || 0} online / ${r.memberCount || 0} total` },
    { k: "Peak online", v: r.peakOnline == null ? "—" : String(r.peakOnline) },
    { k: "DO alarm", v: alarmLabel(r) },
    { k: "hostId", v: r.hostId, mono: true },
    { k: "Created", v: fmt(r.createdAt) },
    { k: "Ended / Expires", v: endLabel(r) },
    { k: "Room id", v: r.id, mono: true },
  ];
});
</script>

<template>
  <div>
    <main class="mx-auto max-w-7xl space-y-4 p-4 sm:p-5">
      <div class="flex items-center gap-2">
        <UButton
          color="neutral"
          variant="ghost"
          icon="i-lucide-arrow-left"
          class="-ml-2"
          aria-label="Back to rooms"
          @click="goBack"
        />
        <h2 class="text-xl font-extrabold tracking-wider">
          {{ room ? `Room ${room.code}` : "Room" }}
        </h2>
        <StatusBadge v-if="room" :room="room" />
      </div>

      <div v-if="loading" class="text-muted">Loading…</div>
      <div v-else-if="!room" class="space-y-3">
        <p class="text-muted">Room not found.</p>
        <UButton color="neutral" variant="subtle" icon="i-lucide-arrow-left" @click="goBack">
          Back to rooms
        </UButton>
      </div>

      <template v-else>
        <div
          class="grid grid-cols-1 gap-5 lg:grid-cols-[minmax(0,22rem)_minmax(0,1fr)] lg:items-start"
        >
          <div class="space-y-5">
            <UCard>
              <div class="grid grid-cols-[max-content_1fr] gap-x-4 gap-y-2 text-sm sm:gap-x-5">
                <template v-for="item in info" :key="item.k">
                  <div class="text-muted">{{ item.k }}</div>
                  <div :class="item.mono ? 'font-mono text-xs break-all' : 'break-words'">
                    {{ item.v }}
                  </div>
                </template>
                <div class="text-muted">Settings</div>
                <div><SettingsBadges :room="room" /></div>
              </div>
            </UCard>

            <UCard>
              <h3 class="mb-3 text-xs uppercase tracking-wide text-primary-400">Timeline</h3>
              <ol class="space-y-2 text-sm">
                <li v-for="(item, i) in timeline" :key="i" class="flex items-start gap-2.5">
                  <UIcon
                    :name="item.icon"
                    class="mt-0.5 size-4 shrink-0"
                    :class="item.muted ? 'text-dimmed' : 'text-primary-400'"
                  />
                  <div class="min-w-0">
                    <div :class="item.muted ? 'text-muted' : ''">{{ item.text }}</div>
                    <div class="text-xs text-muted tabular-nums">{{ fmt(item.at) }}</div>
                  </div>
                </li>
              </ol>
            </UCard>

            <UCard>
              <h3 class="mb-3 text-xs uppercase tracking-wide text-primary-400">Edit settings</h3>
              <div class="flex flex-wrap items-center gap-4">
                <UCheckbox v-model="edit.twitchRequired" label="twitchRequired" />
                <UCheckbox v-model="edit.persistent" label="persistent" />
                <UCheckbox v-model="edit.closed" label="closed" />
                <UButton
                  size="sm"
                  :loading="saving"
                  icon="i-lucide-save"
                  class="ml-auto"
                  @click="saveSettings"
                >
                  Save settings
                </UButton>
              </div>
            </UCard>

            <div class="flex flex-wrap items-center gap-2">
              <UButton
                v-if="!isLive(room)"
                color="primary"
                variant="subtle"
                icon="i-lucide-rotate-ccw"
                :loading="reviving"
                @click="revive"
              >
                Revive
              </UButton>
              <div class="ml-auto flex items-center gap-2">
                <template v-if="confirmDelete">
                  <span class="text-sm text-muted">Delete permanently?</span>
                  <UButton color="neutral" variant="ghost" size="sm" @click="confirmDelete = false">
                    Cancel
                  </UButton>
                  <UButton color="error" size="sm" :loading="deleting" @click="destroy">
                    Confirm delete
                  </UButton>
                </template>
                <UButton
                  v-else
                  color="error"
                  variant="subtle"
                  icon="i-lucide-trash-2"
                  @click="confirmDelete = true"
                >
                  Delete
                </UButton>
              </div>
            </div>
          </div>

          <div class="space-y-5">
            <UCard>
              <h3 class="mb-3 text-xs uppercase tracking-wide text-primary-400">What happened</h3>
              <div v-if="!summary" class="text-sm text-muted">Loading activity summary…</div>
              <div v-else class="space-y-4">
                <div class="grid grid-cols-2 gap-3 md:grid-cols-4">
                  <StatTile v-for="tile in summaryTiles" :key="tile.label" v-bind="tile" />
                </div>
                <BarChart
                  v-if="chart"
                  title="Activity over time"
                  :description="`Frames per ${chart.bucket}`"
                  :labels="chart.labels"
                  :axis-labels="chart.axisLabels"
                  :series="chart.series"
                  :height="150"
                />
                <p v-else class="text-sm text-muted">
                  No activity log{{
                    Date.now() - room.createdAt > 90 * 86_400_000
                      ? " (message history is kept for 90 days; the totals above are kept forever)"
                      : ""
                  }}.
                </p>
                <p v-if="isLive(room)" class="text-xs text-dimmed">
                  Counts come from the flushed log, so the last few frames of a live room may not be
                  counted yet.
                </p>
              </div>
            </UCard>

            <UCard>
              <h3 class="mb-3 text-xs uppercase tracking-wide text-primary-400">
                Players ({{ players.length }})
              </h3>
              <div class="max-h-96 overflow-auto">
                <UTable
                  v-model:sorting="sorting"
                  :data="players"
                  :columns="memberColumns"
                  :empty="
                    room.memberCount > 0
                      ? `${room.memberCount} joined. Who joined is kept for 90 days, so this roster has expired.`
                      : 'No players joined.'
                  "
                >
                  <template #online-cell="{ row }">
                    <UBadge
                      :color="row.original.online ? 'success' : 'neutral'"
                      variant="subtle"
                      size="sm"
                    >
                      {{ row.original.online ? "online" : "offline" }}
                    </UBadge>
                  </template>

                  <template #userName-cell="{ row }">
                    {{ row.original.userName || "—" }}
                  </template>

                  <template #joinedAt-cell="{ row }">
                    <span class="text-muted tabular-nums">{{ fmt(row.original.joinedAt) }}</span>
                  </template>

                  <template #msgs-cell="{ row }">
                    <span class="tabular-nums" :class="row.original.msgs ? '' : 'text-dimmed'">
                      {{ fmtNumber(row.original.msgs) }}
                    </span>
                  </template>

                  <template #screens-cell="{ row }">
                    <span class="tabular-nums text-muted">{{
                      fmtNumber(row.original.screens)
                    }}</span>
                  </template>

                  <template #lastActiveAt-cell="{ row }">
                    <span class="text-muted">{{ fmtAgo(row.original.lastActiveAt) }}</span>
                  </template>

                  <template #twitch-cell="{ row }">
                    {{ row.original.twitch || "—" }}
                  </template>

                  <template #userId-cell="{ row }">
                    <span class="font-mono text-xs text-muted">{{ row.original.userId }}</span>
                  </template>

                  <template #actions-cell="{ row }">
                    <UButton
                      size="xs"
                      color="neutral"
                      variant="ghost"
                      icon="i-lucide-list-filter"
                      aria-label="Show this player's activity"
                      @click="showInLog({ user: row.original.userId })"
                    />
                  </template>
                </UTable>
              </div>
            </UCard>

            <UCard v-if="summary?.events.length">
              <h3 class="mb-3 text-xs uppercase tracking-wide text-primary-400">Events</h3>
              <div class="max-h-64 overflow-auto">
                <table class="w-full text-sm">
                  <thead class="text-xs text-muted">
                    <tr>
                      <th class="py-1 text-left font-medium">Event</th>
                      <th class="py-1 text-left font-medium">Type</th>
                      <th class="py-1 text-right font-medium">Count</th>
                    </tr>
                  </thead>
                  <tbody>
                    <tr
                      v-for="e in summary.events"
                      :key="`${e.event}-${e.type}`"
                      class="cursor-pointer border-t border-default hover:bg-elevated/50"
                      @click="showInLog({ event: e.event, types: [e.type as 'msg' | 'change'] })"
                    >
                      <td class="py-1.5 font-mono text-xs text-primary-300">{{ e.event }}</td>
                      <td class="py-1.5 text-muted">{{ e.type }}</td>
                      <td class="py-1.5 text-right tabular-nums">{{ fmtNumber(e.count) }}</td>
                    </tr>
                  </tbody>
                </table>
              </div>
              <p class="mt-2 text-xs text-muted">Click an event to filter the log to it.</p>
            </UCard>

            <div ref="monitorEl" class="scroll-mt-16">
              <UCard>
                <RoomMonitor
                  v-model:filter="logFilter"
                  :room-id="room.id"
                  :live="isLive(room)"
                  :active="true"
                  :members="room.members"
                  :events="eventNames"
                />
              </UCard>
            </div>
          </div>
        </div>
      </template>
    </main>
  </div>
</template>
