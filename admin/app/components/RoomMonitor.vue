<script setup lang="ts">
import type { AdminMember, AdminMessage, MessagesResponse } from "~/types";

export interface MonitorFilter {
  types: AdminMessage["type"][];
  user: string | null;
  event: string | null;
}

const props = defineProps<{
  roomId: string;
  live: boolean;
  active: boolean;
  members?: AdminMember[];
  events?: string[];
}>();
// Two-way so the room page can point the log at a player or event.
const filter = defineModel<MonitorFilter>("filter", {
  default: () => ({ types: ["msg", "change", "state.member"], user: null, event: null }),
});

const apiUrl = useApi();
const toast = useToast();

const messages = ref<AdminMessage[]>([]);
// The last seq the live tail has scanned (filtered-out frames included).
const liveCursor = ref(-1);
const loadingInitial = ref(false);
const loadingOlder = ref(false);
const noMoreHistory = ref(false);
const paused = ref(false);

const nameById = computed(() => {
  const map = new Map<string, string>();
  for (const m of props.members ?? []) map.set(m.userId, m.userName || m.userId);
  return map;
});
function who(id: string | null): string {
  if (!id) return "—";
  return nameById.value.get(id) ?? id;
}

// The party whose chosen name labels the row: the sender for player→host frames,
// the recipient for host→player. Prefer the server-resolved name, then the live
// roster, and only fall back to the raw id when neither knows the member.
function label(m: AdminMessage): string {
  return m.direction === "member_to_host" ? (m.fromName ?? who(m.from)) : (m.toName ?? who(m.to));
}

const canLoadOlder = computed(
  () => !noMoreHistory.value && (messages.value.length === 0 || messages.value[0]!.seq > 0),
);

const PAGE = 200;
const ALL = "__all__";
const ALL_TYPES: AdminMessage["type"][] = ["msg", "change", "state.member"];

const typeItems = [
  { label: "msg", value: "msg" },
  { label: "change", value: "change" },
  { label: "state.member", value: "state.member" },
];
const userItems = computed(() => [
  { label: "All players", value: ALL },
  ...(props.members ?? [])
    .map((m) => ({ label: m.userName || m.userId, value: m.userId }))
    .sort((a, b) => a.label.localeCompare(b.label)),
]);
const eventItems = computed(() => [
  { label: "All events", value: ALL },
  ...(props.events ?? []).map((e) => ({ label: e, value: e })),
]);
// Select items can't carry null or "", so "all" is a sentinel value.
const userModel = computed({
  get: () => filter.value.user ?? ALL,
  set: (v: string) => (filter.value = { ...filter.value, user: v === ALL ? null : v }),
});
const eventModel = computed({
  get: () => filter.value.event ?? ALL,
  set: (v: string) => (filter.value = { ...filter.value, event: v === ALL ? null : v }),
});
const typesModel = computed({
  get: () => filter.value.types,
  set: (v: AdminMessage["type"][]) =>
    (filter.value = { ...filter.value, types: v.length ? v : [...ALL_TYPES] }),
});
const filtered = computed(
  () => filter.value.types.length < ALL_TYPES.length || !!filter.value.user || !!filter.value.event,
);
function clearFilter() {
  filter.value = { types: [...ALL_TYPES], user: null, event: null };
}

function filterQuery(): string {
  const f = filter.value;
  const qs = new URLSearchParams();
  if (f.types.length < ALL_TYPES.length) qs.set("type", f.types.join(","));
  if (f.user) qs.set("user", f.user);
  if (f.event) qs.set("event", f.event);
  const s = qs.toString();
  return s ? `&${s}` : "";
}

const url = (qs: string) =>
  apiUrl(`room/${encodeURIComponent(props.roomId)}/messages?${qs}${filterQuery()}`);

// The first page is always the newest history in D1; for a live room the tail
// then continues from D1's high-water mark through the relay's buffer, which
// holds the frames not flushed to D1 yet.
let loadToken = 0;
async function loadInitial() {
  const token = ++loadToken;
  loadingInitial.value = true;
  messages.value = [];
  liveCursor.value = -1;
  noMoreHistory.value = false;
  try {
    const data = await $fetch<MessagesResponse>(
      url(`before=${Number.MAX_SAFE_INTEGER}&limit=${PAGE}`),
    );
    if (token !== loadToken) return;
    messages.value = data.messages ?? [];
    liveCursor.value = data.cursor ?? -1;
    if (!data.hasMore) noMoreHistory.value = true;
    if (props.live) await poll();
    nextTick(() => {
      if (feed.value) feed.value.scrollTop = feed.value.scrollHeight;
    });
  } catch {
    toast.add({ title: "Failed to load activity", color: "error" });
  } finally {
    if (token === loadToken) loadingInitial.value = false;
  }
}

let polling = false;
async function poll() {
  if (!props.live || paused.value || polling) return;
  polling = true;
  const token = loadToken;
  try {
    // Drain: keep reading while the tail returns full pages.
    for (let i = 0; i < 10; i++) {
      const data = await $fetch<MessagesResponse>(url(`since=${liveCursor.value}&limit=${PAGE}`));
      if (token !== loadToken) return;
      const fresh = (data.messages ?? []).filter((m) => m.seq > liveCursor.value);
      if (fresh.length) {
        messages.value = [...messages.value, ...fresh];
        scheduleAutoScroll();
      }
      if (typeof data.cursor === "number")
        liveCursor.value = Math.max(liveCursor.value, data.cursor);
      if (!data.hasMore) break;
    }
  } catch {
    /* transient; next tick retries */
  } finally {
    polling = false;
  }
}

async function loadOlder() {
  if (loadingOlder.value || !canLoadOlder.value) return;
  loadingOlder.value = true;
  const before = messages.value.length ? messages.value[0]!.seq : Number.MAX_SAFE_INTEGER;
  try {
    const data = await $fetch<MessagesResponse>(url(`before=${before}&limit=${PAGE}`));
    const older = data.messages ?? [];
    if (older.length) messages.value = [...older, ...messages.value];
    if (!data.hasMore) noMoreHistory.value = true;
  } catch {
    toast.add({ title: "Failed to load older messages", color: "error" });
  } finally {
    loadingOlder.value = false;
  }
}

// Auto-scroll to newest, but only when the user is already near the bottom, so
// reading history isn't yanked away.
const feed = ref<HTMLElement | null>(null);
function scheduleAutoScroll() {
  const el = feed.value;
  if (!el) return;
  const nearBottom = el.scrollHeight - el.scrollTop - el.clientHeight < 80;
  if (nearBottom) nextTick(() => (el.scrollTop = el.scrollHeight));
}

function preview(m: AdminMessage): string {
  const p = m.payload as Record<string, unknown> | null;
  if (p && typeof p === "object" && "truncated" in p) return `⚠ truncated (${p.bytes} bytes)`;
  if (m.type === "state.member") {
    const ui = (p as { ui?: { header?: { text?: string }; main?: { components?: unknown[] } } })
      ?.ui;
    const header = ui?.header?.text ? `"${ui.header.text}"` : "";
    const count = ui?.main?.components?.length ?? 0;
    return `${header} ${count} component${count === 1 ? "" : "s"}`.trim();
  }
  const value = (p as { value?: unknown })?.value;
  const json = JSON.stringify(value ?? p);
  return json && json.length > 160 ? json.slice(0, 160) + "…" : (json ?? "");
}

function full(m: AdminMessage): string {
  return JSON.stringify(m.payload, null, 2);
}

const expanded = ref<Set<number>>(new Set());
function toggle(seq: number) {
  const next = new Set(expanded.value);
  if (next.has(seq)) next.delete(seq);
  else next.add(seq);
  expanded.value = next;
}

let timer: ReturnType<typeof setInterval> | null = null;
function stopTimer() {
  if (timer) clearInterval(timer);
  timer = null;
}
function syncTimer() {
  stopTimer();
  if (props.active && props.live && !paused.value) timer = setInterval(poll, 1500);
}

watch(
  () => [props.active, props.roomId, JSON.stringify(filter.value)] as const,
  ([active]) => {
    if (active) {
      loadInitial().then(syncTimer);
    } else {
      stopTimer();
    }
  },
  { immediate: true },
);
watch(paused, syncTimer);
onBeforeUnmount(stopTimer);

const dirMeta = {
  member_to_host: { icon: "i-lucide-arrow-up", color: "text-primary-400", label: "player→host" },
  host_to_member: { icon: "i-lucide-arrow-down", color: "text-emerald-400", label: "host→player" },
} as const;
</script>

<template>
  <div class="space-y-2">
    <div class="flex items-center justify-between">
      <h3 class="text-xs uppercase tracking-wide text-primary-400">
        Activity log
        <span class="text-muted normal-case">({{ messages.length }} loaded)</span>
      </h3>
      <div class="flex items-center gap-2">
        <UBadge v-if="live" :color="paused ? 'neutral' : 'success'" variant="subtle" size="sm">
          {{ paused ? "paused" : "live" }}
        </UBadge>
        <UBadge v-else color="warning" variant="subtle" size="sm">history</UBadge>
        <UButton
          v-if="live"
          size="xs"
          color="neutral"
          variant="ghost"
          :icon="paused ? 'i-lucide-play' : 'i-lucide-pause'"
          @click="
            () => {
              paused = !paused;
            }
          "
        />
      </div>
    </div>

    <div class="flex flex-wrap items-center gap-2">
      <USelect
        v-model="typesModel"
        :items="typeItems"
        multiple
        placeholder="Types"
        size="sm"
        class="w-48"
      />
      <USelect v-model="userModel" :items="userItems" size="sm" class="w-40" />
      <USelect
        v-if="eventItems.length > 1"
        v-model="eventModel"
        :items="eventItems"
        size="sm"
        class="w-40"
      />
      <UButton
        v-if="filtered"
        size="xs"
        color="neutral"
        variant="ghost"
        icon="i-lucide-x"
        @click="clearFilter"
      >
        Clear filters
      </UButton>
    </div>

    <div ref="feed" class="h-96 overflow-auto rounded-md border border-default bg-elevated/50 p-2">
      <div v-if="loadingInitial" class="text-muted p-2 text-sm">Loading activity…</div>
      <div v-else-if="messages.length === 0" class="text-muted p-2 text-sm">
        {{ filtered ? "No activity matches these filters." : "No activity yet." }}
      </div>
      <template v-else>
        <div class="mb-2 flex justify-center">
          <UButton
            v-if="canLoadOlder"
            size="xs"
            color="neutral"
            variant="subtle"
            :loading="loadingOlder"
            @click="loadOlder"
          >
            Load older
          </UButton>
          <span v-else class="text-muted text-xs">— start of history —</span>
        </div>

        <ul class="space-y-1 font-mono text-xs">
          <li
            v-for="m in messages"
            :key="m.seq"
            class="rounded px-1.5 py-1 hover:bg-elevated"
            @click="toggle(m.seq)"
          >
            <div class="flex items-center gap-2">
              <span class="text-muted tabular-nums">{{ fmtTimestamp(m.timestamp) }}</span>
              <UIcon
                :name="dirMeta[m.direction].icon"
                :class="dirMeta[m.direction].color"
                class="shrink-0"
              />
              <UBadge color="neutral" variant="subtle" size="sm">{{ m.type }}</UBadge>
              <span class="text-default">{{ label(m) }}</span>
              <span v-if="m.event" class="text-primary-300">· {{ m.event }}</span>
              <span class="text-muted truncate">{{ preview(m) }}</span>
            </div>
            <pre
              v-if="expanded.has(m.seq)"
              class="mt-1 max-h-60 overflow-auto whitespace-pre-wrap break-all rounded bg-default p-2 text-muted"
              >{{ full(m) }}</pre
            >
          </li>
        </ul>
      </template>
    </div>
    <p class="text-muted text-xs">Click a row to expand its payload.</p>
  </div>
</template>
