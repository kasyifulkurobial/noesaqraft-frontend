<script setup lang="ts">
import { computed, ref, watch } from 'vue';
import {
  formatBalanceSheetAmount,
  roundingUnitLabel,
  scaleBalanceSheetNumber,
  type BalanceSheetRounding,
  type InvoiceAnalysisDocKind,
  type InvoiceAnalysisDto,
  type InvoiceAnalysisGroup,
  type InvoiceAnalysisMeasure,
  type InvoiceAnalysisRowDto,
  type InvoiceAnalysisStatusFilter,
} from '@nusa-erp/core-manifest';
import ErpChart, { type ChartSeries } from '@/components/common/ErpChart.vue';
import LoadingState from '@/components/common/LoadingState.vue';
import EmptyState from '@/components/common/EmptyState.vue';
import PageHeader from '@/components/common/PageHeader.vue';
import { useRequest } from '@/composables/useRequest';
import { downloadCsv, type CsvCell } from '@/lib/csv';
import { accountingApi } from '@/features/accounting/api/accounting.service';
import { todayIso, yearStartIso } from '@/features/accounting/accounting.meta';
import ReportRangeToolbar from '@/views/accounting/ReportRangeToolbar.vue';

const MEASURES: Array<{ value: InvoiceAnalysisMeasure; title: string; kind: 'money' | 'qty' | 'count' }> = [
  { value: 'untaxed', title: 'Untaxed Amount', kind: 'money' },
  { value: 'total', title: 'Total', kind: 'money' },
  { value: 'quantity', title: 'Product Quantity', kind: 'qty' },
  { value: 'averagePrice', title: 'Average Price', kind: 'money' },
  { value: 'margin', title: 'Margin', kind: 'money' },
  { value: 'inventoryValue', title: 'Inventory Value', kind: 'money' },
  { value: 'count', title: 'Count', kind: 'count' },
];

const GROUPS: Array<{ value: InvoiceAnalysisGroup; title: string }> = [
  { value: 'CATEGORY', title: 'Product Category' },
  { value: 'PRODUCT', title: 'Product' },
  { value: 'PARTNER', title: 'Partner' },
  { value: 'SALESPERSON', title: 'Salesperson' },
  { value: 'JOURNAL', title: 'Journal' },
  { value: 'STATUS', title: 'Status' },
];

const STATUS_FILTERS: Array<{ value: InvoiceAnalysisStatusFilter; title: string }> = [
  { value: 'POSTED', title: 'Invoiced (Posted)' },
  { value: 'DRAFT', title: 'To Invoice (Draft)' },
  { value: 'ALL', title: 'Posted & Draft' },
];

const DOC_KINDS: Array<{ value: InvoiceAnalysisDocKind; title: string }> = [
  { value: 'ALL', title: 'Invoices & Credit Notes' },
  { value: 'INVOICE', title: 'Invoices Only' },
  { value: 'CREDIT_NOTE', title: 'Credit Notes Only' },
];

const CHART_SERIES = 6;

const dateFrom = ref(yearStartIso());
const dateTo = ref(`${todayIso().slice(0, 4)}-12-31`);
const side = ref<'CUSTOMER' | 'VENDOR'>('CUSTOMER');
const statusFilter = ref<InvoiceAnalysisStatusFilter>('POSTED');
const docKind = ref<InvoiceAnalysisDocKind>('ALL');
const groupBy = ref<InvoiceAnalysisGroup>('CATEGORY');
const measure = ref<InvoiceAnalysisMeasure>('untaxed');
const rounding = ref<BalanceSheetRounding>('decimals');
const search = ref('');

const chartType = ref<'bar' | 'line' | 'donut'>('bar');
const stacked = ref(true);
const cumulative = ref(false);
const sortOrder = ref<'chrono' | 'asc' | 'desc'>('chrono');
const viewMode = ref<'split' | 'graph' | 'pivot'>('split');

const report = useRequest(() =>
  accountingApi.getInvoiceAnalysis({
    dateFrom: dateFrom.value || undefined,
    dateTo: dateTo.value || undefined,
    side: side.value,
    groupBy: groupBy.value,
    statusFilter: statusFilter.value,
    docKind: docKind.value,
  }),
);
watch([dateFrom, dateTo, side, groupBy, statusFilter, docKind], () => void report.run(), { immediate: true });

const data = computed(() => report.data.value as InvoiceAnalysisDto | null);
const currencySymbol = computed(() => data.value?.currencySymbol || 'Rp');
const activeRounding = computed(() => roundingUnitLabel(currencySymbol.value, rounding.value));
const activeMeasureMeta = computed(() => MEASURES.find((m) => m.value === measure.value)!);
const groupLabel = computed(() => GROUPS.find((g) => g.value === groupBy.value)!.title);

const searchTerm = computed(() => search.value.trim().toLowerCase());
const filteredRows = computed(() => {
  const term = searchTerm.value;
  const src = data.value?.rows ?? [];
  return term ? src.filter((r) => `${r.label} ${r.month}`.toLowerCase().includes(term)) : src;
});

interface CellBucket {
  untaxed: number;
  total: number;
  quantity: number;
  margin: number;
  inventoryValue: number;
  count: number;
}

const emptyBucket = (): CellBucket => ({
  untaxed: 0,
  total: 0,
  quantity: 0,
  margin: 0,
  inventoryValue: 0,
  count: 0,
});

function addRowToBucket(b: CellBucket, r: InvoiceAnalysisRowDto) {
  b.untaxed += r.untaxed ?? 0;
  b.total += r.total ?? 0;
  b.quantity += r.quantity ?? 0;
  b.margin += r.margin ?? r.untaxed ?? 0;
  b.inventoryValue += r.inventoryValue ?? 0;
  b.count += r.count ?? 1;
}

function measureOfBucket(b: CellBucket | undefined, m: InvoiceAnalysisMeasure): number {
  if (!b) return 0;
  if (m === 'untaxed') return b.untaxed;
  if (m === 'total') return b.total;
  if (m === 'quantity') return b.quantity;
  if (m === 'margin') return b.margin;
  if (m === 'inventoryValue') return b.inventoryValue;
  if (m === 'count') return b.count;
  return Math.abs(b.quantity) > 1e-9 ? b.untaxed / b.quantity : 0;
}

const matrix = computed(() => {
  const cellMap = new Map<string, CellBucket>();
  const rowTotals = new Map<string, { label: string; bucket: CellBucket }>();
  const colTotals = new Map<string, CellBucket>();
  const grand = emptyBucket();

  for (const r of filteredRows.value) {
    const ck = `${r.key}|${r.month}`;
    let cb = cellMap.get(ck);
    if (!cb) {
      cb = emptyBucket();
      cellMap.set(ck, cb);
    }
    addRowToBucket(cb, r);

    let rb = rowTotals.get(r.key);
    if (!rb) {
      rb = { label: r.label, bucket: emptyBucket() };
      rowTotals.set(r.key, rb);
    }
    addRowToBucket(rb.bucket, r);

    let mb = colTotals.get(r.month);
    if (!mb) {
      mb = emptyBucket();
      colTotals.set(r.month, mb);
    }
    addRowToBucket(mb, r);

    addRowToBucket(grand, r);
  }

  const m = measure.value;
  const baseMonths = [...colTotals.keys()].sort().map((ym) => ({
    key: ym,
    label: new Date(`${ym}-01T00:00:00Z`).toLocaleDateString('en', { month: 'long', year: 'numeric', timeZone: 'UTC' }),
    shortLabel: new Date(`${ym}-01T00:00:00Z`).toLocaleDateString('en', { month: 'short', year: 'numeric', timeZone: 'UTC' }),
    value: measureOfBucket(colTotals.get(ym), m),
    bucket: colTotals.get(ym)!,
  }));

  const sortedGroups = [...rowTotals.entries()]
    .map(([key, v]) => ({ key, label: v.label, value: measureOfBucket(v.bucket, m), bucket: v.bucket }))
    .sort((a, b) => (sortOrder.value === 'asc' ? a.value - b.value : b.value - a.value));

  return { cellMap, baseMonths, sortedGroups, grand, grandValue: measureOfBucket(grand, m) };
});

/** Applies Odoo 19 chronological / ascending / descending X-axis ordering and optional cumulative running sum. */
const chartData = computed(() => {
  const m = measure.value;
  const { cellMap, baseMonths, sortedGroups } = matrix.value;

  if (chartType.value === 'donut') {
    const top = sortedGroups.slice(0, 8);
    const rest = sortedGroups.slice(8);
    const items = rest.length
      ? [...top, { key: '__other__', label: 'Other', value: rest.reduce((s, g) => s + g.value, 0) }]
      : top;
    return {
      categories: items.map((g) => g.label),
      series: [{ name: activeMeasureMeta.value.title, values: items.map((g) => g.value) }] as ChartSeries[],
    };
  }

  const monthsOrdered =
    sortOrder.value === 'chrono'
      ? baseMonths
      : [...baseMonths].sort((a, b) => (sortOrder.value === 'asc' ? a.value - b.value : b.value - a.value));

  const valuesForKeys = (keys: string[]) => {
    const raw = monthsOrdered.map((mo) => {
      if (keys.length === 1) return measureOfBucket(cellMap.get(`${keys[0]}|${mo.key}`), m);
      const agg = emptyBucket();
      for (const k of keys) {
        const b = cellMap.get(`${k}|${mo.key}`);
        if (b) {
          agg.untaxed += b.untaxed;
          agg.total += b.total;
          agg.quantity += b.quantity;
          agg.margin += b.margin;
          agg.inventoryValue += b.inventoryValue;
          agg.count += b.count;
        }
      }
      return measureOfBucket(agg, m);
    });
    if (!cumulative.value) return raw;
    let run = 0;
    return raw.map((v) => {
      run += v;
      return run;
    });
  };

  // Single total line in Line mode when >1 groups unless stacked is off, or multi-series up to CHART_SERIES
  const shown = sortedGroups.slice(0, CHART_SERIES).map((g) => ({ name: g.label, values: valuesForKeys([g.key]) }));
  const rest = sortedGroups.slice(CHART_SERIES).map((g) => g.key);
  const series: ChartSeries[] = rest.length ? [...shown, { name: 'Other', values: valuesForKeys(rest) }] : shown;

  return {
    categories: monthsOrdered.map((mo) => mo.label),
    series,
  };
});

function formatMeasure(v: number): string {
  const kind = activeMeasureMeta.value.kind;
  if (kind === 'count') return new Intl.NumberFormat('en-US', { maximumFractionDigits: 0 }).format(Math.round(v));
  if (kind === 'qty') return new Intl.NumberFormat('en-US', { maximumFractionDigits: 2 }).format(v);
  return `${currencySymbol.value} ${formatBalanceSheetAmount(v, rounding.value)}`;
}

function formatTableCell(v: number): string {
  const kind = activeMeasureMeta.value.kind;
  if (kind === 'count') return new Intl.NumberFormat('en-US', { maximumFractionDigits: 0 }).format(Math.round(v));
  if (kind === 'qty') return new Intl.NumberFormat('en-US', { minimumFractionDigits: 0, maximumFractionDigits: 2 }).format(v);
  return formatBalanceSheetAmount(v, rounding.value);
}

function axisFormat(v: number): string {
  const kind = activeMeasureMeta.value.kind;
  if (kind !== 'money') return new Intl.NumberFormat('en-US', { notation: 'compact', maximumFractionDigits: 1 }).format(v);
  const scaled = scaleBalanceSheetNumber(v, rounding.value);
  return new Intl.NumberFormat('en-US', { notation: 'compact', maximumFractionDigits: 1 }).format(scaled);
}

const kpis = computed(() => {
  const { grand, grandValue, sortedGroups, baseMonths } = matrix.value;
  const marginPct = Math.abs(grand.untaxed) > 0.005 ? (grand.margin / Math.abs(grand.untaxed)) * 100 : null;
  const top = sortedGroups[0] ?? null;
  const posSum = sortedGroups.reduce((s, g) => s + Math.max(0, g.value), 0);
  const topShare = top && posSum > 0 ? Math.round((Math.max(0, top.value) / posSum) * 100) : null;
  return {
    grandValue,
    untaxed: grand.untaxed,
    margin: grand.margin,
    marginPct,
    count: grand.count,
    quantity: grand.quantity,
    monthsCount: baseMonths.length,
    top,
    topShare,
    maxAbsGroup: Math.max(1, ...sortedGroups.map((g) => Math.abs(g.value))),
  };
});

function cycleSortOrder() {
  sortOrder.value = sortOrder.value === 'chrono' ? 'desc' : sortOrder.value === 'desc' ? 'asc' : 'chrono';
}

function onExport(format: 'pdf' | 'xlsx' | 'csv') {
  const { cellMap, baseMonths, sortedGroups, grandValue } = matrix.value;
  if (format === 'csv') {
    const m = measure.value;
    const rows: CsvCell[][] = [[groupLabel.value, ...baseMonths.map((mo) => mo.shortLabel), `Total (${activeMeasureMeta.value.title})`]];
    for (const g of sortedGroups) {
      rows.push([
        g.label,
        ...baseMonths.map((mo) => formatTableCell(measureOfBucket(cellMap.get(`${g.key}|${mo.key}`), m))),
        formatTableCell(g.value),
      ]);
    }
    rows.push(['Total', ...baseMonths.map((mo) => formatTableCell(mo.value)), formatTableCell(grandValue)]);
    downloadCsv(`invoice-analysis-${dateFrom.value}_${dateTo.value}`, rows);
    return;
  }

  const url = accountingApi.invoiceAnalysisExportUrl({
    format,
    dateFrom: dateFrom.value || undefined,
    dateTo: dateTo.value || undefined,
    side: side.value,
    groupBy: groupBy.value,
    statusFilter: statusFilter.value,
    docKind: docKind.value,
    search: search.value || undefined,
    measure: measure.value,
    rounding: rounding.value,
  });
  window.open(url, '_blank', 'noopener');
}
</script>

<template>
  <div class="wp-page pa-4 pa-md-6 ina-root">
    <PageHeader
      title="Invoices Analysis"
      subtitle="Interactive multi-measure commercial & spend analytics across months, categories, products, partners and salespersons; credit notes subtract automatically."
    />

    <ReportRangeToolbar
      v-model:date-from="dateFrom"
      v-model:date-to="dateTo"
      v-model:search="search"
      v-model:rounding="rounding"
      default-preset="year"
      show-csv-export
      search-placeholder="Search category, product, partner or month…"
      :currency-symbol="currencySymbol"
      :export-disabled="!filteredRows.length"
      @export="onExport"
    >
      <template #extra-filters>
        <!-- Customers / Vendors -->
        <v-menu location="bottom start">
          <template #activator="{ props: menuProps }">
            <v-btn v-bind="menuProps" variant="outlined" prepend-icon="mdi-account-switch-outline" append-icon="mdi-menu-down">
              {{ side === 'CUSTOMER' ? 'Customers' : 'Vendors' }}
            </v-btn>
          </template>
          <v-card class="ina-menu-card" min-width="190">
            <v-list density="compact" class="py-1">
              <v-list-item :active="side === 'CUSTOMER'" @click="side = 'CUSTOMER'">
                <template #prepend>
                  <v-icon :icon="side === 'CUSTOMER' ? 'mdi-check' : ''" size="16" class="mr-2" />
                </template>
                <v-list-item-title>Customers</v-list-item-title>
              </v-list-item>
              <v-list-item :active="side === 'VENDOR'" @click="side = 'VENDOR'">
                <template #prepend>
                  <v-icon :icon="side === 'VENDOR' ? 'mdi-check' : ''" size="16" class="mr-2" />
                </template>
                <v-list-item-title>Vendors</v-list-item-title>
              </v-list-item>
            </v-list>
          </v-card>
        </v-menu>

        <!-- Status Facet (Invoiced / Draft / All) -->
        <v-menu location="bottom start">
          <template #activator="{ props: menuProps }">
            <v-btn v-bind="menuProps" variant="outlined" prepend-icon="mdi-filter-variant" append-icon="mdi-menu-down">
              {{ STATUS_FILTERS.find((s) => s.value === statusFilter)?.title }}
            </v-btn>
          </template>
          <v-card class="ina-menu-card" min-width="210">
            <v-list density="compact" class="py-1">
              <v-list-item
                v-for="st in STATUS_FILTERS"
                :key="st.value"
                :active="statusFilter === st.value"
                @click="statusFilter = st.value"
              >
                <template #prepend>
                  <v-icon :icon="statusFilter === st.value ? 'mdi-check' : ''" size="16" class="mr-2" />
                </template>
                <v-list-item-title>{{ st.title }}</v-list-item-title>
              </v-list-item>
              <v-divider class="my-1" />
              <v-list-item
                v-for="dk in DOC_KINDS"
                :key="dk.value"
                :active="docKind === dk.value"
                @click="docKind = dk.value"
              >
                <template #prepend>
                  <v-icon :icon="docKind === dk.value ? 'mdi-check' : ''" size="16" class="mr-2" />
                </template>
                <v-list-item-title>{{ dk.title }}</v-list-item-title>
              </v-list-item>
            </v-list>
          </v-card>
        </v-menu>

        <!-- Group By Dimension -->
        <v-menu location="bottom start">
          <template #activator="{ props: menuProps }">
            <v-btn v-bind="menuProps" variant="outlined" prepend-icon="mdi-layers-triple-outline" append-icon="mdi-menu-down">
              Group: {{ groupLabel }}
            </v-btn>
          </template>
          <v-card class="ina-menu-card" min-width="210">
            <v-list density="compact" class="py-1">
              <v-list-item
                v-for="g in GROUPS"
                :key="g.value"
                :active="groupBy === g.value"
                @click="groupBy = g.value"
              >
                <template #prepend>
                  <v-icon :icon="groupBy === g.value ? 'mdi-check' : ''" size="16" class="mr-2" />
                </template>
                <v-list-item-title>{{ g.title }}</v-list-item-title>
              </v-list-item>
            </v-list>
          </v-card>
        </v-menu>
      </template>
    </ReportRangeToolbar>

    <!-- Odoo 19 Measures & Graph Workbench Strip -->
    <section class="ina-workbench mb-4" aria-label="Measures and chart controls">
      <div class="ina-wb-left">
        <!-- Odoo 19 Measures Dropdown -->
        <v-menu location="bottom start">
          <template #activator="{ props: menuProps }">
            <v-btn v-bind="menuProps" color="primary" variant="tonal" append-icon="mdi-menu-down">
              Measures: {{ activeMeasureMeta.title }}
            </v-btn>
          </template>
          <v-card class="ina-menu-card" min-width="220">
            <v-list density="compact" class="py-1">
              <v-list-item
                v-for="m in MEASURES"
                :key="m.value"
                :active="measure === m.value"
                @click="measure = m.value"
              >
                <template #prepend>
                  <v-icon :icon="measure === m.value ? 'mdi-check' : ''" size="16" class="mr-2" />
                </template>
                <v-list-item-title>{{ m.title }}</v-list-item-title>
              </v-list-item>
            </v-list>
          </v-card>
        </v-menu>

        <!-- Chart Type: Bar | Area Line | Pie (Donut) -->
        <div class="ina-seg-group" role="group" aria-label="Chart type">
          <button
            type="button"
            class="ina-icon-btn"
            :class="{ 'is-active': chartType === 'bar' }"
            title="Bar chart"
            aria-label="Bar chart"
            @click="chartType = 'bar'"
          >
            <v-icon icon="mdi-chart-bar" size="18" />
          </button>
          <button
            type="button"
            class="ina-icon-btn"
            :class="{ 'is-active': chartType === 'line' }"
            title="Area line chart"
            aria-label="Area line chart"
            @click="chartType = 'line'"
          >
            <v-icon icon="mdi-chart-areaspline" size="18" />
          </button>
          <button
            type="button"
            class="ina-icon-btn"
            :class="{ 'is-active': chartType === 'donut' }"
            title="Pie / Donut distribution"
            aria-label="Pie distribution"
            @click="chartType = 'donut'"
          >
            <v-icon icon="mdi-chart-pie" size="18" />
          </button>
        </div>

        <!-- Odoo 19 Stacked / Cumulative / Sort Modifiers -->
        <div v-if="chartType !== 'donut'" class="ina-seg-group" role="group" aria-label="Chart modifiers">
          <button
            v-if="chartType === 'bar'"
            type="button"
            class="ina-icon-btn"
            :class="{ 'is-active': stacked }"
            title="Stacked bars"
            aria-label="Toggle stacked bars"
            @click="stacked = !stacked"
          >
            <v-icon icon="mdi-layers-outline" size="18" />
          </button>
          <button
            type="button"
            class="ina-icon-btn"
            :class="{ 'is-active': cumulative }"
            title="Cumulative running total"
            aria-label="Toggle cumulative running total"
            @click="cumulative = !cumulative"
          >
            <v-icon icon="mdi-chart-timeline-variant" size="18" />
          </button>
          <button
            type="button"
            class="ina-icon-btn ina-text-btn"
            :class="{ 'is-active': sortOrder !== 'chrono' }"
            title="Cycle X-axis & pivot sort order"
            @click="cycleSortOrder"
          >
            <v-icon
              :icon="
                sortOrder === 'desc'
                  ? 'mdi-sort-descending'
                  : sortOrder === 'asc'
                    ? 'mdi-sort-ascending'
                    : 'mdi-calendar-arrow-right'
              "
              size="17"
            />
            <span>{{ sortOrder === 'chrono' ? 'Chronological' : sortOrder === 'desc' ? 'Descending' : 'Ascending' }}</span>
          </button>
        </div>
      </div>

      <!-- View Switcher: Split (Graph + Pivot) | Graph | Pivot -->
      <div class="ina-seg-group" role="group" aria-label="View layout">
        <button
          type="button"
          class="ina-icon-btn ina-text-btn"
          :class="{ 'is-active': viewMode === 'split' }"
          @click="viewMode = 'split'"
        >
          <v-icon icon="mdi-view-agenda-outline" size="17" />
          <span>Split</span>
        </button>
        <button
          type="button"
          class="ina-icon-btn ina-text-btn"
          :class="{ 'is-active': viewMode === 'graph' }"
          @click="viewMode = 'graph'"
        >
          <v-icon icon="mdi-chart-line" size="17" />
          <span>Graph</span>
        </button>
        <button
          type="button"
          class="ina-icon-btn ina-text-btn"
          :class="{ 'is-active': viewMode === 'pivot' }"
          @click="viewMode = 'pivot'"
        >
          <v-icon icon="mdi-table" size="17" />
          <span>Pivot</span>
        </button>
      </div>
    </section>

    <v-alert v-if="report.error.value" type="error" variant="tonal" density="compact" class="mb-4">
      {{ report.error.value }}
    </v-alert>
    <LoadingState v-if="report.loading.value && !data" :rows="6" :columns="4" />
    <EmptyState
      v-else-if="!filteredRows.length"
      icon="mdi-chart-bar"
      title="No matching invoice lines"
      description="No documents match your active period, status and dimension filters."
    />

    <template v-else>
      <!-- Commercial BI Telemetry Strip -->
      <section class="wp-stat-strip ina-kpis mb-4" aria-label="Invoice analytics summary">
        <div class="wp-stat">
          <span class="wp-stat-label">{{ activeMeasureMeta.title }}</span>
          <span class="wp-stat-value" :class="{ alert: kpis.grandValue < -0.004 }">
            {{ formatMeasure(kpis.grandValue) }}
          </span>
          <span class="wp-stat-hint">Across {{ kpis.monthsCount }} active month(s)</span>
        </div>

        <div class="wp-stat">
          <div class="ina-stat-top">
            <span class="wp-stat-label">Gross margin</span>
            <span v-if="kpis.marginPct !== null" class="ina-pill" :class="{ 'is-ok': kpis.marginPct >= 0 }">
              {{ kpis.marginPct.toFixed(1) }}%
            </span>
          </div>
          <span class="wp-stat-value" :class="{ alert: kpis.margin < -0.004 }">
            {{ currencySymbol }} {{ formatBalanceSheetAmount(kpis.margin, rounding) }}
          </span>
          <span class="wp-stat-hint">Net untaxed: {{ currencySymbol }} {{ formatBalanceSheetAmount(kpis.untaxed, rounding) }}</span>
        </div>

        <div class="wp-stat">
          <span class="wp-stat-label">Document &amp; unit volume</span>
          <span class="wp-stat-value">{{ new Intl.NumberFormat('en-US').format(kpis.count) }} docs</span>
          <span class="wp-stat-hint">{{ new Intl.NumberFormat('en-US', { maximumFractionDigits: 2 }).format(kpis.quantity) }} total product units</span>
        </div>

        <div class="wp-stat">
          <div class="ina-stat-top">
            <span class="wp-stat-label">Top {{ groupLabel.toLowerCase() }}</span>
            <span v-if="kpis.topShare !== null" class="ina-pill">{{ kpis.topShare }}% share</span>
          </div>
          <span class="wp-stat-value ina-truncate" :title="kpis.top?.label">{{ kpis.top?.label ?? '—' }}</span>
          <span class="wp-stat-hint">{{ kpis.top ? formatMeasure(kpis.top.value) : 'No positive leader' }}</span>
        </div>
      </section>

      <!-- Full-Width Signed Graph Canvas -->
      <section v-if="viewMode !== 'pivot'" class="wp-card pa-4 mb-4 ina-chart-card">
        <div class="ina-card-head mb-2">
          <span class="wp-strong">
            {{ activeMeasureMeta.title }}{{ cumulative && chartType !== 'donut' ? ' (Cumulative)' : '' }} by {{ chartType === 'donut' ? groupLabel : `Month & ${groupLabel}` }}
          </span>
          <span v-if="activeRounding.note && activeMeasureMeta.kind === 'money'" class="wp-muted">
            {{ activeRounding.note }}
          </span>
        </div>
        <ErpChart
          :type="chartType"
          :categories="chartData.categories"
          :series="chartData.series"
          :format="formatMeasure"
          :axis-format="axisFormat"
          :stacked="chartType === 'bar' && stacked"
          :area="chartType === 'line'"
          :integer="measure === 'count'"
          :height="340"
          :label="`${activeMeasureMeta.title} by ${groupLabel.toLowerCase()}`"
        />
      </section>

      <!-- Full-Width Weighted Pivot Matrix -->
      <div v-if="viewMode !== 'graph'" class="wp-table-scroll ina-sheet">
        <v-table class="wp-table ina-table">
          <thead>
            <tr>
              <th scope="col" class="ina-col-group">
                {{ groupLabel }}
                <span v-if="activeRounding.note && activeMeasureMeta.kind === 'money'" class="wp-muted ml-2">
                  ({{ activeRounding.note }})
                </span>
              </th>
              <th v-for="mo in matrix.baseMonths" :key="mo.key" scope="col" class="ina-col-num">
                {{ mo.shortLabel }}
              </th>
              <th scope="col" class="ina-col-num">Total ({{ activeMeasureMeta.title }})</th>
            </tr>
          </thead>

          <tbody>
            <tr v-for="g in matrix.sortedGroups" :key="g.key">
              <td>
                <div class="ina-group-cell">
                  <span class="wp-strong">{{ g.label }}</span>
                  <span class="ina-bar-track" aria-hidden="true">
                    <span
                      class="ina-bar-fill"
                      :class="{ 'is-neg': g.value < 0 }"
                      :style="{ width: `${Math.min(100, Math.round((Math.abs(g.value) / kpis.maxAbsGroup) * 100))}%` }"
                    />
                  </span>
                </div>
              </td>

              <td
                v-for="mo in matrix.baseMonths"
                :key="mo.key"
                class="wp-num"
                :class="{
                  'wp-negative': measureOfBucket(matrix.cellMap.get(`${g.key}|${mo.key}`), measure) < -0.004,
                  'is-zero': Math.abs(measureOfBucket(matrix.cellMap.get(`${g.key}|${mo.key}`), measure)) < 0.005,
                }"
              >
                {{
                  matrix.cellMap.has(`${g.key}|${mo.key}`)
                    ? formatTableCell(measureOfBucket(matrix.cellMap.get(`${g.key}|${mo.key}`), measure))
                    : '—'
                }}
              </td>

              <td class="wp-num wp-strong" :class="{ 'wp-negative': g.value < -0.004 }">
                {{ formatTableCell(g.value) }}
              </td>
            </tr>
          </tbody>

          <tfoot>
            <tr class="ina-foot">
              <th scope="row">Total</th>
              <td
                v-for="mo in matrix.baseMonths"
                :key="mo.key"
                class="wp-num"
                :class="{ 'wp-negative': mo.value < -0.004 }"
              >
                {{ formatTableCell(mo.value) }}
              </td>
              <td class="wp-num" :class="{ 'wp-negative': matrix.grandValue < -0.004 }">
                {{ formatTableCell(matrix.grandValue) }}
              </td>
            </tr>
          </tfoot>
        </v-table>
      </div>
    </template>
  </div>
</template>

<style scoped>
.ina-root,
.ina-sheet,
.ina-chart-card {
  width: 100%;
}

.ina-menu-card {
  border: 1px solid var(--erp-border);
  box-shadow: var(--erp-shadow-md);
}

.ina-workbench {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 8px 14px;
}

.ina-wb-left {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 8px;
}

.ina-seg-group {
  display: inline-flex;
  align-items: stretch;
  height: 34px;
  border: 1px solid var(--erp-border-control);
  border-radius: var(--erp-radius-md);
  background: var(--erp-surface);
  overflow: hidden;
}

.ina-icon-btn {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  min-width: 36px;
  padding: 0 9px;
  border: none;
  border-right: 1px solid var(--erp-border);
  background: transparent;
  color: var(--erp-text-secondary);
  font: inherit;
  font-size: 12.5px;
  font-weight: 600;
  cursor: pointer;
  transition: background-color 0.14s ease, color 0.14s ease;
}

.ina-icon-btn:last-child {
  border-right: none;
}

.ina-icon-btn:hover {
  background: var(--erp-hover);
  color: var(--erp-text-primary);
}

.ina-icon-btn.is-active {
  background: var(--erp-primary-soft);
  color: var(--erp-action);
}

.ina-text-btn {
  gap: 5px;
  padding: 0 11px;
}

.ina-kpis .wp-stat {
  cursor: default;
}

.ina-kpis .wp-stat:hover {
  background: none;
}

.ina-stat-top {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
}

.ina-pill {
  display: inline-flex;
  align-items: center;
  padding: 1px 7px;
  border-radius: var(--erp-radius-sm);
  background: var(--erp-surface-raised);
  color: var(--erp-text-secondary);
  font-size: 11px;
  font-weight: 600;
}

.ina-pill.is-ok {
  background: var(--erp-status-success-bg);
  color: var(--erp-status-success);
}

.ina-truncate {
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.ina-card-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  font-size: 13px;
}

.ina-table {
  --wp-min-width: 780px;
  --wp-th-bg: var(--erp-surface-raised);
}

.ina-table th {
  text-align: left;
}

.ina-col-group {
  min-width: 230px;
}

.ina-col-num {
  min-width: 125px;
}

.ina-group-cell {
  display: flex;
  flex-direction: column;
  gap: 4px;
}

.ina-bar-track {
  display: block;
  max-width: 160px;
  height: 3px;
  border-radius: 2px;
  background: var(--erp-divider);
  overflow: hidden;
}

.ina-bar-fill {
  display: block;
  height: 100%;
  border-radius: 2px;
  background: var(--erp-action);
  opacity: 0.72;
}

.ina-bar-fill.is-neg {
  background: var(--erp-status-error);
}

.is-zero {
  color: var(--erp-text-muted);
}

.ina-foot th,
.ina-foot td {
  font-weight: 700;
  border-top: 2px solid var(--erp-border-strong) !important;
  background: var(--erp-surface-raised);
}
</style>
