<script setup lang="ts">
import type { AdminRoom, RoomsResponse } from "~/types";

useHead({ title: "Rooms · hackbox admin" });

const actions = useRoomActions();
const apiUrl = useApi();
const route = useRoute();
const router = useRouter();

// Filters live in the URL query so navigating into a room detail page and back
// (browser back) restores the same view.
type StatusFilter = "active" | "ended" | "all";
const statusItems = [
  { label: "Active", value: "active" },
  { label: "Ended", value: "ended" },
  { label: "All", value: "all" },
];
const statusFilter = ref<StatusFilter>(
  (["active", "ended", "all"] as const).includes(route.query.status as StatusFilter)
    ? (route.query.status as StatusFilter)
    : "active",
);
type PlayersFilter = "any" | "with" | "multi" | "empty";
const playersItems = [
  { label: "Any players", value: "any" },
  { label: "With players", value: "with" },
  { label: "2+ players", value: "multi" },
  { label: "No players", value: "empty" },
];
const playersFilter = ref<PlayersFilter>(
  (["any", "with", "multi", "empty"] as const).includes(route.query.players as PlayersFilter)
    ? (route.query.players as PlayersFilter)
    : "any",
);
// A created-at window, set by clicking a bar on the overview.
const num = (v: unknown) => (typeof v === "string" && v && Number.isFinite(+v) ? +v : null);
const createdFrom = ref<number | null>(num(route.query.from));
const createdTo = ref<number | null>(num(route.query.to));
function clearWindow() {
  createdFrom.value = null;
  createdTo.value = null;
}
// `codeInput` is bound to the search box; `codeQuery` is the debounced value sent
// to the server so we don't refetch on every keystroke.
const codeInput = ref(typeof route.query.code === "string" ? route.query.code : "");
const codeQuery = ref(codeInput.value.trim());
let codeDebounce: ReturnType<typeof setTimeout> | null = null;
watch(codeInput, (v) => {
  if (codeDebounce) clearTimeout(codeDebounce);
  codeDebounce = setTimeout(() => {
    codeQuery.value = v.trim();
  }, 300);
});

// Mirror the active filters into the URL query (without adding history entries).
watch(
  [statusFilter, codeQuery, playersFilter, createdFrom, createdTo],
  ([status, code, players, from, to]) => {
    router.replace({
      query: {
        ...(status === "active" ? {} : { status }),
        ...(code ? { code } : {}),
        ...(players === "any" ? {} : { players }),
        ...(from != null ? { from: String(from) } : {}),
        ...(to != null ? { to: String(to) } : {}),
      },
    });
  },
);

const query = computed(() => ({
  status: statusFilter.value,
  code: codeQuery.value || undefined,
  players: playersFilter.value,
  from: createdFrom.value ?? undefined,
  to: createdTo.value ?? undefined,
}));

const { data, refresh, status } = await useFetch<RoomsResponse>(apiUrl("rooms"), {
  query,
  server: false,
});

// Further pages are appended below the first; the auto-refresh only reloads
// the first page, so it pauses once more pages are loaded.
const extraRooms = ref<AdminRoom[]>([]);
const extraNext = ref<RoomsResponse["next"]>(undefined);
const loadingMore = ref(false);
watch(data, () => {
  extraRooms.value = [];
  extraNext.value = undefined;
});
const rooms = computed(() => {
  const first = data.value?.rooms ?? [];
  const seen = new Set(first.map((r) => r.id));
  return [...first, ...extraRooms.value.filter((r) => !seen.has(r.id))];
});
const next = computed(() => (extraNext.value === undefined ? data.value?.next : extraNext.value));
async function loadMore() {
  if (!next.value || loadingMore.value) return;
  loadingMore.value = true;
  try {
    const page = await $fetch<RoomsResponse>(apiUrl("rooms"), {
      query: { ...query.value, ...next.value },
    });
    extraRooms.value = [...extraRooms.value, ...page.rooms];
    extraNext.value = page.next ?? null;
  } finally {
    loadingMore.value = false;
  }
}
const loading = computed(() => status.value === "pending");

async function reviveRoom(id: string) {
  if (await actions.reviveRoom(id)) refresh();
}

const pendingDelete = ref<AdminRoom | null>(null);
const deleting = ref(false);
async function confirmDelete() {
  if (!pendingDelete.value) return;
  deleting.value = true;
  const ok = await actions.deleteRoom(pendingDelete.value.id);
  deleting.value = false;
  if (ok) {
    pendingDelete.value = null;
    refresh();
  }
}

const auto = ref(true);
let timer: ReturnType<typeof setInterval> | null = null;
function syncTimer() {
  if (timer) clearInterval(timer);
  timer = auto.value
    ? setInterval(() => {
        if (extraRooms.value.length === 0) refresh();
      }, 5000)
    : null;
}
watch(auto, syncTimer);
onMounted(syncTimer);
onBeforeUnmount(() => {
  if (timer) clearInterval(timer);
  if (codeDebounce) clearTimeout(codeDebounce);
});
</script>

<template>
  <div>
    <main class="mx-auto max-w-6xl space-y-3 p-4 sm:p-5">
      <div class="flex flex-col gap-3 sm:flex-row sm:flex-wrap sm:items-center sm:justify-between">
        <h2 class="text-sm font-semibold uppercase tracking-wide text-primary-400">
          Rooms ({{ rooms.length }}{{ next ? "+" : "" }})
        </h2>
        <div class="flex flex-wrap items-center gap-2 sm:gap-3">
          <UInput
            v-model="codeInput"
            icon="i-lucide-search"
            placeholder="Search code"
            class="min-w-0 flex-1 sm:w-40 sm:flex-none"
            :loading="loading && !!codeInput"
          />
          <USelect v-model="statusFilter" :items="statusItems" class="w-28 sm:w-32" />
          <USelect v-model="playersFilter" :items="playersItems" class="w-36" />
          <USwitch v-model="auto" label="auto-refresh (5s)" />
          <UButton
            color="neutral"
            variant="subtle"
            icon="i-lucide-refresh-cw"
            :loading="loading"
            class="ml-auto sm:ml-0"
            @click="refresh()"
          >
            Refresh
          </UButton>
        </div>
      </div>

      <div v-if="createdFrom != null || createdTo != null" class="flex items-center gap-2 text-sm">
        <UBadge color="primary" variant="subtle">
          Created {{ fmt(createdFrom) }} – {{ fmt(createdTo) }}
        </UBadge>
        <UButton size="xs" color="neutral" variant="ghost" icon="i-lucide-x" @click="clearWindow">
          Clear
        </UButton>
      </div>

      <UCard :ui="{ body: 'p-0 sm:p-0' }">
        <RoomsTable
          :rooms="rooms"
          :loading="loading"
          @revive="reviveRoom"
          @remove="pendingDelete = $event"
        />
      </UCard>

      <div v-if="next" class="flex justify-center">
        <UButton color="neutral" variant="subtle" :loading="loadingMore" @click="loadMore">
          Load more
        </UButton>
      </div>
    </main>

    <UModal
      :open="!!pendingDelete"
      title="Delete room"
      @update:open="
        (v: boolean) => {
          if (!v) pendingDelete = null;
        }
      "
    >
      <template #body>
        <p class="text-sm">
          Delete room <strong>{{ pendingDelete?.code }}</strong> entirely? This destroys the live
          room (freeing its code) and removes it, its members and its activity log from history and
          the overview stats. This cannot be undone.
        </p>
      </template>
      <template #footer>
        <div class="ml-auto flex gap-2">
          <UButton
            color="neutral"
            variant="ghost"
            @click="
              () => {
                pendingDelete = null;
              }
            "
            >Cancel</UButton
          >
          <UButton color="error" :loading="deleting" @click="confirmDelete">Delete</UButton>
        </div>
      </template>
    </UModal>
  </div>
</template>
