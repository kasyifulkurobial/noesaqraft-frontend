<script setup lang="ts">
import { computed, nextTick, onMounted, onUnmounted, ref, watch } from 'vue';
import { useRouter, useRoute } from 'vue-router';
import { useWorkspaceStore } from '@/stores/workspace';
import { salesApiService } from '@/features/sales/api/sales.service';
import PageHeader from '@/components/common/PageHeader.vue';
import DataTable, { type DataTableColumn } from '@/components/common/DataTable.vue';
import LoadingState from '@/components/common/LoadingState.vue';
import ViewSwitcher, { type ViewMode } from '@/components/common/ViewSwitcher.vue';
import AppDatePicker from '@/components/common/AppDatePicker.vue';
import { downloadCsv, type CsvCell } from '@/lib/csv';
import ChartControls, { type ChartMeasure, type ChartSort } from '@/components/common/ChartControls.vue';

type ReportTab = 'sales' | 'salespersons' | 'products' | 'customers' | 'commissions';

const router = useRouter();
const route = useRoute();
const workspaceStore = useWorkspaceStore();

const activeTab = ref<ReportTab>('sales');
const activeChartType = ref<ViewMode>('bar');
const breakdownLoading = ref(false);
const breakdownData = ref<any[]>([]);
const selectedCompareIds = ref<string[]>([]);
const metrics = ref<Awaited<ReturnType<typeof salesApiService.getDashboard>> | null>(null);
const loadError = ref<string | null>(null);
// Report period (by quotation date); empty = all time
const periodFrom = ref('');
const periodTo = ref('');
const periodError = computed(() =>
  periodFrom.value && periodTo.value && periodFrom.value > periodTo.value ? 'The start date cannot be after the end date' : '',
);
const hoveredIdx = ref<number | null>(null);

const chartWrapperRef = ref<HTMLElement | null>(null);
const containerWidth = ref(
  typeof window !== 'undefined' && window.innerWidth > 0 ? Math.max(800, window.innerWidth - 80) : 1200,
);
const CHART_HEIGHT = 580;
const AXIS_W = 130; // fixed value axis on the left; the plot beside it scrolls sideways
const SLOT_W = 100; // minimum width per entry, so every entry stays readable
const PAD_RIGHT = 40;
const CHART_PAD_TOP = 50;
const CHART_PAD_BOTTOM = 80;

const CHART_PALETTE = [
  '#1664C0',
  '#B45F06',
  '#1B7048',
  '#0E7C86',
  '#A8385F',
  '#5B6985',
  '#6FA3E6',
  '#8A5A00',
];

const REPORT_TITLES: Record<ReportTab, { title: string; subtitle: string }> = {
  sales: { title: 'Sales analysis', subtitle: 'Quotations, confirmed orders and revenue by month' },
  salespersons: { title: 'Sales by salesperson', subtitle: 'Orders and revenue per salesperson' },
  products: { title: 'Sales by product', subtitle: 'Units sold and revenue per product' },
  customers: { title: 'Sales by customer', subtitle: 'Orders and revenue per customer' },
  commissions: { title: 'Commissions analysis', subtitle: 'Commission earned, achieved revenue and targets per salesperson' },
};
const reportTitle = computed(() => REPORT_TITLES[activeTab.value].title);
const reportSubtitle = computed(() => REPORT_TITLES[activeTab.value].subtitle);

function determineActiveTab(): ReportTab {
  if (route.path.includes('salespersons')) return 'salespersons';
  if (route.path.includes('products')) return 'products';
  if (route.path.includes('customers')) return 'customers';
  if (route.path.includes('commissions')) return 'commissions';
  return 'sales';
}

const comparisonOptions = computed(() => {
  if (activeTab.value === 'sales') {
    return (breakdownData.value || []).map((m: any) => ({
      id: m.month,
      name: formatPeriod(m.month),
    }));
  }
  return (breakdownData.value || []).map((row: any) => ({
    id: row.id || row.name,
    name: row.name,
  }));
});

const filteredReportData = computed(() => {
  if (activeTab.value === 'sales') {
    if (!breakdownData.value.length) return [];
    if (!selectedCompareIds.value.length) return breakdownData.value;
    return breakdownData.value.filter((m: any) => selectedCompareIds.value.includes(m.month));
  }
  if (!selectedCompareIds.value.length) return breakdownData.value;
  return breakdownData.value.filter((row: any) => selectedCompareIds.value.includes(row.id || row.name));
});

// What a chart can plot per report (Odoo "Measures"). Money measures are in IDR excl. PPN; only additive ones have a meaningful total/share.
interface ReportMeasure extends ChartMeasure {
  money: boolean;
  additive: boolean;
}
const MEASURES: Record<ReportTab, ReportMeasure[]> = {
  sales: [
    { key: 'revenue', label: 'Revenue (excl. PPN)', money: true, additive: true },
    { key: 'orderCount', label: 'Confirmed orders', money: false, additive: true },
    { key: 'quotationCount', label: 'Open quotations', money: false, additive: true },
  ],
  salespersons: [
    { key: 'totalRevenue', label: 'Total revenue', money: true, additive: true },
    { key: 'orderCount', label: 'Confirmed orders', money: false, additive: true },
    { key: 'avgDealSize', label: 'Avg deal size', money: true, additive: false },
  ],
  products: [
    { key: 'totalRevenue', label: 'Total sales', money: true, additive: true },
    { key: 'unitsSold', label: 'Units sold', money: false, additive: true },
    { key: 'ordersCount', label: 'Orders count', money: false, additive: true },
  ],
  customers: [
    { key: 'totalRevenue', label: 'Total spent', money: true, additive: true },
    { key: 'orderCount', label: 'Confirmed orders', money: false, additive: true },
    { key: 'quotationCount', label: 'Quotations', money: false, additive: true },
  ],
  commissions: [
    { key: 'commission', label: 'Earned commission', money: true, additive: true },
    { key: 'achieved', label: 'Achieved', money: true, additive: true },
    { key: 'targetAmount', label: 'Target', money: true, additive: true },
  ],
};
const measureKey = ref('revenue');
const chartSort = ref<ChartSort>('desc'); // highest first unless switched off
const chartLimit = ref(10); // 0 = all
const measures = computed(() => MEASURES[activeTab.value]);
const measure = computed(() => measures.value.find((m) => m.key === measureKey.value) ?? measures.value[0]!);

function rowValue(item: any): number {
  return Number(item[measure.value.key] || 0);
}
function formatValue(v: string | number | undefined | null): string {
  return measure.value.money ? formatIdr(v) : new Intl.NumberFormat('id-ID', { maximumFractionDigits: 2 }).format(Number(v || 0));
}

const tablePage = ref(1);
const tableLimit = ref(10);

const COMPARE_CHIPS = 2;
function removeCompare(id: string) {
  selectedCompareIds.value = selectedCompareIds.value.filter((x) => x !== id);
}

const hasSelection = computed(() => selectedCompareIds.value.length > 0);
// Entries a chart may show: report rows with a value (months always count)
const chartPool = computed(() => {
  const rows = filteredReportData.value;
  return activeTab.value === 'sales' ? rows : rows.filter((r: any) => rowValue(r) > 0);
});
// Sorted and cut to "Show N"; the Compare selection is always shown completely
const chartRows = computed(() => {
  let rows = [...chartPool.value];
  const dir = chartSort.value;
  if (dir) rows.sort((a: any, b: any) => (dir === 'desc' ? rowValue(b) - rowValue(a) : rowValue(a) - rowValue(b)));
  const n = chartLimit.value;
  if (!hasSelection.value && n > 0 && rows.length > n) {
    // Without a sort the months stay chronological and the latest ones are kept
    rows = activeTab.value === 'sales' && !dir ? rows.slice(-n) : rows.slice(0, n);
  }
  return rows;
});
const chartNote = computed(() => {
  const plotted = chartRows.value.length;
  const pool = chartPool.value.length;
  const hidden = filteredReportData.value.length - pool;
  const parts: string[] = [];
  if (plotted < pool) parts.push(`${plotted} of ${pool} shown`);
  if (plotted > 12) parts.push('scroll sideways to see them all');
  if (hidden > 0) parts.push(`${hidden} without a value only in the Table view`);
  return parts.join(' · ');
});

const tableSource = computed(() => (activeTab.value === 'sales' ? [...filteredReportData.value].reverse() : filteredReportData.value));
const tableRows = computed(() => tableSource.value.slice((tablePage.value - 1) * tableLimit.value, tablePage.value * tableLimit.value));

function niceCeil(value: number): number {
  if (value <= 0) return 100;
  const exp = 10 ** Math.floor(Math.log10(value));
  const f = value / exp;
  return (f <= 1 ? 1 : f <= 2 ? 2 : f <= 5 ? 5 : 10) * exp;
}

// Vertical scale of the plotted entries, rounded up so the axis ticks are round numbers (the headline "Peak" is the real maximum)
const scaleMax = computed(() => niceCeil(Math.max(...chartRows.value.map(rowValue), 0)));

// Total svg width: the container, or wider when the entries need more room than that (then the plot scrolls)
const chartWidth = computed(() => {
  const room = Math.max(300, containerWidth.value - 48 - AXIS_W);
  return AXIS_W + Math.max(room, chartRows.value.length * SLOT_W + PAD_RIGHT);
});
const axisTicks = computed(() =>
  [1, 0.75, 0.5, 0.25, 0].map((f) => ({
    y: CHART_PAD_TOP + (CHART_HEIGHT - CHART_PAD_BOTTOM - CHART_PAD_TOP) * (1 - f),
    label: f === 0 ? formatValue(0) : formatValue(scaleMax.value * f),
  })),
);

// Bar/line labels are cut to what fits under one slot
const labelChars = computed(() => {
  const slot = (chartWidth.value - AXIS_W - PAD_RIGHT) / Math.max(1, chartRows.value.length);
  return Math.max(6, Math.floor(slot / 8));
});
function shortLabel(name: string): string {
  const max = labelChars.value;
  return name.length > max ? `${name.slice(0, max - 1)}…` : name;
}

// Total over everything that matches the filters (not only the plotted entries)
const totalAggregateRevenue = computed(() => filteredReportData.value.reduce((sum: number, d: any) => sum + rowValue(d), 0));

const barChartGeometry = computed(() => {
  const data = chartRows.value;
  const width = chartWidth.value;
  const height = CHART_HEIGHT;
  const padLeft = AXIS_W;
  const padRight = PAD_RIGHT;
  const padTop = CHART_PAD_TOP;
  const padBottom = CHART_PAD_BOTTOM;
  const baselineY = height - padBottom;
  const maxBarH = baselineY - padTop;

  if (!data.length) {
    return {
      items: [],
      width,
      height,
      padLeft,
      padRight,
      padTop,
      baselineY,
      maxBarH,
    };
  }

  const max = scaleMax.value || 1;
  const total = totalAggregateRevenue.value || 1; // share is of the whole selection, not of the page
  const count = data.length;
  const availableW = width - padLeft - padRight;
  const slotW = availableW / count;

  let barW: number;
  if (count === 1) {
    barW = Math.min(280, slotW * 0.45);
  } else if (count === 2) {
    barW = Math.min(240, slotW * 0.5);
  } else if (count <= 4) {
    barW = Math.min(200, Math.max(100, slotW * 0.58));
  } else if (count <= 8) {
    barW = Math.min(160, Math.max(80, slotW * 0.65));
  } else if (count <= 12) {
    barW = Math.min(120, Math.max(50, slotW * 0.72));
  } else {
    barW = Math.max(28, slotW * 0.82);
  }

  const items = data.map((item: any, i: number) => {
    const val = rowValue(item);
    const relativePct = Math.min(100, Math.max(4, Math.round((val / max) * 100)));
    const sharePct = measure.value.additive ? Math.round((val / total) * 100) : null;
    const center = padLeft + (i + 0.5) * slotW;
    const x = center - barW / 2;
    const barH = Math.max(12, (val / max) * maxBarH);
    const y = baselineY - barH;

    return {
      id: item.id || item.month || i,
      name: rowName(item),
      value: val,
      relativePct,
      sharePct,
      color: CHART_PALETTE[i % CHART_PALETTE.length] || '#1664C0',
      center,
      x,
      y,
      barW,
      barH,
    };
  });

  return { items, width, height, padLeft, padRight, padTop, baselineY, maxBarH };
});

// Circumference = 2 * PI * 180
interface DonutSlice {
  name: string;
  value: number;
  percent: number;
  color: string;
  dashLength: number;
  dashOffset: number;
}

const CIRCUMFERENCE = 1130.97;

// A donut shows the "Show N" entries; what is left is added up as "Others" (only for measures that can be added up)
const OTHERS_COLOR = '#B8C1D1';
const donutRows = computed(() => {
  const rows: { name: string; value: number; others?: boolean }[] = chartRows.value.map((d: any) => ({ name: rowName(d), value: rowValue(d) }));
  if (!measure.value.additive || hasSelection.value) return rows;
  const shown = new Set(chartRows.value);
  const rest = chartPool.value.filter((r: any) => !shown.has(r));
  if (rest.length) rows.push({ name: `Others (${rest.length})`, value: rest.reduce((sum: number, r: any) => sum + rowValue(r), 0), others: true });
  return rows;
});
const donutTotal = computed(() => donutRows.value.reduce((sum, r) => sum + r.value, 0));

const donutSlices = computed<DonutSlice[]>(() => {
  const data = donutRows.value;
  const total = donutTotal.value;
  if (!data.length || total === 0) return [];

  let accumulatedFraction = 0;

  return data.map((item: any, i: number) => {
    const val = item.value;
    const fraction = total > 0 ? Math.max(0, val / total) : 0;
    const dashLength = fraction * CIRCUMFERENCE;
    const dashOffset = accumulatedFraction * CIRCUMFERENCE;
    accumulatedFraction += fraction;

    return {
      name: item.name,
      value: val,
      percent: Math.round(fraction * 100),
      color: item.others ? OTHERS_COLOR : CHART_PALETTE[i % CHART_PALETTE.length] || '#1664C0',
      dashLength,
      dashOffset,
    };
  });
});

const lineChartData = computed(() => {
  const data = chartRows.value;
  const width = chartWidth.value;
  const height = CHART_HEIGHT;
  const padLeft = AXIS_W;
  const padRight = PAD_RIGHT;
  const padTop = CHART_PAD_TOP;
  const padBottom = CHART_PAD_BOTTOM;
  const baseline = height - padBottom;
  const chartW = width - padLeft - padRight;
  const chartH = baseline - padTop;
  const max = scaleMax.value || 1;

  if (!data.length) {
    return { lineD: '', areaD: '', points: [], isSingle: false, width, height, padLeft, padRight, padTop, baseline, chartH };
  }

  if (data.length === 1) {
    const item = data[0];
    const val = rowValue(item);
    const x = padLeft + chartW / 2;
    const y = baseline - (val / max) * chartH;
    return {
      lineD: `M ${padLeft} ${y} L ${width - padRight} ${y}`,
      areaD: `M ${padLeft} ${y} L ${width - padRight} ${y} L ${width - padRight} ${baseline} L ${padLeft} ${baseline} Z`,
      points: [{
        x,
        y,
        val,
        label: rowName(item),
        color: CHART_PALETTE[0] || '#1664C0',
      }],
      isSingle: true,
      width,
      height,
      padLeft,
      padRight,
      padTop,
      baseline,
      chartH,
    };
  }

  const points = data.map((item: any, i: number) => {
    const val = rowValue(item);
    const x = padLeft + (i / (data.length - 1)) * chartW;
    const y = baseline - (val / max) * chartH;
    return {
      x,
      y,
      val,
      label: rowName(item),
      color: CHART_PALETTE[i % CHART_PALETTE.length] || '#1664C0',
    };
  });

  const lineD = points.map((p, i) => `${i === 0 ? 'M' : 'L'} ${p.x.toFixed(1)} ${p.y.toFixed(1)}`).join(' ');
  const lastPt = points[points.length - 1]!;
  const firstPt = points[0]!;
  const areaD = `${lineD} L ${lastPt.x.toFixed(1)} ${baseline} L ${firstPt.x.toFixed(1)} ${baseline} Z`;

  return { lineD, areaD, points, isSingle: false, width, height, padLeft, padRight, padTop, baseline, chartH };
});

const summaryStats = computed(() => {
  const items = filteredReportData.value.map((d: any) => ({ name: rowName(d), value: rowValue(d) }));
  if (!items.length) return null;
  const total = items.reduce((sum, r) => sum + r.value, 0);
  const sorted = [...items].sort((a, b) => b.value - a.value);
  return {
    total: measure.value.additive ? total : null,
    avg: total / items.length,
    peak: sorted[0],
    lowest: sorted[sorted.length - 1],
  };
});

const periodColumns: DataTableColumn[] = [
  { key: 'month', label: 'Period' },
  { key: 'quotationCount', label: 'Open quotations', width: '160px' },
  { key: 'orderCount', label: 'Confirmed orders', width: '160px' },
  { key: 'revenue', label: 'Revenue (excl. PPN)', width: '200px' },
];

const salespersonColumns: DataTableColumn[] = [
  { key: 'name', label: 'Salesperson', sortable: true },
  { key: 'email', label: 'Email' },
  { key: 'orderCount', label: 'Confirmed orders', width: '150px', sortable: true },
  { key: 'totalRevenue', label: 'Total revenue', width: '180px', sortable: true },
  { key: 'avgDealSize', label: 'Avg deal size', width: '180px', sortable: true },
];

const productColumns: DataTableColumn[] = [
  { key: 'name', label: 'Product name', sortable: true },
  { key: 'sku', label: 'SKU', width: '140px' },
  { key: 'unitsSold', label: 'Units sold', width: '140px', sortable: true },
  { key: 'ordersCount', label: 'Orders count', width: '140px', sortable: true },
  { key: 'totalRevenue', label: 'Total sales', width: '180px', sortable: true },
];

const customerColumns: DataTableColumn[] = [
  { key: 'name', label: 'Customer name', sortable: true },
  { key: 'contact', label: 'Contact' },
  { key: 'quotationCount', label: 'Quotations', width: '130px', sortable: true },
  { key: 'orderCount', label: 'Confirmed orders', width: '150px', sortable: true },
  { key: 'totalRevenue', label: 'Total spent', width: '180px', sortable: true },
  { key: 'lastOrderDate', label: 'Last order', width: '140px' },
];

const commissionColumns: DataTableColumn[] = [
  { key: 'name', label: 'Salesperson', sortable: true },
  { key: 'planCount', label: 'Plans / Periods', width: '140px', sortable: true },
  { key: 'targetAmount', label: 'Total Target', width: '170px', sortable: true },
  { key: 'achieved', label: 'Achieved', width: '170px', sortable: true },
  { key: 'achievedRate', label: 'Avg Achievement', width: '140px', sortable: true },
  { key: 'commission', label: 'Earned Commission', width: '180px', sortable: true },
];

/** The rows of the report table (every record of the current period and comparison, not just the page on screen) */
function exportCsv() {
  const rows = tableSource.value;
  const sheets: Record<ReportTab, { file: string; head: string[]; row: (r: any) => CsvCell[] }> = {
    sales: {
      file: 'sales-analysis',
      head: ['Period', 'Open quotations', 'Confirmed orders', 'Revenue (excl. PPN)'],
      row: (r) => [formatPeriod(r.month), r.quotationCount, r.orderCount, r.revenue],
    },
    salespersons: {
      file: 'sales-by-salesperson',
      head: ['Salesperson', 'Email', 'Confirmed orders', 'Total revenue', 'Avg deal size'],
      row: (r) => [r.name, known(r.email), r.orderCount, r.totalRevenue, r.avgDealSize],
    },
    products: {
      file: 'sales-by-product',
      head: ['Product', 'SKU', 'Units sold', 'UoM', 'Orders count', 'Total sales'],
      row: (r) => [r.name, known(r.sku), r.unitsSold, r.uom, r.ordersCount, r.totalRevenue],
    },
    customers: {
      file: 'sales-by-customer',
      head: ['Customer', 'Email', 'Phone', 'Quotations', 'Confirmed orders', 'Total spent', 'Last order'],
      row: (r) => [r.name, known(r.email), known(r.phone), r.quotationCount, r.orderCount, r.totalRevenue, r.lastOrderDate ? String(r.lastOrderDate).slice(0, 10) : ''],
    },
    commissions: {
      file: 'commissions-analysis',
      head: ['Salesperson', 'Periods', 'Target', 'Achieved', 'Avg Achievement %', 'Earned Commission'],
      row: (r) => [r.name, r.planCount, r.targetAmount, r.achieved, r.achievedRate, r.commission],
    },
  };
  const sheet = sheets[activeTab.value];
  const period = periodFrom.value || periodTo.value ? `-${periodFrom.value || 'start'}_${periodTo.value || 'now'}` : '';
  downloadCsv(`${sheet.file}${period}`, [sheet.head, ...rows.map(sheet.row)]);
}

function formatIdr(amount: string | number | undefined | null): string {
  const num = typeof amount === 'string' ? parseFloat(amount) : Number(amount || 0);
  return new Intl.NumberFormat('id-ID', { style: 'currency', currency: 'IDR', maximumFractionDigits: 0 }).format(num);
}

function formatDate(dateStr: string | null | undefined): string {
  if (!dateStr) return '—';
  return new Date(dateStr).toLocaleDateString('en-GB', { year: 'numeric', month: 'short', day: 'numeric' });
}

/** "2026-11" → "Nov 2026" */
function formatPeriod(month: string | null | undefined): string {
  const m = /^(\d{4})-(\d{2})$/.exec(month || '');
  if (!m) return month || '—';
  return new Date(Date.UTC(Number(m[1]), Number(m[2]) - 1, 1)).toLocaleDateString('en-GB', { month: 'short', year: 'numeric', timeZone: 'UTC' });
}

function rowName(item: any): string {
  return item.name || formatPeriod(item.month);
}

/** The API answers "-" for a missing e-mail or phone */
function known(value: string | null | undefined): string {
  return value && value !== '-' ? value : '';
}

// Both rates are shares of every document in the period (draft, sent, confirmed and cancelled), so they read together
const documentTotal = computed(() => {
  const m = metrics.value;
  return m ? m.totalDraftQuotations + m.totalSentQuotations + m.totalConfirmedOrders + m.totalCancelledOrders : 0;
});

const conversionRate = computed(() => (documentTotal.value ? Math.round((metrics.value!.totalConfirmedOrders / documentTotal.value) * 100) : 0));

const cancellationRate = computed(() => (documentTotal.value ? Math.round((metrics.value!.totalCancelledOrders / documentTotal.value) * 100) : 0));

async function loadTabData() {
  activeTab.value = determineActiveTab();
  if (periodError.value) return;
  const range = { startDate: periodFrom.value || undefined, endDate: periodTo.value || undefined };
  breakdownLoading.value = true;
  loadError.value = null;
  try {
    if (activeTab.value === 'commissions') {
      const reportRows = await salesApiService.getCommissionReport();
      const filtered = reportRows.filter((r) => {
        const dFrom = r.dateFrom.slice(0, 10);
        const dTo = r.dateTo.slice(0, 10);
        if (range.startDate && dTo < range.startDate) return false;
        if (range.endDate && dFrom > range.endDate) return false;
        return true;
      });
      const byPerson = new Map<string, { id: string; name: string; planCount: number; targetAmount: number; achieved: number; commission: number }>();
      for (const r of filtered) {
        const cur = byPerson.get(r.userId) ?? {
          id: r.userId,
          name: r.userName,
          planCount: 0,
          targetAmount: 0,
          achieved: 0,
          commission: 0,
        };
        cur.planCount += 1;
        cur.targetAmount += r.targetAmount;
        cur.achieved += r.achieved;
        cur.commission += r.commission;
        byPerson.set(r.userId, cur);
      }
      breakdownData.value = Array.from(byPerson.values()).map((x) => ({
        ...x,
        achievedRate: x.targetAmount > 0 ? Math.round(((x.achieved / x.targetAmount) * 100) * 10) / 10 : 0,
      }));
      return;
    }
    const groupBy =
      activeTab.value === 'sales'
        ? 'sales'
        : activeTab.value === 'salespersons'
          ? 'salesperson'
          : activeTab.value === 'products'
            ? 'product'
            : 'customer';
    const [res, kpis] = await Promise.all([
      salesApiService.getReportingBreakdown({ groupBy, ...range }),
      activeTab.value === 'sales' ? salesApiService.getDashboard(range) : Promise.resolve(metrics.value),
    ]);
    breakdownData.value = res.rows || [];
    metrics.value = kpis;
  } catch (err: any) {
    loadError.value = err?.message || 'The report could not be loaded.';
  } finally {
    breakdownLoading.value = false;
  }
}

function clearPeriod() {
  periodFrom.value = '';
  periodTo.value = '';
}

const canDrill = computed(() => activeTab.value !== 'products' && activeTab.value !== 'commissions');

/** Opens the confirmed orders behind a customer, a salesperson or a period (the products have no order filter) */
function drillDown(row: any) {
  const query = new URLSearchParams({ status: 'CONFIRMED' });
  let title: string;
  let from = periodFrom.value;
  let to = periodTo.value;
  if (activeTab.value === 'customers') {
    query.set('customerId', row.id);
    title = row.name;
  } else if (activeTab.value === 'salespersons') {
    if (!row.id || row.id === 'unassigned') return;
    query.set('salespersonId', row.id);
    title = row.name;
  } else if (activeTab.value === 'sales') {
    const m = /^(\d{4})-(\d{2})$/.exec(row.month || '');
    if (!m) return;
    const monthStart = `${row.month}-01`;
    const monthEnd = `${row.month}-${String(new Date(Date.UTC(Number(m[1]), Number(m[2]), 0)).getUTCDate()).padStart(2, '0')}`;
    from = from && from > monthStart ? from : monthStart;
    to = to && to < monthEnd ? to : monthEnd;
    title = formatPeriod(row.month);
  } else {
    return;
  }
  if (from) query.set('startDate', from);
  if (to) query.set('endDate', to);
  const path = `/sales/orders?${query.toString()}`;
  workspaceStore.openTab({ moduleId: 'sales', viewId: 'orders', title: `Orders - ${title}`, icon: 'mdi-clipboard-list-outline', path, closable: true });
  router.push(path);
}

function drillDownById(id: string | number) {
  const row = filteredReportData.value.find((r: any) => (r.id || r.month) === id);
  if (row) drillDown(row);
}

function measureContainerWidth() {
  if (chartWrapperRef.value) {
    const w = chartWrapperRef.value.clientWidth || chartWrapperRef.value.getBoundingClientRect().width;
    if (w > 0) {
      containerWidth.value = Math.round(w);
    }
  }
}

let resizeObserver: ResizeObserver | null = null;

function setupObserver(el: HTMLElement | null) {
  if (resizeObserver) {
    resizeObserver.disconnect();
    resizeObserver = null;
  }
  if (!el) return;

  const updateWidth = () => {
    if (el) {
      const w = el.clientWidth || el.getBoundingClientRect().width;
      if (w > 0) {
        containerWidth.value = Math.round(w);
      }
    }
  };

  updateWidth();

  if (typeof ResizeObserver !== 'undefined') {
    resizeObserver = new ResizeObserver((entries) => {
      for (const entry of entries) {
        const w = entry.contentRect.width;
        if (w > 0) {
          containerWidth.value = Math.round(w);
        }
      }
    });
    resizeObserver.observe(el);
  }
}

watch(chartWrapperRef, (newEl) => {
  if (newEl) {
    nextTick(() => setupObserver(newEl));
  }
});

onMounted(() => {
  loadTabData();
  nextTick(() => {
    measureContainerWidth();
    if (chartWrapperRef.value) {
      setupObserver(chartWrapperRef.value);
    }
  });
  window.addEventListener('resize', measureContainerWidth);
});

onUnmounted(() => {
  if (resizeObserver) {
    resizeObserver.disconnect();
    resizeObserver = null;
  }
  window.removeEventListener('resize', measureContainerWidth);
});

watch(activeChartType, () => {
  nextTick(measureContainerWidth);
});

watch(activeTab, (tab) => {
  measureKey.value = MEASURES[tab][0]!.key;
  chartSort.value = 'desc';
  nextTick(measureContainerWidth);
});

watch(() => route.path, loadTabData);
watch([periodFrom, periodTo], loadTabData);

// A new tab, comparison or data set starts again on the first page
watch([activeTab, selectedCompareIds, breakdownData], () => {
  tablePage.value = 1;
});
</script>

<template>
  <div class="wp-page">
    <PageHeader :title="reportTitle" :subtitle="reportSubtitle">
      <template #actions>
        <v-btn variant="outlined" class="text-none" prepend-icon="mdi-download-outline" :disabled="breakdownLoading || !tableSource.length" @click="exportCsv">Export CSV</v-btn>
        <ViewSwitcher v-model="activeChartType" :available-views="['bar', 'line', 'pie', 'table']" />
      </template>
    </PageHeader>

    <div class="report-toolbar mb-4">
      <div class="report-filter report-compare">
        <span class="report-toolbar-label">
          <v-icon icon="mdi-scale-balance" size="20" /> Compare
        </span>
        <v-autocomplete
          v-model="selectedCompareIds"
          :items="comparisonOptions"
          item-title="name"
          item-value="id"
          multiple
          density="compact"
          variant="outlined"
          bg-color="surface"
          hide-details
          placeholder="All (default) or pick specific ones…"
          class="report-compare-field"
        >
          <!-- A long selection stays on one line: the first entries as chips, the rest as "+N" -->
          <template #selection="{ item, index }">
            <v-chip
              v-if="index < COMPARE_CHIPS"
              size="small"
              color="primary"
              closable
              class="compare-chip"
              @click:close="removeCompare(item.value as string)"
            >
              <span class="compare-chip-text">{{ item.title }}</span>
            </v-chip>
            <span v-else-if="index === COMPARE_CHIPS" class="compare-more">+{{ selectedCompareIds.length - COMPARE_CHIPS }}</span>
          </template>
        </v-autocomplete>
      </div>

      <div class="report-filter report-period">
        <span class="report-toolbar-label">
          <v-icon icon="mdi-calendar-range" size="20" /> Period
        </span>
        <AppDatePicker
          :model-value="periodFrom"
          label="From"
          density="compact"
          hide-details
          :max="periodTo || undefined"
          @update:model-value="periodFrom = $event ?? ''"
        />
        <AppDatePicker
          :model-value="periodTo"
          label="To"
          density="compact"
          hide-details
          :min="periodFrom || undefined"
          @update:model-value="periodTo = $event ?? ''"
        />
        <button v-if="periodFrom || periodTo" type="button" class="wp-btn-text" @click="clearPeriod">Clear period</button>
      </div>

      <div class="report-filter report-count">
        <button
          v-if="selectedCompareIds.length"
          type="button"
          class="wp-btn-text"
          @click="selectedCompareIds = []"
        >
          Reset (show all)
        </button>
        <span class="wp-muted text-caption">
          {{ activeChartType === 'bar' || activeChartType === 'line' ? chartRows.length : filteredReportData.length }} of {{ filteredReportData.length }} items shown
        </span>
      </div>
    </div>

    <v-alert v-if="loadError" type="error" variant="tonal" density="compact" class="mb-4">
      {{ loadError }}
    </v-alert>
    <v-alert v-if="periodError" type="warning" variant="tonal" density="compact" class="mb-4">
      {{ periodError }}
    </v-alert>

    <section v-if="activeTab === 'sales' && metrics" class="wp-card mb-4" aria-label="Overview">
      <dl class="wp-facts">
        <div>
          <dt>Confirmed order revenue</dt>
          <dd class="wp-num wp-strong">{{ formatIdr(metrics.totalConfirmedAmount) }}</dd>
          <dd class="wp-muted">{{ metrics.totalConfirmedOrders }} orders</dd>
        </div>
        <div>
          <dt>Sent quotation value</dt>
          <dd class="wp-num">{{ formatIdr(metrics.totalSentQuotationsAmount) }}</dd>
          <dd class="wp-muted">{{ metrics.totalSentQuotations }} awaiting confirmation</dd>
        </div>
        <div>
          <dt>Conversion rate</dt>
          <dd class="wp-num">{{ conversionRate }}%</dd>
          <dd class="wp-muted">Confirmed orders out of all {{ documentTotal }} documents</dd>
        </div>
        <div>
          <dt>Cancellation rate</dt>
          <dd class="wp-num">{{ cancellationRate }}%</dd>
          <dd class="wp-muted">{{ metrics.totalCancelledOrders }} cancelled out of all {{ documentTotal }} documents</dd>
        </div>
      </dl>
    </section>

    <LoadingState v-if="breakdownLoading" :rows="3" :columns="4" />

    <div v-else-if="filteredReportData.length > 0">
      <div ref="chartWrapperRef" class="chart-wrapper">

        <section v-if="activeChartType === 'bar'" class="wp-card mb-4">
          <div class="chart-header">
            <h2 class="wp-section-title mb-0">Distribution bar chart</h2>
            <span v-if="chartNote" class="wp-muted text-caption">{{ chartNote }}</span>
            <ChartControls
              v-model:measure="measureKey"
              v-model:sort="chartSort"
              v-model:limit="chartLimit"
              :measures="measures"
            />
          </div>

          <div class="chart-container py-2">
            <svg :width="AXIS_W" :height="CHART_HEIGHT" class="chart-axis" aria-hidden="true">
              <text
                v-for="t in axisTicks"
                :key="t.y"
                :x="AXIS_W - 14"
                :y="t.y + 4"
                text-anchor="end"
                font-size="11"
                fill="var(--erp-text-muted)"
                class="wp-num"
              >{{ t.label }}</text>
            </svg>
            <div class="chart-scroll">
            <svg
              :viewBox="`${AXIS_W} 0 ${barChartGeometry.width - AXIS_W} ${barChartGeometry.height}`"
              :style="{ minWidth: `${barChartGeometry.width - AXIS_W}px` }"
              class="chart-svg"
              preserveAspectRatio="none"
            >
              <defs>
                <linearGradient
                  v-for="(item, idx) in barChartGeometry.items"
                  :id="`barGrad-${idx}`"
                  :key="`grad-${idx}`"
                  x1="0"
                  y1="0"
                  x2="0"
                  y2="1"
                >
                  <stop offset="0%" :stop-color="item.color" stop-opacity="1" />
                  <stop offset="100%" :stop-color="item.color" stop-opacity="0.88" />
                </linearGradient>
              </defs>

              <line
                :x1="barChartGeometry.padLeft"
                :y1="barChartGeometry.padTop"
                :x2="barChartGeometry.width - barChartGeometry.padRight"
                :y2="barChartGeometry.padTop"
                stroke="var(--erp-divider)"
                stroke-dasharray="3"
              />

              <line
                :x1="barChartGeometry.padLeft"
                :y1="barChartGeometry.padTop + barChartGeometry.maxBarH * 0.25"
                :x2="barChartGeometry.width - barChartGeometry.padRight"
                :y2="barChartGeometry.padTop + barChartGeometry.maxBarH * 0.25"
                stroke="var(--erp-divider)"
                stroke-dasharray="3"
              />

              <line
                :x1="barChartGeometry.padLeft"
                :y1="barChartGeometry.padTop + barChartGeometry.maxBarH * 0.5"
                :x2="barChartGeometry.width - barChartGeometry.padRight"
                :y2="barChartGeometry.padTop + barChartGeometry.maxBarH * 0.5"
                stroke="var(--erp-divider)"
                stroke-dasharray="3"
              />

              <line
                :x1="barChartGeometry.padLeft"
                :y1="barChartGeometry.padTop + barChartGeometry.maxBarH * 0.75"
                :x2="barChartGeometry.width - barChartGeometry.padRight"
                :y2="barChartGeometry.padTop + barChartGeometry.maxBarH * 0.75"
                stroke="var(--erp-divider)"
                stroke-dasharray="3"
              />

              <line
                :x1="barChartGeometry.padLeft"
                :y1="barChartGeometry.baselineY"
                :x2="barChartGeometry.width - barChartGeometry.padRight"
                :y2="barChartGeometry.baselineY"
                stroke="var(--erp-border)"
                stroke-width="1.5"
              />

              <g
                v-for="(item, idx) in barChartGeometry.items"
                :key="item.id || idx"
                class="bar-group"
                :class="{ 'is-clickable': canDrill }"
                @click="canDrill && drillDownById(item.id)"
                @mouseenter="hoveredIdx = idx"
                @mouseleave="hoveredIdx = null"
              >
                <rect
                  v-if="hoveredIdx === idx"
                  :x="item.center - item.barW / 2 - 8"
                  :y="barChartGeometry.padTop"
                  :width="item.barW + 16"
                  :height="barChartGeometry.maxBarH"
                  fill="rgba(22, 100, 192, 0.05)"
                  rx="6"
                />

                <rect
                  :x="item.x"
                  :y="item.y"
                  :width="item.barW"
                  :height="item.barH"
                  :fill="`url(#barGrad-${idx})`"
                  rx="6"
                  ry="6"
                  class="bar-rect"
                  :class="{ 'bar-rect-hovered': hoveredIdx === idx }"
                >
                  <title>{{ item.name }}: {{ formatValue(item.value) }} <template v-if="item.sharePct !== null"> ({{ item.sharePct }}%)</template></title>
                </rect>

                <text
                  :x="item.center"
                  :y="item.y - 12"
                  text-anchor="middle"
                  font-size="12"
                  font-weight="600"
                  fill="var(--erp-text-primary)"
                  class="wp-num"
                >
                  {{ formatValue(item.value) }}
                </text>

                <text
                  :x="item.center"
                  :y="barChartGeometry.baselineY + 26"
                  text-anchor="middle"
                  font-size="12"
                  font-weight="600"
                  fill="var(--erp-text-secondary)"
                >
                  {{ shortLabel(item.name) }}
                  <title>{{ item.name }}</title>
                </text>

                <text
                  v-if="item.sharePct !== null"
                  :x="item.center"
                  :y="barChartGeometry.baselineY + 48"
                  text-anchor="middle"
                  font-size="11"
                  fill="var(--erp-text-muted)"
                  class="wp-num"
                >
                  {{ item.sharePct }}%
                </text>
              </g>
            </svg>
            </div>
          </div>

          <dl v-if="summaryStats" class="wp-facts mt-4 pt-3 border-t">
            <div v-if="summaryStats.total !== null">
              <dt>Total</dt>
              <dd class="wp-num wp-strong">{{ formatValue(summaryStats.total) }}</dd>
            </div>
            <div>
              <dt>Average per entity</dt>
              <dd class="wp-num">{{ formatValue(summaryStats.avg) }}</dd>
            </div>
            <div>
              <dt>Highest contribution</dt>
              <dd class="wp-num text-primary">{{ formatValue(summaryStats.peak?.value) }}</dd>
              <dd class="wp-muted">{{ summaryStats.peak?.name }}</dd>
            </div>
          </dl>
        </section>

        <section v-else-if="activeChartType === 'line'" class="wp-card mb-4">
          <div class="chart-header">
            <h2 class="wp-section-title mb-0">Trend & trajectory line graph</h2>
            <span v-if="chartNote" class="wp-muted text-caption">{{ chartNote }}</span>
            <ChartControls
              v-model:measure="measureKey"
              v-model:sort="chartSort"
              v-model:limit="chartLimit"
              :measures="measures"
            />
          </div>

          <div class="chart-container py-2">
            <svg :width="AXIS_W" :height="CHART_HEIGHT" class="chart-axis" aria-hidden="true">
              <text
                v-for="t in axisTicks"
                :key="t.y"
                :x="AXIS_W - 14"
                :y="t.y + 4"
                text-anchor="end"
                font-size="11"
                fill="var(--erp-text-muted)"
                class="wp-num"
              >{{ t.label }}</text>
            </svg>
            <div class="chart-scroll">
            <svg
              :viewBox="`${AXIS_W} 0 ${lineChartData.width - AXIS_W} ${lineChartData.height}`"
              :style="{ minWidth: `${lineChartData.width - AXIS_W}px` }"
              class="chart-svg"
              preserveAspectRatio="none"
            >
              <defs>
                <linearGradient id="lineAreaGrad" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="0%" stop-color="#1664C0" stop-opacity="0.22" />
                  <stop offset="100%" stop-color="#1664C0" stop-opacity="0.02" />
                </linearGradient>
              </defs>

              <line
                :x1="lineChartData.padLeft"
                :y1="lineChartData.padTop"
                :x2="lineChartData.width - lineChartData.padRight"
                :y2="lineChartData.padTop"
                stroke="var(--erp-divider)"
                stroke-dasharray="3"
              />

              <line
                :x1="lineChartData.padLeft"
                :y1="lineChartData.padTop + lineChartData.chartH * 0.25"
                :x2="lineChartData.width - lineChartData.padRight"
                :y2="lineChartData.padTop + lineChartData.chartH * 0.25"
                stroke="var(--erp-divider)"
                stroke-dasharray="3"
              />

              <line
                :x1="lineChartData.padLeft"
                :y1="lineChartData.padTop + lineChartData.chartH * 0.5"
                :x2="lineChartData.width - lineChartData.padRight"
                :y2="lineChartData.padTop + lineChartData.chartH * 0.5"
                stroke="var(--erp-divider)"
                stroke-dasharray="3"
              />

              <line
                :x1="lineChartData.padLeft"
                :y1="lineChartData.padTop + lineChartData.chartH * 0.75"
                :x2="lineChartData.width - lineChartData.padRight"
                :y2="lineChartData.padTop + lineChartData.chartH * 0.75"
                stroke="var(--erp-divider)"
                stroke-dasharray="3"
              />

              <line
                :x1="lineChartData.padLeft"
                :y1="lineChartData.baseline"
                :x2="lineChartData.width - lineChartData.padRight"
                :y2="lineChartData.baseline"
                stroke="var(--erp-border)"
                stroke-width="1.5"
              />

              <path :d="lineChartData.areaD" fill="url(#lineAreaGrad)" />

              <path
                :d="lineChartData.lineD"
                fill="none"
                stroke="#1664C0"
                stroke-width="4"
                stroke-linecap="round"
                stroke-linejoin="round"
              />

              <g
                v-for="(p, idx) in lineChartData.points"
                :key="idx"
                class="point-group"
                @mouseenter="hoveredIdx = idx"
                @mouseleave="hoveredIdx = null"
              >
                <line
                  v-if="hoveredIdx === idx"
                  :x1="p.x"
                  :y1="lineChartData.padTop"
                  :x2="p.x"
                  :y2="lineChartData.baseline"
                  stroke="#1664C0"
                  stroke-width="1.5"
                  stroke-dasharray="4"
                  opacity="0.6"
                />

                <circle
                  v-if="lineChartData.isSingle"
                  :cx="p.x"
                  :cy="p.y"
                  r="18"
                  fill="rgba(22, 100, 192, 0.15)"
                />
                <circle
                  :cx="p.x"
                  :cy="p.y"
                  :r="hoveredIdx === idx ? 8 : 6"
                  fill="#FFFFFF"
                  stroke="#1664C0"
                  stroke-width="3"
                />
                <rect
                  :x="p.x - 52"
                  :y="p.y - 34"
                  width="104"
                  height="24"
                  rx="5"
                  fill="var(--erp-surface)"
                  stroke="var(--erp-border)"
                  stroke-width="1"
                />
                <text
                  :x="p.x"
                  :y="p.y - 18"
                  text-anchor="middle"
                  font-size="11"
                  font-weight="600"
                  fill="var(--erp-text-primary)"
                  class="wp-num"
                >
                  {{ formatValue(p.val) }}
                </text>
                <text
                  :x="p.x"
                  :y="lineChartData.baseline + 26"
                  text-anchor="middle"
                  font-size="12"
                  font-weight="600"
                  fill="var(--erp-text-secondary)"
                >
                  {{ shortLabel(p.label) }}
                  <title>{{ p.label }}</title>
                </text>
              </g>
            </svg>
            </div>
          </div>

          <dl v-if="summaryStats" class="wp-facts mt-4 pt-3 border-t">
            <div v-if="summaryStats.total !== null">
              <dt>Total</dt>
              <dd class="wp-num wp-strong">{{ formatValue(summaryStats.total) }}</dd>
            </div>
            <div>
              <dt>Average</dt>
              <dd class="wp-num">{{ formatValue(summaryStats.avg) }}</dd>
            </div>
            <div>
              <dt>Peak period</dt>
              <dd class="wp-num text-primary">{{ formatValue(summaryStats.peak?.value) }}</dd>
              <dd class="wp-muted">{{ summaryStats.peak?.name }}</dd>
            </div>
          </dl>
        </section>

        <section v-else-if="activeChartType === 'pie'" class="wp-card mb-4">
          <div class="chart-header mb-3">
            <h2 class="wp-section-title mb-0">Share ratio donut chart</h2>
            <span v-if="chartNote" class="wp-muted text-caption">{{ chartNote }}</span>
            <ChartControls
              v-model:measure="measureKey"
              v-model:sort="chartSort"
              v-model:limit="chartLimit"
              :measures="measures"
            />
          </div>

          <div class="donut-grid">
            <div class="donut-canvas-container">
              <svg viewBox="0 0 500 500" class="donut-svg">
                <circle
                  cx="250"
                  cy="250"
                  r="180"
                  fill="transparent"
                  stroke="var(--erp-primary-soft)"
                  stroke-width="54"
                />
                <circle
                  v-for="(slice, sIdx) in donutSlices"
                  :key="sIdx"
                  cx="250"
                  cy="250"
                  r="180"
                  fill="transparent"
                  :stroke="slice.color"
                  :stroke-width="hoveredIdx === sIdx ? 62 : 54"
                  :stroke-dasharray="`${Math.max(1, slice.dashLength)} ${CIRCUMFERENCE}`"
                  :stroke-dashoffset="`${-slice.dashOffset}`"
                  stroke-linecap="butt"
                  class="donut-segment"
                  @mouseenter="hoveredIdx = sIdx"
                  @mouseleave="hoveredIdx = null"
                >
                  <title>{{ slice.name }}: {{ formatValue(slice.value) }} ({{ slice.percent }}%)</title>
                </circle>
              </svg>
              <div class="donut-center-metric">
                <span class="text-caption text-muted font-weight-medium text-uppercase" style="letter-spacing: 0.5px;">{{ measure.additive ? 'Total' : 'Sum of entries' }}</span>
                <span class="wp-num font-weight-bold my-1" style="font-size: 26px; color: var(--erp-text-primary); line-height: 1.2;">
                  {{ formatValue(donutTotal) }}
                </span>
                <v-chip size="x-small" variant="tonal" color="primary">
                  {{ chartPool.length }} item(s)
                </v-chip>
              </div>
            </div>

            <div class="donut-breakdown-table">
              <v-table class="wp-table">
                <thead>
                  <tr>
                    <th style="width: 36px;"></th>
                    <th>Entity</th>
                    <th style="min-width: 220px;">Share ratio</th>
                    <th style="width: 220px;">Total revenue (IDR)</th>
                  </tr>
                </thead>
                <tbody>
                  <tr
                    v-for="(slice, sIdx) in donutSlices"
                    :key="slice.name"
                    :class="{ 'row-hovered': hoveredIdx === sIdx }"
                    @mouseenter="hoveredIdx = sIdx"
                    @mouseleave="hoveredIdx = null"
                  >
                    <td>
                      <span class="color-badge" :style="{ backgroundColor: slice.color }" />
                    </td>
                    <td>
                      <span class="wp-strong">{{ slice.name }}</span>
                    </td>
                    <td>
                      <div class="d-flex align-center gap-3">
                        <div class="mini-progress-track flex-grow-1">
                          <div class="mini-progress-fill" :style="{ width: `${slice.percent}%`, backgroundColor: slice.color }" />
                        </div>
                        <span class="wp-num text-caption font-weight-medium" style="min-width: 44px;">{{ slice.percent }}%</span>
                      </div>
                    </td>
                    <td>
                      <span class="wp-num wp-strong">{{ formatValue(slice.value) }}</span>
                    </td>
                  </tr>
                </tbody>
              </v-table>
            </div>
          </div>

          <dl v-if="summaryStats" class="wp-facts mt-4 pt-3 border-t">
            <div v-if="summaryStats.total !== null">
              <dt>Total</dt>
              <dd class="wp-num wp-strong">{{ formatValue(summaryStats.total) }}</dd>
            </div>
            <div>
              <dt>Average</dt>
              <dd class="wp-num">{{ formatValue(summaryStats.avg) }}</dd>
            </div>
            <div>
              <dt>Top contributor</dt>
              <dd class="wp-num text-primary">{{ formatValue(summaryStats.peak?.value) }}</dd>
              <dd class="wp-muted">{{ summaryStats.peak?.name }}</dd>
            </div>
          </dl>
        </section>
      </div>

      <section v-if="activeChartType === 'table'" class="wp-card">
        <div class="d-flex align-center justify-space-between mb-3">
          <h2 class="wp-section-title mb-0">Detailed data breakdown</h2>
          <span class="wp-muted text-caption">{{ filteredReportData.length }} records</span>
        </div>

        <DataTable
          v-if="activeTab === 'sales'"
          v-model:page="tablePage"
          v-model:limit="tableLimit"
          :columns="periodColumns"
          :rows="tableRows"
          :total="filteredReportData.length"
          @row-click="drillDown"
        >
          <template #cell:month="{ value }"><span class="wp-strong">{{ formatPeriod(value) }}</span></template>
          <template #cell:quotationCount="{ value }"><span class="wp-num">{{ value }}</span></template>
          <template #cell:orderCount="{ value }"><span class="wp-num">{{ value }}</span></template>
          <template #cell:revenue="{ value }"><span class="wp-num wp-strong">{{ formatIdr(value) }}</span></template>
        </DataTable>

        <DataTable
          v-else-if="activeTab === 'salespersons'"
          v-model:page="tablePage"
          v-model:limit="tableLimit"
          :columns="salespersonColumns"
          :rows="tableRows"
          :total="filteredReportData.length"
          empty-icon="mdi-account-tie-outline"
          empty-title="No salesperson data"
          empty-description="Confirmed sales orders with assigned salespersons will appear here."
          @row-click="drillDown"
        >
          <template #cell:name="{ item }">
            <span class="wp-strong">{{ item.name }}</span>
          </template>
          <template #cell:email="{ item }">
            <span>{{ known(item.email) || '—' }}</span>
          </template>
          <template #cell:orderCount="{ item }">
            <span class="wp-num">{{ item.orderCount }}</span>
          </template>
          <template #cell:totalRevenue="{ item }">
            <span class="wp-num wp-strong">{{ formatIdr(item.totalRevenue) }}</span>
          </template>
          <template #cell:avgDealSize="{ item }">
            <span class="wp-num">{{ formatIdr(item.avgDealSize) }}</span>
          </template>
        </DataTable>

        <DataTable
          v-else-if="activeTab === 'products'"
          v-model:page="tablePage"
          v-model:limit="tableLimit"
          :columns="productColumns"
          :rows="tableRows"
          :total="filteredReportData.length"
          :clickable-rows="false"
          empty-icon="mdi-package-variant-closed"
          empty-title="No product sales data"
          empty-description="Products from confirmed sales orders will appear here."
        >
          <template #cell:name="{ item }">
            <span class="wp-strong">{{ item.name }}</span>
          </template>
          <template #cell:sku="{ item }">
            <span class="wp-code">{{ known(item.sku) || '—' }}</span>
          </template>
          <template #cell:unitsSold="{ item }">
            <span class="wp-num">{{ item.unitsSold }} {{ item.uom }}</span>
          </template>
          <template #cell:ordersCount="{ item }">
            <span class="wp-num">{{ item.ordersCount }}</span>
          </template>
          <template #cell:totalRevenue="{ item }">
            <span class="wp-num wp-strong">{{ formatIdr(item.totalRevenue) }}</span>
          </template>
        </DataTable>

        <DataTable
          v-else-if="activeTab === 'customers'"
          v-model:page="tablePage"
          v-model:limit="tableLimit"
          :columns="customerColumns"
          :rows="tableRows"
          :total="filteredReportData.length"
          empty-icon="mdi-account-group-outline"
          empty-title="No customer sales data"
          empty-description="Customers with quotation and sales order activity will appear here."
          @row-click="drillDown"
        >
          <template #cell:name="{ item }">
            <span class="wp-strong">{{ item.name }}</span>
          </template>
          <template #cell:contact="{ item }">
            <span class="text-caption">
              <span v-if="known(item.email)">{{ item.email }}</span>
              <span v-if="known(item.phone)" class="wp-muted ml-1">({{ item.phone }})</span>
              <span v-if="!known(item.email) && !known(item.phone)" class="wp-muted">—</span>
            </span>
          </template>
          <template #cell:quotationCount="{ item }">
            <span class="wp-num">{{ item.quotationCount }}</span>
          </template>
          <template #cell:orderCount="{ item }">
            <span class="wp-num">{{ item.orderCount }}</span>
          </template>
          <template #cell:totalRevenue="{ item }">
            <span class="wp-num wp-strong">{{ formatIdr(item.totalRevenue) }}</span>
          </template>
          <template #cell:lastOrderDate="{ item }">
            <span>{{ formatDate(item.lastOrderDate) }}</span>
          </template>
        </DataTable>

        <DataTable
          v-else-if="activeTab === 'commissions'"
          v-model:page="tablePage"
          v-model:limit="tableLimit"
          :columns="commissionColumns"
          :rows="tableRows"
          :total="filteredReportData.length"
          :clickable-rows="false"
          empty-icon="mdi-cash-check"
          empty-title="No commission data"
          empty-description="Approved commission plans and salesperson achievements will appear here."
        >
          <template #cell:name="{ item }"><span class="wp-strong">{{ item.name }}</span></template>
          <template #cell:planCount="{ item }"><span class="wp-num">{{ item.planCount }}</span></template>
          <template #cell:targetAmount="{ item }"><span class="wp-num">{{ formatIdr(item.targetAmount) }}</span></template>
          <template #cell:achieved="{ item }"><span class="wp-num">{{ formatIdr(item.achieved) }}</span></template>
          <template #cell:achievedRate="{ item }"><span class="wp-num">{{ item.achievedRate }}%</span></template>
          <template #cell:commission="{ item }"><span class="wp-num wp-strong">{{ formatIdr(item.commission) }}</span></template>
        </DataTable>
      </section>
    </div>

    <div v-else class="wp-card text-center py-12">
      <v-icon icon="mdi-chart-line-variant" size="48" color="grey" class="mb-2" />
      <div class="text-subtitle-1 font-weight-bold">No report data available</div>
      <div class="text-caption wp-muted">No sales records match the selected comparison criteria.</div>
    </div>
  </div>
</template>

<style scoped>
.wp-page {
  padding: 16px var(--erp-page-pad, 20px);
  width: 100%;
}
.gap-1 {
  gap: 4px;
}
.gap-2 {
  gap: 8px;
}
.gap-3 {
  gap: 12px;
}
.report-toolbar {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 12px 24px;
  padding: 10px 14px;
  background-color: var(--erp-surface);
  border: 1px solid var(--erp-border);
  border-radius: var(--erp-radius-md, 8px);
}
.report-filter {
  display: flex;
  align-items: center;
  gap: 8px;
}
.report-compare {
  flex: 0 1 560px;
  min-width: 280px;
}
.report-compare-field {
  flex: 1;
  min-width: 0;
}
.report-compare-field :deep(.v-autocomplete__selection) {
  min-width: 0;
}
.report-compare-field :deep(.v-field__input) {
  flex-wrap: nowrap;
  overflow: hidden;
}
.compare-chip {
  max-width: 170px;
  margin-inline-end: 4px;
}
.compare-chip-text {
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.compare-more {
  flex: none;
  font-size: 12px;
  font-weight: 600;
  color: var(--erp-text-secondary);
}
.report-count {
  margin-left: auto;
}
.report-toolbar-label {
  font-size: 14px;
  font-weight: 600;
  color: var(--erp-text-secondary);
  display: inline-flex;
  align-items: center;
  gap: 6px;
}
.wp-btn-text {
  background: transparent;
  border: none;
  font-size: 12px;
  font-weight: 500;
  color: var(--erp-link, #1664C0);
  cursor: pointer;
  padding: 4px 8px;
}
.wp-btn-text:hover {
  text-decoration: underline;
}
.wp-btn-text:focus-visible {
  outline: 2px solid var(--erp-focus-ring, #3D8BE0);
  outline-offset: 2px;
}
.bar-group.is-clickable {
  cursor: pointer;
}
.report-period :deep(.v-input) {
  width: 170px;
}
.chart-header {
  display: flex;
  align-items: baseline;
  flex-wrap: wrap;
  gap: 4px 16px;
  margin-bottom: 16px;
}
.chart-header > :last-child {
  margin-left: auto;
}
.chart-header :deep(.chart-controls) {
  margin-left: auto;
}
.chart-wrapper {
  width: 100%;
}
.chart-container {
  display: flex;
  width: 100%;
  position: relative;
}
.chart-axis {
  flex: none;
  display: block;
}
.chart-scroll {
  flex: 1;
  min-width: 0;
  overflow-x: auto;
}
.chart-svg {
  display: block;
  width: 100%;
  height: 580px;
}
.bar-rect {
  transition: opacity 0.2s ease, filter 0.2s ease;
  cursor: pointer;
}
.bar-rect:hover,
.bar-rect-hovered {
  filter: brightness(1.08);
}
.donut-grid {
  display: grid;
  grid-template-columns: minmax(480px, 540px) 1fr;
  align-items: center;
  gap: 40px;
  min-height: 580px;
  padding: 24px 16px;
}
@media (max-width: 1100px) {
  .donut-grid {
    grid-template-columns: 1fr;
    justify-items: center;
    gap: 32px;
  }
}
.donut-canvas-container {
  position: relative;
  display: flex;
  align-items: center;
  justify-content: center;
  width: 500px;
  height: 500px;
  flex-shrink: 0;
  margin: 0 auto;
}
.donut-svg {
  width: 500px;
  height: 500px;
  transform: rotate(-90deg);
}
.donut-segment {
  transition: stroke-dasharray 0.3s ease, stroke-dashoffset 0.3s ease, stroke-width 0.2s ease, filter 0.2s ease;
  cursor: pointer;
}
.donut-segment:hover {
  filter: brightness(1.1);
}
.donut-center-metric {
  position: absolute;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  pointer-events: none;
  text-align: center;
  max-width: 280px;
}
.donut-breakdown-table {
  width: 100%;
  min-width: 0;
}
.donut-breakdown-table .row-hovered {
  background-color: var(--erp-primary-soft, #E4EEFA);
}
.color-badge {
  display: inline-block;
  width: 12px;
  height: 12px;
  border-radius: 3px;
}
.mini-progress-track {
  height: 8px;
  background-color: var(--erp-primary-soft, #E4EEFA);
  border-radius: 4px;
  overflow: hidden;
}
.mini-progress-fill {
  height: 100%;
  border-radius: 4px;
  transition: width 0.3s ease;
}
</style>
