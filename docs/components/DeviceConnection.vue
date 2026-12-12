<template>
  <div v-if="!room" class="text-center space-y-2">
    <UButton @click="create" :loading="creating" size="xl" label="Create Room" />
    <p v-if="createError" class="text-sm text-error">{{ createError }}</p>
  </div>

  <UCard v-else class="shadow-lg">
    <div class="space-y-4">
      <div class="text-center space-y-1">
        <div class="text-3xl font-mono font-bold text-primary tracking-wider">{{ room.code }}</div>
        <p class="text-sm text-muted">
          Join at
          <a :href="room.joinUrl" target="_blank" rel="noopener" class="text-primary underline">{{
            room.joinUrl
          }}</a>
        </p>
        <UBadge :color="statusColor" variant="subtle" size="sm">{{ status }}</UBadge>
        <p v-if="roomError" class="text-sm text-error">{{ roomError.message }}</p>
      </div>

      <div class="pt-4 border-t border-default space-y-2">
        <p class="text-sm text-muted">
          Players: {{ online.length }} online<span v-if="players.size > online.length">
            · {{ players.size - online.length }} offline</span
          >
        </p>
        <div v-if="players.size > 0" class="flex flex-wrap gap-2">
          <UBadge
            v-for="player in players.values()"
            :key="player.id"
            :color="player.online ? 'primary' : 'neutral'"
            variant="subtle"
            size="md"
          >
            {{ player.name || "(no name)" }}
          </UBadge>
        </div>
      </div>

      <div class="pt-4 border-t border-default space-y-2">
        <p class="text-sm text-muted">
          Messages from players
          <span class="text-xs"
            >(<code>msg</code> on submit, <code>change</code> while editing)</span
          >
        </p>
        <p v-if="messages.length === 0" class="text-sm text-dimmed">
          Interact with a component on a player's screen to see what your host receives.
        </p>
        <ul v-else class="space-y-1 font-mono text-xs">
          <li v-for="m in messages" :key="m.id" class="flex gap-2">
            <UBadge :color="m.type === 'msg' ? 'primary' : 'neutral'" variant="subtle" size="sm">
              {{ m.type }}
            </UBadge>
            <span class="truncate">
              {{ m.player }} · <strong>{{ m.event }}</strong> = {{ m.value }}
              <span v-if="m.ms !== undefined" class="text-dimmed">({{ m.ms }}ms)</span>
            </span>
          </li>
        </ul>
      </div>
    </div>
  </UCard>
</template>

<script setup lang="ts">
// The playground's host, built on the Hackbox JavaScript SDK (sdk/host and
// sdk/vue): the same code a JS/TS game would use.
import { createRoom, type MemberState, type PlayerMessage, type Room } from "@hackbox/host";
import { usePlayers, useRoomError, useStatus } from "@hackbox/vue";
import { siblingPreviewHost } from "~/utils/previewHosts";

const config = useRuntimeConfig();

const room = shallowRef<Room | null>(null);
const creating = ref(false);
const createError = ref<string | null>(null);

const status = useStatus(room);
const players = usePlayers(room);
const roomError = useRoomError(room);
const online = computed(() => [...players.value.values()].filter((p) => p.online));

const statusColor = computed(() => {
  if (status.value === "live") return "success";
  if (status.value === "ended") return "error";
  return "warning";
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
  if (import.meta.dev) {
    return {
      apiUrl: config.public.apiUrl || "http://localhost:8787/api",
      relayUrl: config.public.relayHost ? `ws://${config.public.relayHost}` : "ws://localhost:1999",
      playerUrl: "http://localhost:9001",
    };
  }
  const apiHost = previewHost("hackbox-api");
  const relayHost = config.public.relayHost || previewHost("hackbox-relay") || window.location.host;
  const clientHost = previewHost("hackbox-client");
  return {
    apiUrl:
      config.public.apiUrl ||
      (apiHost ? `https://${apiHost}/api` : `${window.location.origin}/api`),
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
