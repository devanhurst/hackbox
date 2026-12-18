<script setup lang="ts">
import type { TableColumn } from "@nuxt/ui";
import type { AdminRoom } from "~/types";

defineProps<{ rooms: AdminRoom[]; loading?: boolean }>();
const emit = defineEmits<{ revive: [string]; remove: [AdminRoom] }>();

const columns: TableColumn<AdminRoom>[] = [
  { accessorKey: "code", header: "Code" },
  { id: "status", header: "Status" },
  { id: "members", header: "Players" },
  { id: "activity", header: "Activity" },
  { id: "settings", header: "Settings" },
  { accessorKey: "createdAt", header: "Created" },
  { id: "ended", header: "Ended / Expires" },
  { id: "actions", header: "" },
];
</script>

<template>
  <UTable
    :data="rooms"
    :columns="columns"
    :loading="loading"
    :empty="'No rooms yet.'"
    class="flex-1"
  >
    <template #code-cell="{ row }">
      <ULink
        :to="`/rooms/${row.original.id}`"
        class="font-bold tracking-wider text-base text-primary hover:underline"
      >
        {{ row.original.code }}
      </ULink>
    </template>

    <template #status-cell="{ row }">
      <StatusBadge :room="row.original" />
    </template>

    <template #members-cell="{ row }">
      <span :class="row.original.memberCount ? '' : 'text-dimmed'">
        <template v-if="isLive(row.original)">
          {{ row.original.onlineCount || 0 }} online /
        </template>
        {{ row.original.memberCount || 0 }}
      </span>
    </template>

    <template #activity-cell="{ row }">
      <div v-if="row.original.playerMessages" class="leading-tight">
        <div>{{ fmtNumber(row.original.playerMessages) }} inputs</div>
        <div class="text-xs text-muted">last {{ fmtAgo(row.original.lastActivityAt) }}</div>
      </div>
      <span v-else-if="row.original.lastActivityAt" class="text-muted">
        host only · {{ fmtAgo(row.original.lastActivityAt) }}
      </span>
      <span v-else class="text-dimmed">none</span>
    </template>

    <template #settings-cell="{ row }">
      <SettingsBadges :room="row.original" />
    </template>

    <template #createdAt-cell="{ row }">
      <span class="text-muted">{{ fmt(row.original.createdAt) }}</span>
    </template>

    <template #ended-cell="{ row }">
      <span class="text-muted">{{ endLabel(row.original) }}</span>
    </template>

    <template #actions-cell="{ row }">
      <div class="flex justify-end gap-2">
        <UButton
          v-if="!isLive(row.original)"
          size="xs"
          color="neutral"
          variant="subtle"
          @click="emit('revive', row.original.id)"
        >
          revive
        </UButton>
        <UButton size="xs" color="error" variant="subtle" @click="emit('remove', row.original)">
          delete
        </UButton>
      </div>
    </template>
  </UTable>
</template>
