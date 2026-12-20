<script setup lang="ts">
/**
 * Controls shown in the top-right corner of a chart (Odoo graph view style):
 * Measures menu, highest/lowest-first sort toggles and how many entries to plot.
 */
export interface ChartMeasure {
  key: string;
  label: string;
}
export type ChartSort = 'desc' | 'asc' | null;

defineProps<{
  measures: ChartMeasure[];
  /** 0 = all */
  limitOptions?: number[];
}>();

const measure = defineModel<string>('measure', { required: true });
const sort = defineModel<ChartSort>('sort', { default: null });
const limit = defineModel<number>('limit', { required: true });

function toggleSort(next: 'desc' | 'asc') {
  sort.value = sort.value === next ? null : next;
}
</script>

<template>
  <div class="chart-controls">
    <v-menu location="bottom end">
      <template #activator="{ props }">
        <v-btn v-bind="props" variant="text" size="small" class="chart-btn" append-icon="mdi-menu-down">
          Measures
        </v-btn>
      </template>
      <v-list density="compact" min-width="220">
        <v-list-item
          v-for="m in measures"
          :key="m.key"
          :title="m.label"
          :active="measure === m.key"
          @click="measure = m.key"
        >
          <template #prepend>
            <v-icon :icon="measure === m.key ? 'mdi-check' : ''" size="16" class="chart-check" />
          </template>
        </v-list-item>
      </v-list>
    </v-menu>

    <div class="chart-sort" role="group" aria-label="Sort">
      <v-btn
        icon="mdi-sort-descending"
        size="small"
        variant="text"
        class="chart-btn"
        :class="{ 'is-on': sort === 'desc' }"
        :aria-pressed="sort === 'desc'"
        title="Highest first"
        aria-label="Highest first"
        @click="toggleSort('desc')"
      />
      <v-btn
        icon="mdi-sort-ascending"
        size="small"
        variant="text"
        class="chart-btn"
        :class="{ 'is-on': sort === 'asc' }"
        :aria-pressed="sort === 'asc'"
        title="Lowest first"
        aria-label="Lowest first"
        @click="toggleSort('asc')"
      />
    </div>

    <v-select
      v-model="limit"
      :items="(limitOptions ?? [0, 5, 10, 20, 50, 100]).map((n) => ({ title: n === 0 ? 'All' : String(n), value: n }))"
      label="Show"
      density="compact"
      variant="outlined"
      bg-color="surface"
      hide-details
      class="chart-limit"
    />
  </div>
</template>

<style scoped>
.chart-controls {
  --chart-ctl-h: 38px;
  display: flex;
  align-items: center;
  gap: 8px;
  flex-wrap: wrap;
}
.chart-sort {
  display: inline-flex;
  gap: 4px;
}
.chart-controls .chart-btn.v-btn {
  height: var(--chart-ctl-h);
  /* Same line as the Show field: Vuetify outlines are the text colour at 38% */
  border: 1px solid color-mix(in srgb, var(--erp-text-primary) 38%, transparent);
  background-color: var(--erp-surface);
  color: var(--erp-text-secondary);
  text-transform: none;
  letter-spacing: 0;
  border-radius: var(--erp-radius-md, 8px);
}
.chart-controls .chart-btn.v-btn:hover {
  background-color: var(--erp-hover);
  color: var(--erp-text-primary);
}
.chart-controls .chart-sort .chart-btn.v-btn {
  width: var(--chart-ctl-h);
}
/* A sort that is switched on is filled, so it is clear which order the chart follows */
.chart-controls .chart-btn.v-btn.is-on {
  background-color: var(--erp-primary-soft);
  border-color: var(--erp-action);
  color: var(--erp-action);
}
.chart-limit {
  width: 110px;
  --v-input-control-height: var(--chart-ctl-h);
}
.chart-limit :deep(.v-field) {
  --v-field-padding-top: 0px;
  --v-field-padding-bottom: 0px;
  align-items: center;
}
.chart-limit :deep(.v-field__input) {
  min-height: var(--chart-ctl-h);
  padding-top: 0;
  padding-bottom: 0;
}
.chart-check {
  width: 16px;
}
</style>
