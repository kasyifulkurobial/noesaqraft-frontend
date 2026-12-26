<script setup lang="ts">
import { computed, ref, watch } from 'vue';
import ErpChart from '@/components/common/ErpChart.vue';
import LoadingState from '@/components/common/LoadingState.vue';
import ViewSwitcher, { type ViewMode } from '@/components/common/ViewSwitcher.vue';
import { useRequest } from '@/composables/useRequest';
import { formatIdr } from '../invoicing.meta';

export interface GraphRow {
  key: string;
  label: string;
  count: number;
}
export interface GraphMeasure {
  value: string;
  title: string;
  /** The amounts to draw; left out = the number of records */
  series?: Array<{ field: string; name: string }>;
}

/** The filtered list as a chart: the page gives the numbers per group, this draws them */
const props = defineProps<{
  load: (groupBy: string) => Promise<GraphRow[]>;
  /** Changes when the filters do */
  filters: unknown;
  groups: Array<{ value: string; title: string }>;
  measures: GraphMeasure[];
  /** Names of the groups the server gives by code only (states) */
  names?: Record<string, string>;
  noun: string;
}>();

const TOP = 12;
const groupBy = ref(props.groups[0]!.value);
const measureKey = ref(props.measures[0]!.value);
const chart = ref<ViewMode>('bar');
const measure = computed(() => props.measures.find((m) => m.value === measureKey.value)!);
const series = computed(() => measure.value.series ?? [{ field: 'count', name: measure.value.title }]);

const graph = useRequest(() => props.load(groupBy.value));
watch([groupBy, () => props.filters], () => void graph.run(), { immediate: true, deep: true });

const amount = (row: GraphRow, field: string) => Number((row as unknown as Record<string, string | number>)[field] ?? 0);
const monthName = (key: string) => new Date(`${key}-01T00:00:00Z`).toLocaleDateString('en-GB', { timeZone: 'UTC', month: 'short', year: 'numeric' });

const bars = computed<Array<{ label: string; values: number[] }>>(() => {
  const rows = (graph.data.value ?? []).map((r) => ({ key: r.key, label: props.names?.[r.key] ?? (r.label || 'None'), values: series.value.map((s) => amount(r, s.field)) }));
  if (groupBy.value === 'month') {
    if (!rows.length) return [];
    // A month without documents is a gap worth seeing
    const byMonth = new Map(rows.map((r) => [r.key, r.values]));
    const last = rows.reduce((a, r) => (r.key > a ? r.key : a), '');
    const months: Array<{ label: string; values: number[] }> = [];
    const month = new Date(`${rows.reduce((a, r) => (r.key < a ? r.key : a), last)}-01T00:00:00Z`);
    for (let key = ''; key < last; month.setUTCMonth(month.getUTCMonth() + 1)) {
      key = month.toISOString().slice(0, 7);
      months.push({ label: monthName(key), values: byMonth.get(key) ?? series.value.map(() => 0) });
    }
    return months;
  }
  const size = (values: number[]) => values.reduce((a, v) => a + v, 0);
  rows.sort((a, b) => size(b.values) - size(a.values));
  if (rows.length <= TOP + 1) return rows;
  const rest = rows.slice(TOP);
  return [...rows.slice(0, TOP), { label: `${rest.length} others`, values: series.value.map((_, i) => rest.reduce((a, r) => a + r.values[i]!, 0)) }];
});
/** A donut shows one amount per slice: money in and money out are added up */
const donut = computed(() => chart.value === 'pie');
const chartSeries = computed(() =>
  donut.value
    ? [{ name: measure.value.title, values: bars.value.map((b) => b.values.reduce((a, v) => a + v, 0)) }]
    : series.value.map((s, i) => ({ name: s.name, values: bars.value.map((b) => b.values[i]!) })),
);
const totals = computed(() => series.value.map((s, i) => ({ name: s.name, value: bars.value.reduce((a, b) => a + b.values[i]!, 0) })));
const format = (v: number) => (measure.value.series ? formatIdr(v) : new Intl.NumberFormat('en').format(v));
const title = computed(() => `${measure.value.title} by ${props.groups.find((g) => g.value === groupBy.value)!.title.toLowerCase()}`);
</script>

<template>
  <section class="wp-card" :aria-busy="graph.loading.value">
    <div class="wp-toolbar mb-4">
      <v-select v-model="measureKey" :items="measures" label="Show" density="compact" hide-details />
      <v-select v-model="groupBy" :items="groups" label="Per" density="compact" hide-details />
      <v-spacer />
      <ViewSwitcher v-model="chart" :available-views="['bar', 'line', 'pie']" />
    </div>

    <div class="heading">
      <h2 class="wp-section-title">{{ title }}</h2>
      <p v-if="bars.length" class="totals">
        <span v-for="t in totals" :key="t.name">{{ t.name }} <strong class="wp-num">{{ format(t.value) }}</strong></span>
      </p>
    </div>
    <v-alert v-if="graph.error.value" type="error" variant="tonal" density="compact">{{ graph.error.value }}</v-alert>
    <LoadingState v-else-if="graph.loading.value && !graph.data.value" :rows="4" :columns="3" />
    <ErpChart
      v-else
      :type="donut ? 'donut' : chart === 'line' ? 'line' : 'bar'"
      :categories="bars.map((b) => b.label)"
      :series="chartSeries"
      :format="format"
      :integer="!measure.series"
      :height="360"
      :label="title"
      :empty-text="`No ${noun}s for these filters`"
    />
    <p v-if="groupBy !== 'status'" class="wp-hint mt-2">Cancelled {{ noun }}s are left out unless you filter on them.</p>
  </section>
</template>

<style scoped>
.heading {
  display: flex;
  flex-wrap: wrap;
  align-items: baseline;
  justify-content: space-between;
  gap: 4px 24px;
}

.totals {
  display: flex;
  flex-wrap: wrap;
  gap: 4px 20px;
  margin: 0 0 12px;
  font-size: 13px;
  color: var(--erp-text-secondary);
}

.totals strong {
  margin-left: 4px;
  color: var(--erp-text-primary);
}
</style>
