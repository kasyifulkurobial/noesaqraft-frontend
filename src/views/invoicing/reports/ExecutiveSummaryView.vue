<script setup lang="ts">
import { computed, ref, watch } from 'vue';
import { useRoute } from 'vue-router';
import {
  formatBalanceSheetAmount,
  roundingUnitLabel,
  type BalanceSheetPeriodOrder,
  type BalanceSheetRounding,
  type ExecutiveSummaryDto,
  type ExecutiveSummaryRowDto,
} from '@nusa-erp/core-manifest';
import LoadingState from '@/components/common/LoadingState.vue';
import EmptyState from '@/components/common/EmptyState.vue';
import PageHeader from '@/components/common/PageHeader.vue';
import { useRequest } from '@/composables/useRequest';
import { useRouteTab } from '@/composables/useRouteTab';
import { downloadCsv, type CsvCell } from '@/lib/csv';
import { accountingApi } from '@/features/accounting/api/accounting.service';
import { useAccountingNavigation } from '@/features/accounting/composables/useAccountingNavigation';
import { todayIso, yearStartIso } from '@/features/accounting/accounting.meta';
import ReportRangeToolbar, { type ReportOptionToggle } from '@/views/accounting/ReportRangeToolbar.vue';

const route = useRoute();
const nav = useAccountingNavigation();
const openRoute = useRouteTab();
const inInvoicing = computed(() => route.path.startsWith('/invoicing'));

const dateFrom = ref(yearStartIso());
const dateTo = ref(`${todayIso().slice(0, 4)}-12-31`);
const compareFrom = ref<string | undefined>(undefined);
const compareTo = ref<string | undefined>(undefined);
const periodOrder = ref<BalanceSheetPeriodOrder>('descending');
const rounding = ref<BalanceSheetRounding>('decimals');
const hideZero = ref(false);
const showFormulas = ref(true);
const search = ref('');

const options = computed<ReportOptionToggle[]>(() => [
  { key: 'showFormulas', label: 'Show Formula Hints', active: showFormulas.value },
  { key: 'hideZero', label: 'Hide lines at 0', active: hideZero.value },
]);

function onToggleOption(key: string) {
  if (key === 'showFormulas') showFormulas.value = !showFormulas.value;
  else if (key === 'hideZero') hideZero.value = !hideZero.value;
}

const report = useRequest(() =>
  accountingApi.getExecutiveSummary(dateFrom.value || undefined, dateTo.value || undefined, {
    compareFrom: compareFrom.value,
    compareTo: compareTo.value,
  }),
);
watch([dateFrom, dateTo, compareFrom, compareTo], () => void report.run(), { immediate: true });

const data = computed(() => report.data.value as ExecutiveSummaryDto | null);
const currencySymbol = computed(() => data.value?.currencySymbol || 'Rp');
const activeRounding = computed(() => roundingUnitLabel(currencySymbol.value, rounding.value));
const hasComparison = computed(() => Boolean(compareFrom.value && compareTo.value));

const fmtShortDate = (iso: string) => {
  const [y, m, d] = iso.slice(0, 10).split('-');
  return `${m}/${d}/${y}`;
};
const formatRangeHeader = (from: string, to: string) => {
  const [fy, fm, fd] = from.split('-').map(Number);
  const [ty, tm, td] = to.split('-').map(Number);
  const SHORT = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  if (fy === ty && fm === 1 && fd === 1 && tm === 12 && td === 31) return `${fy}`;
  const lastDay = new Date(Date.UTC(ty!, tm!, 0)).getUTCDate();
  if (fy === ty && fm === tm && fd === 1 && td === lastDay) return `${SHORT[(fm ?? 1) - 1]} ${fy}`;
  return `${fmtShortDate(from)} – ${fmtShortDate(to)}`;
};

const periodColumns = computed(() => {
  if (!data.value) return [];
  const main = {
    key: 'main' as const,
    from: data.value.dateFrom,
    header: formatRangeHeader(data.value.dateFrom, data.value.dateTo),
  };
  if (!hasComparison.value) return [main];
  const cmp = {
    key: 'cmp' as const,
    from: data.value.compareFrom,
    header: formatRangeHeader(data.value.compareFrom, data.value.compareTo),
  };
  return [main, cmp].sort((a, b) =>
    periodOrder.value === 'ascending' ? a.from.localeCompare(b.from) : b.from.localeCompare(a.from),
  );
});

function formatFigure(value: string | null, unit: ExecutiveSummaryRowDto['unit']): string {
  if (value === null || value === undefined) return 'N/A';
  const n = Number(value);
  if (unit === 'money') return `${currencySymbol.value} ${formatBalanceSheetAmount(n, rounding.value)}`;
  if (unit === 'percent') return `${n.toFixed(1)}%`;
  if (unit === 'days') return new Intl.NumberFormat('en-US', { minimumFractionDigits: 1, maximumFractionDigits: 1 }).format(n);
  return new Intl.NumberFormat('en-US', { minimumFractionDigits: 1, maximumFractionDigits: 2 }).format(n);
}

function isRowAdverse(value: string | null, row: ExecutiveSummaryRowDto): boolean {
  if (value === null || value === undefined) return false;
  const n = Number(value);
  if (Math.abs(n) < 0.005) return false;
  if (row.greenOnPositive === false) return false;
  return n < -0.004;
}

function isZeroFigure(value: string | null): boolean {
  return value !== null && value !== undefined && Math.abs(Number(value)) < 0.005;
}

function varianceBadge(row: ExecutiveSummaryRowDto): { text: string; cls: string } {
  if (row.value === null || row.previous === null) return { text: '—', cls: 'wp-muted' };
  const curr = Number(row.value);
  const prev = Number(row.previous);
  if (row.unit === 'percent' || row.unit === 'ratio') {
    const diff = curr - prev;
    if (Math.abs(diff) < 0.05) return { text: '0.0', cls: 'is-zero' };
    const sign = diff > 0 ? '+' : '';
    const suffix = row.unit === 'percent' ? ' pts' : '';
    const good = row.greenOnPositive === false ? diff < 0 : diff > 0;
    return { text: `${sign}${diff.toFixed(1)}${suffix}`, cls: good ? 'exs-pos' : 'wp-negative' };
  }
  if (row.unit === 'days') {
    const diff = curr - prev;
    if (Math.abs(diff) < 0.05) return { text: '0.0 d', cls: 'is-zero' };
    const sign = diff > 0 ? '+' : '';
    const good = row.greenOnPositive === false ? diff < 0 : diff > 0;
    return { text: `${sign}${diff.toFixed(1)} d`, cls: good ? 'exs-pos' : 'wp-negative' };
  }
  if (Math.abs(prev) < 0.005) {
    return Math.abs(curr) < 0.005 ? { text: '0.0%', cls: 'is-zero' } : { text: 'n/a', cls: 'wp-muted' };
  }
  const pct = ((curr - prev) / Math.abs(prev)) * 100;
  if (Math.abs(pct) < 0.05) return { text: '0.0%', cls: 'is-zero' };
  const sign = pct > 0 ? '+' : '';
  const good = row.greenOnPositive === false ? pct < 0 : pct > 0;
  return { text: `${sign}${pct.toFixed(1)}%`, cls: good ? 'exs-pos' : 'wp-negative' };
}

const searchTerm = computed(() => search.value.trim().toLowerCase());
const visibleSections = computed(() => {
  if (!data.value) return [];
  const term = searchTerm.value;
  return data.value.sections
    .map((sec) => ({
      label: sec.label,
      rows: sec.rows.filter((r) => {
        const bothZero =
          r.value !== null &&
          Math.abs(Number(r.value)) < 0.005 &&
          (!hasComparison.value || (r.previous !== null && Math.abs(Number(r.previous)) < 0.005));
        if (hideZero.value && bothZero) return false;
        if (!term) return true;
        return `${sec.label} ${r.label} ${r.formulaHint ?? ''}`.toLowerCase().includes(term);
      }),
    }))
    .filter((sec) => sec.rows.length > 0);
});

const findRow = (key: string): ExecutiveSummaryRowDto | undefined => {
  for (const s of data.value?.sections ?? []) {
    const found = s.rows.find((r) => r.key === key);
    if (found) return found;
  }
  return undefined;
};

const scorecard = computed(() => {
  const surplus = findRow('cashSurplus');
  const netProfit = findRow('netProfit');
  const netMargin = findRow('netMargin');
  const forecast = findRow('cashForecast');
  const currentRatio = findRow('currentRatio');
  const crVal = currentRatio?.value !== null && currentRatio?.value !== undefined ? Number(currentRatio.value) : null;
  const crStatus =
    crVal === null
      ? { label: 'No liabilities', cls: '' }
      : crVal >= 1.5
        ? { label: 'Healthy', cls: 'is-ok' }
        : crVal >= 1.0
          ? { label: 'Adequate', cls: '' }
          : { label: 'Tight', cls: 'is-err' };
  return { surplus, netProfit, netMargin, forecast, currentRatio, crStatus };
});

const DRILL_LABELS: Record<NonNullable<ExecutiveSummaryRowDto['drillTarget']>, { label: string; invPath: string; accPath: string; icon: string }> = {
  'cash-flow': { label: 'Cash Flow', invPath: '/invoicing/reports/cash-flow', accPath: '/accounting/reports/cash-flow', icon: 'mdi-cash-multiple' },
  'profit-loss': { label: 'Profit & Loss', invPath: '/invoicing/reports/profit-loss', accPath: '/accounting/reports/profit-loss', icon: 'mdi-chart-line' },
  'balance-sheet': { label: 'Balance Sheet', invPath: '/invoicing/reports/balance-sheet', accPath: '/accounting/reports/balance-sheet', icon: 'mdi-bank-outline' },
  'aged-receivable': { label: 'Aged Receivable', invPath: '/invoicing/reports/aged-receivable', accPath: '/accounting/reports/aged-balances', icon: 'mdi-clock-alert-outline' },
  'aged-payable': { label: 'Aged Payable', invPath: '/invoicing/reports/aged-payable', accPath: '/accounting/reports/aged-balances', icon: 'mdi-clock-alert-outline' },
};

function drillToReport(row: ExecutiveSummaryRowDto) {
  if (!row.drillTarget || !data.value) return;
  const meta = DRILL_LABELS[row.drillTarget];
  const qs =
    row.drillTarget === 'balance-sheet' || row.drillTarget === 'aged-receivable' || row.drillTarget === 'aged-payable'
      ? `asOf=${data.value.dateTo}&dateTo=${data.value.dateTo}`
      : `dateFrom=${data.value.dateFrom}&dateTo=${data.value.dateTo}`;
  if (inInvoicing.value) {
    void openRoute(`${meta.invPath}?${qs}`, meta.label);
  } else {
    nav.open(`${meta.accPath}?${qs}`, meta.label, meta.icon, `report-${row.drillTarget}`);
  }
}

const MAJOR_ROW_KEYS = new Set(['cashSurplus', 'closingCash', 'grossProfit', 'netProfit', 'netAssets', 'cashForecast']);

function onExport(format: 'pdf' | 'xlsx' | 'csv') {
  if (!data.value) return;
  if (format === 'csv') {
    const mainHdr = formatRangeHeader(data.value.dateFrom, data.value.dateTo);
    const cmpHdr = formatRangeHeader(data.value.compareFrom, data.value.compareTo);
    const rows: CsvCell[][] = [
      hasComparison.value ? ['Section', 'Figure', mainHdr, cmpHdr, 'Variance'] : ['Section', 'Figure', mainHdr],
    ];
    for (const s of visibleSections.value) {
      for (const r of s.rows) {
        rows.push(
          hasComparison.value
            ? [s.label, r.label, formatFigure(r.value, r.unit), formatFigure(r.previous, r.unit), varianceBadge(r).text]
            : [s.label, r.label, formatFigure(r.value, r.unit)],
        );
      }
    }
    downloadCsv(`executive-summary-${data.value.dateFrom}_${data.value.dateTo}`, rows);
    return;
  }

  const url = accountingApi.executiveSummaryExportUrl({
    format,
    dateFrom: dateFrom.value || undefined,
    dateTo: dateTo.value || undefined,
    compareFrom: compareFrom.value,
    compareTo: compareTo.value,
    compare: hasComparison.value,
    periodOrder: periodOrder.value,
    rounding: rounding.value,
    hideZero: hideZero.value,
  });
  window.open(url, '_blank', 'noopener');
}

const totalColumns = computed(() => 1 + periodColumns.value.length + (hasComparison.value ? 1 : 0));
</script>

<template>
  <div class="wp-page pa-4 pa-md-6 exs-root">
    <PageHeader
      title="Executive Summary"
      subtitle="Consolidated boardroom view of cash generation, profitability, balance sheet position, operational efficiency and liquidity ratios."
    />

    <ReportRangeToolbar
      v-model:date-from="dateFrom"
      v-model:date-to="dateTo"
      v-model:compare-from="compareFrom"
      v-model:compare-to="compareTo"
      v-model:period-order="periodOrder"
      v-model:search="search"
      v-model:rounding="rounding"
      default-preset="year"
      show-comparison
      show-csv-export
      search-placeholder="Search executive KPI, ratio or formula…"
      :options="options"
      :currency-symbol="currencySymbol"
      :unposted-entries-count="data?.unpostedEntriesCount ?? 0"
      :export-disabled="!data"
      @toggle-option="onToggleOption"
      @export="onExport"
    />

    <v-alert v-if="report.error.value" type="error" variant="tonal" density="compact" class="mb-4">
      {{ report.error.value }}
    </v-alert>
    <LoadingState v-if="report.loading.value && !data" :rows="8" :columns="3" />

    <template v-else-if="data">
      <!-- Executive Health Scorecard Strip -->
      <section class="wp-stat-strip exs-kpis mb-4" aria-label="Executive health scorecard">
        <div class="wp-stat">
          <span class="wp-stat-label">Cash surplus</span>
          <span
            class="wp-stat-value"
            :class="{ alert: scorecard.surplus && isRowAdverse(scorecard.surplus.value, scorecard.surplus) }"
          >
            {{ scorecard.surplus ? formatFigure(scorecard.surplus.value, 'money') : '—' }}
          </span>
          <span class="wp-stat-hint">Operating, investing &amp; financing net cash</span>
        </div>

        <div class="wp-stat">
          <div class="exs-stat-top">
            <span class="wp-stat-label">Net profit</span>
            <span v-if="scorecard.netMargin?.value !== null && scorecard.netMargin?.value !== undefined" class="exs-pill">
              {{ Number(scorecard.netMargin.value).toFixed(1) }}% margin
            </span>
          </div>
          <span
            class="wp-stat-value"
            :class="{ alert: scorecard.netProfit && isRowAdverse(scorecard.netProfit.value, scorecard.netProfit) }"
          >
            {{ scorecard.netProfit ? formatFigure(scorecard.netProfit.value, 'money') : '—' }}
          </span>
          <span class="wp-stat-hint">Total income minus cost of revenue &amp; expenses</span>
        </div>

        <div class="wp-stat">
          <span class="wp-stat-label">Short-term cash forecast</span>
          <span
            class="wp-stat-value"
            :class="{ alert: scorecard.forecast && isRowAdverse(scorecard.forecast.value, scorecard.forecast) }"
          >
            {{ scorecard.forecast ? formatFigure(scorecard.forecast.value, 'money') : '—' }}
          </span>
          <span class="wp-stat-hint">Closing bank + open receivables − payables</span>
        </div>

        <div class="wp-stat">
          <div class="exs-stat-top">
            <span class="wp-stat-label">Current ratio</span>
            <span v-if="scorecard.crStatus.label" class="exs-pill" :class="scorecard.crStatus.cls">
              {{ scorecard.crStatus.label }}
            </span>
          </div>
          <span class="wp-stat-value">
            {{ scorecard.currentRatio ? formatFigure(scorecard.currentRatio.value, 'ratio') : 'N/A' }}
          </span>
          <span class="wp-stat-hint">Current assets divided by current liabilities</span>
        </div>
      </section>

      <EmptyState
        v-if="!visibleSections.length"
        icon="mdi-chart-timeline-variant-shimmer"
        title="No matching figures"
        description="Clear your search or disable 'Hide lines at 0' to inspect all executive summary figures."
      />

      <!-- Full-Width Odoo 19 Executive Summary Sheet with Cross-Report Drilldown -->
      <div v-else class="wp-table-scroll exs-sheet">
        <v-table class="wp-table exs-table">
          <thead>
            <tr class="exs-super-head">
              <th class="exs-super-blank">
                <span v-if="activeRounding.note" class="wp-muted">{{ activeRounding.note }}</span>
              </th>
              <th v-for="col in periodColumns" :key="col.key" class="exs-super-period">
                {{ col.header }}
              </th>
              <th v-if="hasComparison" class="exs-super-period">Variance</th>
            </tr>
            <tr>
              <th scope="col" class="exs-col-label">Figure</th>
              <th v-for="col in periodColumns" :key="`${col.key}-bal`" scope="col" class="exs-col-num">
                Balance
              </th>
              <th v-if="hasComparison" scope="col" class="exs-col-var">Change</th>
            </tr>
          </thead>

          <tbody v-for="sec in visibleSections" :key="sec.label">
            <tr class="exs-section-row">
              <th scope="rowgroup" :colspan="totalColumns" class="wp-strong">{{ sec.label }}</th>
            </tr>

            <tr
              v-for="r in sec.rows"
              :key="r.key"
              class="exs-row"
              :class="{
                'is-major': MAJOR_ROW_KEYS.has(r.key),
                'wp-clickable': Boolean(r.drillTarget),
              }"
              :tabindex="r.drillTarget ? 0 : undefined"
              @click="drillToReport(r)"
              @keydown.enter.prevent="drillToReport(r)"
            >
              <td class="exs-indent">
                <div class="exs-label-cell">
                  <div class="exs-label-main">
                    <span :class="{ 'wp-strong': MAJOR_ROW_KEYS.has(r.key) }">{{ r.label }}</span>
                    <span v-if="r.unit === 'days'" class="exs-unit-tag">days</span>
                    <span v-else-if="r.unit === 'ratio'" class="exs-unit-tag">ratio</span>
                    <button
                      v-if="r.drillTarget"
                      type="button"
                      class="exs-drill-pill"
                      @click.stop="drillToReport(r)"
                    >
                      {{ DRILL_LABELS[r.drillTarget].label }} →
                    </button>
                  </div>

                  <span v-if="showFormulas && r.formulaHint" class="exs-formula-hint">{{ r.formulaHint }}</span>

                  <span
                    v-if="r.unit === 'percent' && r.value !== null"
                    class="exs-gauge-track"
                    aria-hidden="true"
                  >
                    <span
                      class="exs-gauge-fill"
                      :class="{ 'is-neg': Number(r.value) < 0 }"
                      :style="{ width: `${Math.min(100, Math.max(0, Math.abs(Number(r.value))))}%` }"
                    />
                  </span>
                </div>
              </td>

              <td
                v-for="col in periodColumns"
                :key="`${r.key}-${col.key}`"
                class="wp-num"
                :class="{
                  'wp-strong': MAJOR_ROW_KEYS.has(r.key) || col.key === 'main',
                  'wp-negative': isRowAdverse(col.key === 'main' ? r.value : r.previous, r),
                  'is-zero': isZeroFigure(col.key === 'main' ? r.value : r.previous),
                }"
              >
                {{ formatFigure(col.key === 'main' ? r.value : r.previous, r.unit) }}
              </td>

              <td v-if="hasComparison" class="wp-num wp-strong" :class="varianceBadge(r).cls">
                {{ varianceBadge(r).text }}
              </td>
            </tr>
          </tbody>
        </v-table>
      </div>
    </template>
  </div>
</template>

<style scoped>
.exs-root,
.exs-sheet {
  width: 100%;
}

.exs-kpis .wp-stat {
  cursor: default;
}

.exs-kpis .wp-stat:hover {
  background: none;
}

.exs-stat-top {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
}

.exs-pill {
  display: inline-flex;
  align-items: center;
  padding: 1px 7px;
  border-radius: var(--erp-radius-sm);
  background: var(--erp-surface-raised);
  color: var(--erp-text-secondary);
  font-size: 11px;
  font-weight: 600;
}

.exs-pill.is-ok {
  background: var(--erp-status-success-bg);
  color: var(--erp-status-success);
}

.exs-pill.is-err {
  background: var(--erp-status-error-bg);
  color: var(--erp-status-error);
}

.exs-table {
  --wp-min-width: 680px;
  --wp-th-bg: var(--erp-surface-raised);
}

.exs-table th {
  text-align: left;
}

.exs-super-head th {
  border-bottom: 1px solid var(--erp-border);
  font-size: 12px;
}

.exs-super-blank {
  background: var(--erp-surface) !important;
}

.exs-super-period {
  font-weight: 700 !important;
  color: var(--erp-text-primary) !important;
}

.exs-col-label {
  min-width: 320px;
}

.exs-col-num {
  width: 210px;
}

.exs-col-var {
  width: 120px;
}

.exs-section-row th {
  background: var(--erp-surface-raised);
  font-size: 13px;
}

.exs-indent {
  padding-left: 24px !important;
}

.exs-row.is-major td {
  border-top: 1px solid var(--erp-border-strong);
  background: var(--erp-background);
}

.exs-label-cell {
  display: flex;
  flex-direction: column;
  gap: 3px;
}

.exs-label-main {
  display: inline-flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 6px;
}

.exs-unit-tag {
  padding: 0 5px;
  border-radius: var(--erp-radius-sm);
  background: var(--erp-surface-raised);
  color: var(--erp-text-muted);
  font-size: 10.5px;
  font-weight: 600;
}

.exs-drill-pill {
  padding: 1px 7px;
  border: 1px solid var(--erp-border);
  border-radius: var(--erp-radius-sm);
  background: var(--erp-surface);
  color: var(--erp-link);
  font: inherit;
  font-size: 11px;
  font-weight: 600;
  cursor: pointer;
  opacity: 0;
  transition: opacity 0.12s ease;
}

.exs-drill-pill:hover {
  background: var(--erp-primary-soft);
}

tr:hover .exs-drill-pill,
tr:focus-within .exs-drill-pill {
  opacity: 1;
}

.exs-formula-hint {
  color: var(--erp-text-muted);
  font-size: 11.5px;
}

.exs-gauge-track {
  display: block;
  max-width: 150px;
  height: 3px;
  border-radius: 2px;
  background: var(--erp-divider);
  overflow: hidden;
}

.exs-gauge-fill {
  display: block;
  height: 100%;
  border-radius: 2px;
  background: var(--erp-action);
  opacity: 0.72;
}

.exs-gauge-fill.is-neg {
  background: var(--erp-status-error);
}

.exs-pos {
  color: var(--erp-status-success);
}

.is-zero {
  color: var(--erp-text-muted);
}
</style>
