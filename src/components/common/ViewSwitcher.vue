<script setup lang="ts">
export type ViewMode = 'list' | 'kanban' | 'grid' | 'bar' | 'line' | 'pie' | 'table' | 'graph' | 'pivot' | 'activity';

withDefaults(
  defineProps<{
    modelValue: ViewMode;
    availableViews?: ViewMode[];
    size?: 'small' | 'default';
  }>(),
  {
    availableViews: () => ['list', 'kanban'],
    size: 'small',
  },
);

const emit = defineEmits<{
  (e: 'update:modelValue', value: ViewMode): void;
}>();

const viewConfig: Record<ViewMode, { label: string; icon: string }> = {
  list: { label: 'List', icon: 'mdi-format-list-bulleted' },
  kanban: { label: 'Kanban', icon: 'mdi-view-column-outline' },
  grid: { label: 'Cards', icon: 'mdi-view-grid-outline' },
  bar: { label: 'Bar', icon: 'mdi-chart-bar' },
  line: { label: 'Line', icon: 'mdi-chart-line' },
  pie: { label: 'Donut', icon: 'mdi-chart-donut' },
  table: { label: 'Table', icon: 'mdi-table' },
  graph: { label: 'Graph', icon: 'mdi-chart-bar' },
  pivot: { label: 'Pivot', icon: 'mdi-table-large' },
  activity: { label: 'Activity', icon: 'mdi-clock-check-outline' },
};

function onChange(value: ViewMode | null | undefined) {
  if (value) emit('update:modelValue', value);
}
</script>

<template>
  <v-btn-toggle
    class="view-switcher-group"
    :class="{ 'is-compact': size === 'small' }"
    :model-value="modelValue"
    mandatory
    divided
    density="compact"
    variant="text"
    color="primary"
    rounded="md"
    aria-label="View mode"
    @update:model-value="onChange"
  >
    <v-btn
      v-for="mode in availableViews"
      :key="mode"
      :value="mode"
      class="view-btn text-none"
      :title="`${viewConfig[mode]?.label || mode} view`"
      :prepend-icon="viewConfig[mode]?.icon"
      :aria-pressed="modelValue === mode"
    >
      {{ viewConfig[mode]?.label }}
    </v-btn>
  </v-btn-toggle>
</template>

<style scoped>
.view-switcher-group {
  flex-shrink: 0;
  height: 36px;
  border: 1px solid var(--erp-border-control);
  background-color: var(--erp-surface);
  overflow: hidden;
}

.view-switcher-group .view-btn.v-btn {
  /* Fill the whole bordered group so the active background has no inset gap */
  height: auto;
  align-self: stretch;
  padding: 0 12px;
  border-radius: 0;
  color: var(--erp-text-secondary);
  font-size: 13px;
  font-weight: 500;
}

.view-switcher-group.is-compact .view-btn.v-btn {
  padding: 0 10px;
  font-size: 12px;
}

.view-switcher-group .view-btn.v-btn:hover {
  background-color: var(--erp-hover);
  color: var(--erp-text-primary);
}

.view-switcher-group .view-btn.v-btn.v-btn--active {
  background-color: var(--erp-primary-soft);
  color: var(--erp-text-primary);
  font-weight: 600;
}

.view-btn :deep(.v-icon) {
  color: var(--erp-text-muted);
}

.view-switcher-group .view-btn.v-btn.v-btn--active :deep(.v-icon) {
  color: var(--erp-action);
}
</style>
