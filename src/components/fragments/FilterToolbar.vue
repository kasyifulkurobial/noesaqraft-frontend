<script setup lang="ts">
export interface FilterOption {
  id: string;
  label: string;
  icon?: string;
  badge?: number | string;
}

defineProps<{
  options: FilterOption[];
  modelValue: string;
}>();

const emit = defineEmits<{
  (e: 'update:modelValue', value: string): void;
  (e: 'change', value: string): void;
}>();

function selectFilter(id: string | null | undefined) {
  if (!id) return;
  emit('update:modelValue', id);
  emit('change', id);
}
</script>

<template>
  <div class="erp-filter-toolbar">
    <v-btn-toggle
      class="filter-chips-container"
      :model-value="modelValue"
      mandatory
      divided
      density="compact"
      variant="text"
      color="primary"
      rounded="md"
      aria-label="Filter"
      @update:model-value="selectFilter"
    >
      <v-btn
        v-for="opt in options"
        :key="opt.id"
        :value="opt.id"
        class="filter-chip text-none"
        :prepend-icon="opt.icon"
        :aria-pressed="modelValue === opt.id"
      >
        <span class="chip-label">{{ opt.label }}</span>
        <span v-if="opt.badge !== undefined" class="chip-badge">{{ opt.badge }}</span>
      </v-btn>
    </v-btn-toggle>

    <div v-if="$slots.append" class="filter-actions">
      <slot name="append" />
    </div>
  </div>
</template>

<style scoped>
/* Segmented filter: one bordered group of compact options (status/type quick filters) */
.erp-filter-toolbar {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  min-width: 0;
}

.filter-chips-container {
  height: 38px;
  border: 1px solid var(--erp-border-control);
  background-color: var(--erp-surface);
  box-sizing: border-box;
  overflow: hidden;
}

.filter-chips-container .filter-chip.v-btn {
  height: auto;
  align-self: stretch;
  padding: 0 14px;
  border-radius: 0;
  font-size: 13px;
  font-weight: 500;
  color: var(--erp-text-secondary);
  white-space: nowrap;
}

.filter-chips-container .filter-chip.v-btn:hover {
  background-color: var(--erp-hover);
  color: var(--erp-text-primary);
}

.filter-chip :deep(.v-icon) {
  color: var(--erp-text-muted);
}

.filter-chips-container .filter-chip.v-btn.v-btn--active {
  background-color: var(--erp-primary-soft);
  color: var(--erp-text-primary);
  font-weight: 600;
}

.filter-chip.v-btn--active :deep(.v-icon) {
  color: var(--erp-link);
}

.chip-badge {
  min-width: 18px;
  margin-left: 6px;
  padding: 0 5px;
  border-radius: 9px;
  background-color: var(--erp-disabled-bg);
  color: var(--erp-text-secondary);
  font-size: 11px;
  font-weight: 600;
  line-height: 18px;
  text-align: center;
  font-variant-numeric: tabular-nums;
}

.filter-chip.v-btn--active .chip-badge {
  background-color: var(--erp-surface);
  color: var(--erp-text-primary);
}

.filter-actions {
  display: flex;
  align-items: center;
  gap: 8px;
  min-width: 0;
  max-width: 100%;
  margin-left: auto;
}

/* Responsive: stack toolbar cleanly on narrow viewports */
@media (max-width: 960px) {
  .erp-filter-toolbar {
    flex-direction: column;
    align-items: stretch;
    gap: 10px;
  }

  .filter-chips-container {
    width: 100%;
    overflow-x: auto;
    scrollbar-width: none;
    -webkit-overflow-scrolling: touch;
  }

  .filter-chips-container::-webkit-scrollbar {
    display: none;
  }

  .filter-actions {
    margin-left: 0;
    width: 100%;
  }

  .filter-actions :deep(.erp-search-field) {
    flex: 1 1 auto;
    min-width: 0;
  }

  .filter-actions :deep(.view-switcher-group) {
    flex-shrink: 0;
  }
}

@media (max-width: 480px) {
  .filter-actions {
    flex-wrap: wrap;
  }

  .filter-actions :deep(.erp-search-field) {
    width: 100%;
    flex: 1 1 100%;
  }

  .filter-actions :deep(.view-switcher-group) {
    width: 100%;
    display: flex;
  }

  .filter-actions :deep(.view-btn) {
    flex: 1 1 0;
    justify-content: center;
  }
}
</style>
