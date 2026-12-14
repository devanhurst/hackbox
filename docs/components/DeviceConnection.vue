<template>
  <div v-if="!room" class="create">
    <button class="btn btn-primary" type="button" :disabled="creating" @click="create">
      {{ creating ? "Creating…" : "Create Room" }}
    </button>
    <p v-if="createError" class="error">{{ createError }}</p>
  </div>

  <div v-else class="card">
    <div class="header">
      <div class="code">{{ room.code }}</div>
      <p class="muted">
        Join at
        <a :href="room.joinUrl" target="_blank" rel="noopener">{{ room.joinUrl }}</a>
      </p>
      <span class="badge" :class="statusTone">{{ status }}</span>
      <p v-if="roomError" class="error">{{ roomError.message }}</p>
    </div>

    <div class="section">
      <p class="muted">
        Players: {{ online.length }} online<span v-if="players.size > online.length">
          · {{ players.size - online.length }} offline</span
        >
      </p>
      <div v-if="players.size > 0" class="badges">
        <span
          v-for="player in players.values()"
          :key="player.id"
          class="badge"
          :class="player.online ? 'brand' : 'neutral'"
        >
          {{ player.name || "(no name)" }}
        </span>
      </div>
    </div>

    <div class="section">
      <p class="muted">
        Messages from players
        <span class="small">(<code>msg</code> on submit, <code>change</code> while editing)</span>
      </p>
      <p v-if="messages.length === 0" class="muted small">
        Interact with a component on a player's screen to see what your host receives.
      </p>
      <ul v-else class="log">
        <li v-for="m in messages" :key="m.id">
          <span class="badge" :class="m.type === 'msg' ? 'brand' : 'neutral'">{{ m.type }}</span>
          <span class="entry">
            {{ m.player }} · <strong>{{ m.event }}</strong> = {{ m.value }}
            <span v-if="m.ms !== undefined" class="muted">({{ m.ms }}ms)</span>
          </span>
        </li>
      </ul>
    </div>
  </div>
</template>

<script setup lang="ts">
// The playground's host, built on the Hackbox JavaScript SDK (sdk/host and
// sdk/vue): the same code a JS/TS game would use.
import { computed, onBeforeUnmount, ref, shallowRef } from "vue";
import { createRoom, type MemberState, type PlayerMessage, type Room } from "@hackbox/host";
import { usePlayers, useRoomError, useStatus } from "@hackbox/vue";
import { siblingPreviewHost } from "./previewHosts";

// Optional overrides for the backend endpoints (VITE_API_URL, VITE_RELAY_HOST).
// Left empty by default: the playground derives them from the current origin at
// runtime (in production the docs are served from hackbox.ca alongside the
// api/relay, a workers.dev Preview uses its branch's api and relay Previews,
// and in dev it points at the local Worker ports).
const config = {
  apiUrl: (import.meta.env.VITE_API_URL as string | undefined) || "",
  relayHost: (import.meta.env.VITE_RELAY_HOST as string | undefined) || "",
};

const room = shallowRef<Room | null>(null);
const creating = ref(false);
const createError = ref<string | null>(null);

const status = useStatus(room);
const players = usePlayers(room);
const roomError = useRoomError(room);
const online = computed(() => [...players.value.values()].filter((p) => p.online));

const statusTone = computed(() => {
  if (status.value === "live") return "good";
  if (status.value === "ended") return "bad";
  return "warn";
});

// The newest player messages, for the log.
const MAX_MESSAGES = 8;
const messages = ref<
  { id: number; type: string; player: string; event: string; value: string; ms?: number }[]
>([]);
let messageId = 0;

function logMessage(message: PlayerMessage) {
  messages.value = [
    {
      id: messageId++,
      type: message.type,
      player: message.player.name || message.player.id.slice(0, 8),
      event: message.event,
      value: JSON.stringify(message.value),
      ms: message.ms,
    },
    ...messages.value,
  ].slice(0, MAX_MESSAGES);
}

// The screen the editor last sent, so players who join later see it too.
let currentScreen: MemberState | null = null;

// A Preview of the docs is served on workers.dev, which has no /api or /r
// routes of its own. A branch Preview talks to the same branch's api, relay and
// client Previews; a deployment URL has no branch to match, so it uses
// production.
function previewHost(worker: string): string | undefined {
  const hostname = window.location.hostname;
  if (!hostname.endsWith(".workers.dev")) return undefined;
  return siblingPreviewHost(hostname, "hackbox-docs", worker) ?? "hackbox.ca";
}

function resolveEndpoints() {
  if (import.meta.env.DEV) {
    return {
      apiUrl: config.apiUrl || "http://localhost:8787/api",
      relayUrl: config.relayHost ? `ws://${config.relayHost}` : "ws://localhost:1999",
      playerUrl: "http://localhost:9001",
    };
  }
  const apiHost = previewHost("hackbox-api");
  const relayHost = config.relayHost || previewHost("hackbox-relay") || window.location.host;
  const clientHost = previewHost("hackbox-client");
  return {
    apiUrl: config.apiUrl || (apiHost ? `https://${apiHost}/api` : `${window.location.origin}/api`),
    relayUrl: `wss://${relayHost}`,
    playerUrl: clientHost ? `https://${clientHost}` : window.location.origin,
  };
}

async function create() {
  creating.value = true;
  createError.value = null;
  try {
    const created = await createRoom({ ...resolveEndpoints(), key: "docs-playground" });
    created.on("join", (player) => {
      if (currentScreen) created.update(player, currentScreen);
    });
    created.on("msg", logMessage);
    created.on("change", logMessage);
    room.value = created;
  } catch (error) {
    createError.value = error instanceof Error ? error.message : "Couldn't create a room.";
  } finally {
    creating.value = false;
  }
}

onBeforeUnmount(() => {
  room.value?.dispose();
});

defineExpose({
  /** Show a complete member state to every player in the room. */
  sendUpdate(data: MemberState) {
    currentScreen = data;
    const current = room.value;
    if (current && players.value.size > 0) current.update(current.everyone(), data);
  },
});
</script>

<style scoped>
.create {
  text-align: center;
}
.card {
  border: 1px solid var(--vp-c-divider);
  border-radius: 12px;
  background: var(--vp-c-bg-soft);
  padding: 20px;
  box-shadow: 0 6px 20px rgba(0, 0, 0, 0.08);
}
.header {
  text-align: center;
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 6px;
}
.code {
  font-family: var(--vp-font-family-mono);
  font-size: 30px;
  font-weight: 700;
  letter-spacing: 0.1em;
  color: var(--vp-c-brand-1);
}
.section {
  margin-top: 16px;
  padding-top: 16px;
  border-top: 1px solid var(--vp-c-divider);
}
.muted {
  margin: 0;
  font-size: 14px;
  color: var(--vp-c-text-2);
}
.small {
  font-size: 12px;
}
.error {
  margin: 4px 0 0;
  font-size: 14px;
  color: var(--vp-c-danger-1);
}
.badges {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
  margin-top: 8px;
}
.badge {
  display: inline-block;
  border-radius: 999px;
  padding: 1px 10px;
  font-size: 12px;
  font-weight: 500;
}
.badge.good {
  background: var(--vp-c-green-soft);
  color: var(--vp-c-green-1);
}
.badge.bad {
  background: var(--vp-c-danger-soft);
  color: var(--vp-c-danger-1);
}
.badge.warn {
  background: var(--vp-c-warning-soft);
  color: var(--vp-c-warning-1);
}
.badge.brand {
  background: var(--vp-c-brand-soft);
  color: var(--vp-c-brand-1);
}
.badge.neutral {
  background: var(--vp-c-default-soft);
  color: var(--vp-c-text-2);
}
.log {
  list-style: none;
  margin: 8px 0 0;
  padding: 0;
  display: flex;
  flex-direction: column;
  gap: 4px;
  font-family: var(--vp-font-family-mono);
  font-size: 12px;
}
.log li {
  display: flex;
  gap: 8px;
  margin: 0;
}
.entry {
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.btn {
  border-radius: 8px;
  padding: 10px 24px;
  font-size: 16px;
  font-weight: 600;
  cursor: pointer;
  border: 1px solid transparent;
}
.btn-primary {
  background: var(--vp-button-brand-bg);
  color: var(--vp-button-brand-text);
}
.btn-primary:hover:not(:disabled) {
  background: var(--vp-button-brand-hover-bg);
}
.btn:disabled {
  opacity: 0.6;
  cursor: wait;
}
</style>
