<script setup lang="ts">
import { computed, ref, watch } from 'vue';
import type { InvoiceAnalysisGroup } from '@nusa-erp/core-manifest';
import ErpChart, { type ChartSeries } from '@/components/common/ErpChart.vue';
import PivotTable from '@/components/common/PivotTable.vue';
import LoadingState from '@/components/common/LoadingState.vue';
import EmptyState from '@/components/common/EmptyState.vue';
import PageHeader from '@/components/common/PageHeader.vue';
import { useRequest } from '@/composables/useRequest';
import { downloadCsv } from '@/lib/csv';
import { accountingApi } from '@/features/accounting/api/accounting.service';
import { formatIdr, todayIso, yearStartIso } from '@/features/accounting/accounting.meta';

type Measure = 'untaxed' | 'total' | 'quantity';
const MEASURES: Array<{ value: Measure; title: string }> = [
  { value: 'untaxed', title: 'Untaxed total' },
  { value: 'total', title: 'Total with tax' },
  { value: 'quantity', title: 'Quantity' },
];
const GROUPS: Array<{ value: InvoiceAnalysisGroup; title: string }> = [
  { value: 'CATEGORY', title: 'Product category' },
  { value: 'PRODUCT', title: 'Product' },
  { value: 'PARTNER', title: 'Partner' },
  { value: 'SALESPERSON', title: 'Salesperson' },
];
/** More series than this cannot be told apart in a chart: the rest is one "Other" series (the table lists all) */
const CHART_SERIES = 6;

const dateFrom = ref(yearStartIso());
const dateTo = ref(todayIso());
const side = ref<'CUSTOMER' | 'VENDOR'>('CUSTOMER');
const groupBy = ref<InvoiceAnalysisGroup>('CATEGORY');
const measure = ref<Measure>('untaxed');
const chart = ref<'bar' | 'line'>('bar');

const report = useRequest(() =>
  accountingApi.getInvoiceAnalysis({ dateFrom: dateFrom.value || undefined, dateTo: dateTo.value || undefined, side: side.value, groupBy: groupBy.value }),
);
watch([dateFrom, dateTo, side, groupBy], () => report.run(), { immediate: true });
const rows = computed(() => report.data.value?.rows ?? []);

const months = computed(() => [...new Set(rows.value.map((r) => r.month))].sort().map((m) => ({ key: m, label: new Date(`${m}-01`).toLocaleDateString('en', { month: 'short', year: 'numeric' }) })));
// Largest first
const groups = computed(() => {
  const totals = new Map<string, { label: string; value: number }>();
  for (const r of rows.value) totals.set(r.key, { label: r.label, value: (totals.get(r.key)?.value ?? 0) + r[measure.value] });
  return [...totals].sort((a, b) => b[1].value - a[1].value).map(([key, g]) => ({ key, label: g.label }));
});
const cells = computed(() => Object.fromEntries(rows.value.map((r) => [`${r.key}|${r.month}`, r[measure.value]])));
const series = computed<ChartSeries[]>(() => {
  const values = (keys: string[]) => months.value.map((m) => keys.reduce((a, k) => a + (cells.value[`${k}|${m.key}`] ?? 0), 0));
  const shown = groups.value.slice(0, CHART_SERIES).map((g) => ({ name: g.label, values: values([g.key]) }));
  const rest = groups.value.slice(CHART_SERIES).map((g) => g.key);
  return rest.length ? [...shown, { name: 'Other', values: values(rest) }] : shown;
});

const format = (v: number) => (measure.value === 'quantity' ? new Intl.NumberFormat('en').format(v) : formatIdr(String(v)));
const axisFormat = (v: number) => new Intl.NumberFormat('en', { notation: 'compact' }).format(v);
const measureLabel = computed(() => MEASURES.find((m) => m.value === measure.value)!.title);
const groupLabel = computed(() => GROUPS.find((g) => g.value === groupBy.value)!.title);

function exportCsv() {
  downloadCsv(`invoice-analysis-${dateFrom.value}_${dateTo.value}`, [
    [groupLabel.value, 'Month', 'Untaxed total', 'Total with tax', 'Quantity'],
    ...rows.value.map((r) => [r.label, r.month, r.untaxed, r.total, r.quantity]),
  ]);
}
</script>

<template>
  <div class="wp-page pa-4 pa-md-6">
    <PageHeader title="Invoice Analysis" subtitle="Posted invoices and bills by month; credit notes are subtracted." />

    <section class="wp-card mb-4" aria-label="Report filters">
      <div class="wp-toolbar">
        <v-select v-model="side" :items="[{ value: 'CUSTOMER', title: 'Customers' }, { value: 'VENDOR', title: 'Vendors' }]" label="Documents of" density="compact" variant="outlined" hide-details />
        <v-select v-model="groupBy" :items="GROUPS" label="Group by" density="compact" variant="outlined" hide-details />
        <v-select v-model="measure" :items="MEASURES" label="Measure" density="compact" variant="outlined" hide-details />
        <v-text-field v-model="dateFrom" type="date" label="From" density="compact" variant="outlined" hide-details />
        <v-text-field v-model="dateTo" type="date" label="To" density="compact" variant="outlined" hide-details />
        <v-btn-toggle v-model="chart" mandatory density="compact" variant="outlined" aria-label="Chart type">
          <v-btn value="bar" icon="mdi-chart-bar" aria-label="Bar chart" />
          <v-btn value="line" icon="mdi-chart-line" aria-label="Line chart" />
        </v-btn-toggle>
        <v-btn variant="tonal" class="text-none" prepend-icon="mdi-download-outline" :disabled="!rows.length" @click="exportCsv">Export CSV</v-btn>
      </div>
    </section>

    <v-alert v-if="report.error.value" type="error" variant="tonal" density="compact" class="mb-4">{{ report.error.value }}</v-alert>
    <LoadingState v-if="report.loading.value && !report.data.value" :rows="4" :columns="3" />
    <EmptyState v-else-if="!rows.length" icon="mdi-chart-bar" title="No data" description="No posted document matches the filters." />

    <template v-else>
      <section class="wp-card pa-4 mb-4">
        <ErpChart :type="chart" :categories="months.map((m) => m.label)" :series="series" :format="format" :axis-format="axisFormat" :stacked="chart === 'bar'" :height="320" :label="`${measureLabel} by month and ${groupLabel.toLowerCase()}`" />
      </section>
      <section class="wp-card">
        <PivotTable :rows="groups" :cols="months" :cells="cells" :row-header="groupLabel" :measure-label="measureLabel" :format="format" :caption="`${measureLabel} by ${groupLabel.toLowerCase()} and month`" />
      </section>
    </template>
  </div>
</template>
