<script setup lang="ts">
import ConfirmDialog from './ConfirmDialog.vue';
import type { BulkActionResult } from '@/composables/useListBulkActions';

const props = withDefaults(
  defineProps<{
    selectedCount: number;
    busy?: boolean;
    result?: BulkActionResult | null;
    deleteOpen?: boolean;
    canExport?: boolean;
    canDuplicate?: boolean;
    canArchive?: boolean;
    canUnarchive?: boolean;
    canDelete?: boolean;
    deleteTitle?: string;
    deleteMessage?: string;
  }>(),
  {
    busy: false,
    result: null,
    deleteOpen: false,
    canExport: true,
    canDuplicate: false,
    canArchive: false,
    canUnarchive: false,
    canDelete: false,
    deleteTitle: 'Delete selected records?',
    deleteMessage: '',
  },
);

const emit = defineEmits<{
  (e: 'export'): void;
  (e: 'duplicate'): void;
  (e: 'archive'): void;
  (e: 'unarchive'): void;
  (e: 'delete'): void;
  (e: 'clear'): void;
  (e: 'dismiss-result'): void;
  (e: 'update:deleteOpen', v: boolean): void;
}>();
</script>

<template>
  <v-alert
    v-if="result"
    :type="result.ok ? 'success' : 'warning'"
    variant="tonal"
    density="compact"
    closable
    class="mb-4"
    @click:close="emit('dismiss-result')"
  >
    <div>{{ result.summary }}</div>
    <ul v-if="result.failures.length" class="bulk-failures">
      <li v-for="line in result.failures" :key="line">{{ line }}</li>
    </ul>
  </v-alert>

  <div v-if="selectedCount > 0" class="bulk-bar" role="toolbar" aria-label="Bulk actions on selected records">
    <span class="bulk-count">{{ selectedCount }} selected</span>
    <v-btn
      v-if="canExport"
      variant="text"
      size="small"
      class="text-none"
      prepend-icon="mdi-download-outline"
      :disabled="busy"
      @click="emit('export')"
    >
      Export CSV
    </v-btn>
    <v-btn
      v-if="canDuplicate"
      variant="text"
      size="small"
      class="text-none"
      prepend-icon="mdi-content-copy"
      :loading="busy"
      @click="emit('duplicate')"
    >
      Duplicate
    </v-btn>
    <v-btn
      v-if="canArchive"
      variant="text"
      size="small"
      class="text-none"
      prepend-icon="mdi-archive-outline"
      :loading="busy"
      @click="emit('archive')"
    >
      Archive
    </v-btn>
    <v-btn
      v-if="canUnarchive"
      variant="text"
      size="small"
      class="text-none"
      prepend-icon="mdi-restore"
      :loading="busy"
      @click="emit('unarchive')"
    >
      Unarchive
    </v-btn>
    <slot name="actions" />
    <v-btn
      v-if="canDelete"
      variant="text"
      size="small"
      color="error"
      class="text-none"
      prepend-icon="mdi-delete-outline"
      :disabled="busy"
      @click="emit('update:deleteOpen', true)"
    >
      Delete ({{ selectedCount }})
    </v-btn>
    <v-btn variant="text" size="small" class="text-none ml-auto" @click="emit('clear')">
      Clear selection
    </v-btn>
  </div>

  <ConfirmDialog
    :model-value="deleteOpen"
    :title="deleteTitle"
    :message="deleteMessage || `Permanently delete ${selectedCount} selected record(s)? Records referenced by existing transactions will be skipped.`"
    confirm-text="Delete"
    color="error"
    :loading="busy"
    @update:model-value="emit('update:deleteOpen', $event)"
    @confirm="emit('delete')"
  />
</template>

<style scoped>
.bulk-bar {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 4px 8px;
  margin-bottom: 12px;
  padding: 6px 12px;
  border: 1px solid var(--erp-border-control);
  border-radius: var(--erp-radius-md, 8px);
  background-color: var(--erp-primary-soft);
}

.bulk-count {
  font-size: 13px;
  font-weight: 600;
  color: var(--erp-text-primary);
}

.bulk-failures {
  margin: 4px 0 0;
  padding-left: 18px;
}
</style>
