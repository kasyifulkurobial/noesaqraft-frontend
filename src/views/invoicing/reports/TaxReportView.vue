<script setup lang="ts">
import { computed, ref, watch } from 'vue';
import {
  formatBalanceSheetAmount,
  roundingUnitLabel,
  type BalanceSheetPeriodOrder,
  type BalanceSheetRounding,
  type TaxReportDto,
  type TaxReportGrouping,
  type TaxReportSectionDto,
} from '@nusa-erp/core-manifest';
import LoadingState from '@/components/common/LoadingState.vue';
import EmptyState from '@/components/common/EmptyState.vue';
import PageHeader from '@/components/common/PageHeader.vue';
import { useRequest } from '@/composables/useRequest';
import { useRouteTab } from '@/composables/useRouteTab';
import { downloadCsv, type CsvCell } from '@/lib/csv';
import { accountingApi } from '@/features/accounting/api/accounting.service';
import { useAccountingNavigation } from '@/features/accounting/composables/useAccountingNavigation';
import { monthStartIso, todayIso } from '@/features/accounting/accounting.meta';
import ReportRangeToolbar, { type ReportOptionToggle, type ReportVariantChoice } from '@/views/accounting/ReportRangeToolbar.vue';

interface DisplayChildRow {
  key: string;
  label: string;
  code?: string;
  accountId?: string | null;
  rate?: string | null;
  base: number;
  tax: number;
  compareBase: number | null;
  compareTax: number | null;
}

interface DisplayParentRow {
  key: string;
  label: string;
  code?: string;
  accountId?: string | null;
  rate?: string | null;
  documentCount?: number;
  base: number;
  tax: number;
  compareBase: number | null;
  compareTax: number | null;
  children: DisplayChildRow[];
}

interface DisplaySection {
  key: TaxReportSectionDto['key'];
  label: string;
  totalBase: number;
  totalTax: number;
  compareTotalBase: number | null;
  compareTotalTax: number | null;
  rows: DisplayParentRow[];
}

const nav = useAccountingNavigation();
const openRoute = useRouteTab();

const endOfCurrentMonth = () => {
  const [y, m] = todayIso().split('-').map(Number);
  const d = new Date(Date.UTC(y || 2026, m || 1, 0));
  return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, '0')}-${String(d.getUTCDate()).padStart(2, '0')}`;
};

const dateFrom = ref(monthStartIso());
const dateTo = ref(endOfCurrentMonth());
const compareFrom = ref<string | undefined>(undefined);
const compareTo = ref<string | undefined>(undefined);
const periodOrder = ref<BalanceSheetPeriodOrder>('descending');

const grouping = ref<TaxReportGrouping>('generic');
const rounding = ref<BalanceSheetRounding>('decimals');
const unfoldAll = ref(false);
const hideZero = ref(false);
const search = ref('');
const unfoldedKeys = ref<string[]>([]);

const VARIANTS: ReportVariantChoice[] = [
  { value: 'generic', label: 'Generic Tax Report' },
  { value: 'tax_account', label: 'Tax Report (Tax → Account)' },
  { value: 'account_tax', label: 'Tax Report (Account → Tax)' },
];

const options = computed<ReportOptionToggle[]>(() => [
  ...(grouping.value !== 'generic'
    ? [{ key: 'unfoldAll', label: 'Unfold All', active: unfoldAll.value }]
    : []),
  { key: 'hideZero', label: 'Hide lines at 0', active: hideZero.value },
]);

function onToggleOption(key: string) {
  if (key === 'unfoldAll') {
    unfoldAll.value = !unfoldAll.value;
    if (!unfoldAll.value) unfoldedKeys.value = [];
  } else if (key === 'hideZero') {
    hideZero.value = !hideZero.value;
  }
}

watch(grouping, () => {
  unfoldedKeys.value = [];
});

const report = useRequest(() =>
  accountingApi.getTaxReport(dateFrom.value || undefined, dateTo.value || undefined, {
    compareFrom: compareFrom.value,
    compareTo: compareTo.value,
  }),
);
watch([dateFrom, dateTo, compareFrom, compareTo], () => void report.run(), { immediate: true });
const data = computed(() => report.data.value as TaxReportDto | null);

const currencySymbol = computed(() => data.value?.currencySymbol || 'Rp');
const activeRounding = computed(() => roundingUnitLabel(currencySymbol.value, rounding.value));
const hasComparison = computed(() => Boolean(compareFrom.value && compareTo.value && data.value?.compareFrom));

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
  if (!hasComparison.value || !data.value.compareFrom || !data.value.compareTo) return [main];
  const cmp = {
    key: 'cmp' as const,
    from: data.value.compareFrom,
    header: formatRangeHeader(data.value.compareFrom, data.value.compareTo),
  };
  return [main, cmp].sort((a, b) =>
    periodOrder.value === 'ascending' ? a.from.localeCompare(b.from) : b.from.localeCompare(a.from),
  );
});

const fmtVal = (v: number | string | null | undefined) =>
  v === null || v === undefined ? '' : formatBalanceSheetAmount(Number(v), rounding.value);
const isNegative = (v: number | string | null | undefined) => Number(v ?? 0) < -0.004;
const isZeroVal = (v: number | string | null | undefined) => Math.abs(Number(v ?? 0)) < 0.005;

function pctDelta(curr: number, prev: number | null): { text: string; cls: string } {
  if (prev === null) return { text: '', cls: '' };
  if (Math.abs(prev) < 0.005) {
    if (Math.abs(curr) < 0.005) return { text: '0.0%', cls: 'is-zero' };
    return { text: 'n/a', cls: 'wp-muted' };
  }
  const pct = ((curr - prev) / Math.abs(prev)) * 100;
  const sign = pct > 0.05 ? '+' : '';
  return {
    text: `${sign}${pct.toFixed(1)}%`,
    cls: Math.abs(pct) < 0.05 ? 'is-zero' : pct > 0 ? 'tx-pos' : 'wp-negative',
  };
}

const searchTerm = computed(() => search.value.trim().toLowerCase());

/** Shapes sections for all 3 Odoo 19 tax report variants (Generic, Tax->Account, Account->Tax). */
const displaySections = computed<DisplaySection[]>(() => {
  if (!data.value) return [];
  const term = searchTerm.value;
  const cmp = hasComparison.value;

  return data.value.sections
    .map((sec) => {
      let rows: DisplayParentRow[] = [];

      if (grouping.value === 'account_tax') {
        const byAcc = new Map<string, DisplayParentRow>();
        for (const r of sec.rows) {
          const accs = r.accounts?.length
            ? r.accounts
            : [
                {
                  accountId: null,
                  code: 'UNMAPPED',
                  name: 'Default Tax Base Account',
                  base: r.base,
                  tax: r.tax,
                  compareBase: r.compareBase ?? null,
                  compareTax: r.compareTax ?? null,
                },
              ];
          for (const a of accs) {
            const k = `${sec.key}:acc:${a.accountId || a.code}`;
            let grp = byAcc.get(k);
            if (!grp) {
              grp = {
                key: k,
                code: a.code !== 'UNMAPPED' ? a.code : undefined,
                label: a.name,
                accountId: a.accountId,
                base: 0,
                tax: 0,
                compareBase: cmp ? 0 : null,
                compareTax: cmp ? 0 : null,
                children: [],
              };
              byAcc.set(k, grp);
            }
            const b = Number(a.base);
            const t = Number(a.tax);
            const cb = cmp ? Number(a.compareBase ?? 0) : null;
            const ct = cmp ? Number(a.compareTax ?? 0) : null;
            grp.base += b;
            grp.tax += t;
            if (cmp) {
              grp.compareBase = (grp.compareBase ?? 0) + (cb ?? 0);
              grp.compareTax = (grp.compareTax ?? 0) + (ct ?? 0);
            }
            grp.children.push({
              key: `${k}:tax:${r.key}`,
              label: r.label,
              rate: r.rate,
              base: b,
              tax: t,
              compareBase: cb,
              compareTax: ct,
            });
          }
        }
        rows = [...byAcc.values()].sort((a, b) => (a.code || a.label).localeCompare(b.code || b.label));
      } else {
        rows = sec.rows.map((r) => ({
          key: `${sec.key}:tax:${r.key}`,
          label: r.label,
          rate: r.rate,
          documentCount: r.documentCount,
          base: Number(r.base),
          tax: Number(r.tax),
          compareBase: cmp ? Number(r.compareBase ?? 0) : null,
          compareTax: cmp ? Number(r.compareTax ?? 0) : null,
          children:
            grouping.value === 'tax_account'
              ? (r.accounts ?? []).map((a) => ({
                  key: `${sec.key}:tax:${r.key}:acc:${a.accountId || a.code}`,
                  code: a.code,
                  label: a.name,
                  accountId: a.accountId,
                  base: Number(a.base),
                  tax: Number(a.tax),
                  compareBase: cmp ? Number(a.compareBase ?? 0) : null,
                  compareTax: cmp ? Number(a.compareTax ?? 0) : null,
                }))
              : [],
        }));
      }

      const filteredRows = rows.filter((r) => {
        const allZero =
          isZeroVal(r.base) &&
          isZeroVal(r.tax) &&
          (!cmp || (isZeroVal(r.compareBase) && isZeroVal(r.compareTax)));
        if (hideZero.value && allZero) return false;
        if (!term) return true;
        if (`${r.code ?? ''} ${r.label} ${r.rate ?? ''}`.toLowerCase().includes(term)) return true;
        return r.children.some((c) => `${c.code ?? ''} ${c.label}`.toLowerCase().includes(term));
      });

      return {
        key: sec.key,
        label: sec.label,
        totalBase: Number(sec.totalBase),
        totalTax: Number(sec.totalTax),
        compareTotalBase: cmp ? Number(sec.compareTotalBase ?? 0) : null,
        compareTotalTax: cmp ? Number(sec.compareTotalTax ?? 0) : null,
        rows: filteredRows,
      };
    })
    .filter((sec) => {
      // Always show SALES & PURCHASES unless hideZero hides empty ones; show WITHHOLDING sections when non-empty
      const isWithholding = sec.key === 'WITHHOLDING_SALES' || sec.key === 'WITHHOLDING_PURCHASES';
      if (isWithholding && !sec.rows.length && isZeroVal(sec.totalTax) && isZeroVal(sec.compareTotalTax)) return false;
      if (hideZero.value && !sec.rows.length) return false;
      return true;
    });
});

const hasAnyTaxMovement = computed(() =>
  displaySections.value.some((s) => s.rows.length > 0 || !isZeroVal(s.totalTax) || !isZeroVal(s.compareTotalTax)),
);

const kpis = computed(() => {
  const sales = data.value?.sections.find((s) => s.key === 'SALES');
  const purch = data.value?.sections.find((s) => s.key === 'PURCHASES');
  const outTax = Number(sales?.totalTax ?? 0);
  const outBase = Number(sales?.totalBase ?? 0);
  const inTax = Number(purch?.totalTax ?? 0);
  const inBase = Number(purch?.totalBase ?? 0);
  const netVat = Number(data.value?.netVat ?? 0);
  const cmpNetVat = hasComparison.value ? Number(data.value?.compareNetVat ?? 0) : null;
  const netWht = Number(data.value?.netWithholding ?? 0);
  return { outTax, outBase, inTax, inBase, netVat, cmpNetVat, netWht };
});

function isRowFoldable(r: DisplayParentRow): boolean {
  return grouping.value !== 'generic' && r.children.length > 0;
}

function isRowUnfolded(r: DisplayParentRow): boolean {
  return isRowFoldable(r) && (unfoldAll.value || Boolean(searchTerm.value) || unfoldedKeys.value.includes(r.key));
}

function toggleRow(r: DisplayParentRow) {
  if (!isRowFoldable(r)) {
    if (r.accountId) openAccountLedger(r.accountId, r.code || r.label);
    return;
  }
  if (unfoldAll.value) {
    unfoldAll.value = false;
    unfoldedKeys.value = displaySections.value
      .flatMap((s) => s.rows)
      .filter((x) => isRowFoldable(x) && x.key !== r.key)
      .map((x) => x.key);
    return;
  }
  const idx = unfoldedKeys.value.indexOf(r.key);
  if (idx >= 0) unfoldedKeys.value.splice(idx, 1);
  else unfoldedKeys.value.push(r.key);
}

function openAccountLedger(accountId: string | null | undefined, label: string) {
  if (!accountId) return;
  nav.openLedger(accountId, label, { dateFrom: dateFrom.value, dateTo: dateTo.value });
}

function sharePct(tax: number, sectionTotalTax: number): number {
  const denom = Math.abs(sectionTotalTax);
  if (denom < 0.005) return 0;
  return Math.min(100, Math.round((Math.abs(tax) / denom) * 100));
}

function effectiveRate(base: number, tax: number, nominalRate?: string | null): string {
  if (nominalRate && Number(nominalRate) > 0) return `${Number(nominalRate).toFixed(nominalRate.endsWith('.00') ? 0 : 1)}%`;
  if (Math.abs(base) < 0.005) return '';
  return `${((Math.abs(tax) / Math.abs(base)) * 100).toFixed(1)}%`;
}

function switchToFullYear() {
  const y = (dateTo.value || todayIso()).slice(0, 4);
  dateFrom.value = `${y}-01-01`;
  dateTo.value = `${y}-12-31`;
}

function onExport(format: 'pdf' | 'xlsx' | 'csv') {
  if (!data.value) return;
  if (format === 'csv') {
    const rows: CsvCell[][] = [
      hasComparison.value
        ? ['Section', 'Line', 'Net (DPP)', 'Tax', 'Comparison Net (DPP)', 'Comparison Tax']
        : ['Section', 'Line', 'Net (DPP)', 'Tax'],
    ];
    for (const s of displaySections.value) {
      for (const r of s.rows) {
        const label = r.code ? `${r.code} ${r.label}` : r.label;
        rows.push(
          hasComparison.value
            ? [s.label, label, r.base.toFixed(2), r.tax.toFixed(2), (r.compareBase ?? 0).toFixed(2), (r.compareTax ?? 0).toFixed(2)]
            : [s.label, label, r.base.toFixed(2), r.tax.toFixed(2)],
        );
        if (isRowUnfolded(r)) {
          for (const c of r.children) {
            const cLabel = `  ${c.code ? `${c.code} ${c.label}` : c.label}`;
            rows.push(
              hasComparison.value
                ? [s.label, cLabel, c.base.toFixed(2), c.tax.toFixed(2), (c.compareBase ?? 0).toFixed(2), (c.compareTax ?? 0).toFixed(2)]
                : [s.label, cLabel, c.base.toFixed(2), c.tax.toFixed(2)],
            );
          }
        }
      }
      rows.push(
        hasComparison.value
          ? [s.label, `Total ${s.label}`, s.totalBase.toFixed(2), s.totalTax.toFixed(2), (s.compareTotalBase ?? 0).toFixed(2), (s.compareTotalTax ?? 0).toFixed(2)]
          : [s.label, `Total ${s.label}`, s.totalBase.toFixed(2), s.totalTax.toFixed(2)],
      );
    }
    rows.push(
      hasComparison.value
        ? ['', 'Net VAT Payable (Output - Input)', '', kpis.value.netVat.toFixed(2), '', (kpis.value.cmpNetVat ?? 0).toFixed(2)]
        : ['', 'Net VAT Payable (Output - Input)', '', kpis.value.netVat.toFixed(2)],
    );
    downloadCsv(`tax-report-${dateFrom.value}_${dateTo.value}`, rows);
    return;
  }

  const url = accountingApi.taxReportExportUrl({
    format,
    dateFrom: dateFrom.value || undefined,
    dateTo: dateTo.value || undefined,
    compareFrom: compareFrom.value,
    compareTo: compareTo.value,
    grouping: grouping.value,
    periodOrder: periodOrder.value,
    rounding: rounding.value,
    unfoldAll: unfoldAll.value,
    hideZero: hideZero.value,
    unfolded: unfoldedKeys.value,
    search: search.value || undefined,
  });
  window.open(url, '_blank', 'noopener');
}

const totalColumns = computed(() => 1 + periodColumns.value.length * 2 + (hasComparison.value ? 1 : 0));
</script>

<template>
  <div class="wp-page pa-4 pa-md-6 tx-root">
    <PageHeader
      title="Tax Report"
      subtitle="Output VAT (PPN Keluaran), input VAT (PPN Masukan), tax base (DPP) and withholding tax return summary across posted documents."
    />

    <ReportRangeToolbar
      v-model:date-from="dateFrom"
      v-model:date-to="dateTo"
      v-model:compare-from="compareFrom"
      v-model:compare-to="compareTo"
      v-model:period-order="periodOrder"
      v-model:search="search"
      v-model:rounding="rounding"
      :variant="grouping"
      default-preset="month"
      show-comparison
      show-csv-export
      search-placeholder="Search tax code, rate or GL account…"
      :options="options"
      :variants="VARIANTS"
      :currency-symbol="currencySymbol"
      :unposted-entries-count="data?.unpostedEntriesCount ?? 0"
      :export-disabled="!data"
      @update:variant="(v) => (grouping = v as TaxReportGrouping)"
      @toggle-option="onToggleOption"
      @export="onExport"
    />

    <v-alert v-if="report.error.value" type="error" variant="tonal" density="compact" class="mb-4">
      {{ report.error.value }}
    </v-alert>

    <LoadingState v-if="report.loading.value && !data" :rows="6" :columns="4" />

    <template v-else-if="data">
      <!-- Indonesian Fiscal & VAT Telemetry Strip -->
      <section class="wp-stat-strip tx-kpis mb-4" aria-label="Tax return summary">
        <div class="wp-stat">
          <span class="wp-stat-label">Output VAT (PPN Keluaran)</span>
          <span class="wp-stat-value">{{ currencySymbol }} {{ fmtVal(kpis.outTax) }}</span>
          <span class="wp-stat-hint">Tax base (DPP): {{ currencySymbol }} {{ fmtVal(kpis.outBase) }}</span>
        </div>

        <div class="wp-stat">
          <span class="wp-stat-label">Input VAT (PPN Masukan)</span>
          <span class="wp-stat-value">{{ currencySymbol }} {{ fmtVal(kpis.inTax) }}</span>
          <span class="wp-stat-hint">Creditable DPP: {{ currencySymbol }} {{ fmtVal(kpis.inBase) }}</span>
        </div>

        <div class="wp-stat">
          <div class="tx-stat-top">
            <span class="wp-stat-label">Net VAT position</span>
            <span v-if="kpis.netVat > 0.005" class="tx-pill is-warn">Payable</span>
            <span v-else-if="kpis.netVat < -0.005" class="tx-pill is-ok">Creditable</span>
            <span v-else class="tx-pill">Nil</span>
          </div>
          <span class="wp-stat-value" :class="{ alert: kpis.netVat < -0.005 }">
            {{ currencySymbol }} {{ fmtVal(kpis.netVat) }}
          </span>
          <span class="wp-stat-hint">
            <template v-if="hasComparison && kpis.cmpNetVat !== null">
              vs {{ currencySymbol }} {{ fmtVal(kpis.cmpNetVat) }} ({{ pctDelta(kpis.netVat, kpis.cmpNetVat).text }})
            </template>
            <template v-else>Output VAT minus creditable Input VAT</template>
          </span>
        </div>

        <div class="wp-stat">
          <div class="tx-stat-top">
            <span class="wp-stat-label">Withholding &amp; compliance</span>
            <div class="tx-compliance-links">
              <button type="button" class="tx-link-chip" @click="openRoute('/invoicing/efaktur', 'e-Faktur Coretax')">
                e-Faktur
              </button>
              <button type="button" class="tx-link-chip" @click="openRoute('/invoicing/bukti-potong', 'Bukti Potong')">
                Bukti Potong
              </button>
            </div>
          </div>
          <span class="wp-stat-value">{{ currencySymbol }} {{ fmtVal(kpis.netWht) }}</span>
          <span class="wp-stat-hint">Net PPh payable (outbound − inbound certificates)</span>
        </div>
      </section>

      <!-- Actionable Empty State when period has zero tax lines -->
      <EmptyState
        v-if="!hasAnyTaxMovement"
        icon="mdi-receipt-text-check-outline"
        title="No tax movements in this period"
        :description="`No posted taxable invoices, bills or credit notes were found for ${formatRangeHeader(data.dateFrom, data.dateTo)}.`"
      >
        <v-btn variant="outlined" color="primary" prepend-icon="mdi-calendar-expand-horizontal" @click="switchToFullYear">
          View Full Year {{ data.dateTo.slice(0, 4) }}
        </v-btn>
      </EmptyState>

      <!-- Full-Width Multi-Grouping Odoo 19 Tax Sheet -->
      <div v-else class="wp-table-scroll tx-sheet">
        <v-table class="wp-table tx-table">
          <thead>
            <tr class="tx-super-head">
              <th class="tx-super-blank">
                <span v-if="activeRounding.note" class="wp-muted">{{ activeRounding.note }}</span>
              </th>
              <th v-for="col in periodColumns" :key="col.key" colspan="2" class="tx-super-period">
                {{ col.header }}
              </th>
              <th v-if="hasComparison" class="tx-super-period">%</th>
            </tr>
            <tr>
              <th scope="col" class="tx-col-label">
                {{ grouping === 'account_tax' ? 'Account / Tax' : grouping === 'tax_account' ? 'Tax / Account' : 'Tax' }}
              </th>
              <template v-for="col in periodColumns" :key="`${col.key}-sub`">
                <th scope="col" class="tx-col-num">Net (DPP)</th>
                <th scope="col" class="tx-col-num">Tax</th>
              </template>
              <th v-if="hasComparison" scope="col" class="tx-col-pct">Tax Δ%</th>
            </tr>
          </thead>

          <tbody v-for="sec in displaySections" :key="sec.key">
            <!-- Section Banner Row -->
            <tr class="tx-section-row">
              <th scope="rowgroup" class="wp-strong">{{ sec.label }}</th>
              <template v-for="col in periodColumns" :key="`${sec.key}-${col.key}`">
                <td class="wp-num wp-strong">
                  {{ fmtVal(col.key === 'main' ? sec.totalBase : sec.compareTotalBase) }}
                </td>
                <td class="wp-num wp-strong">
                  {{ fmtVal(col.key === 'main' ? sec.totalTax : sec.compareTotalTax) }}
                </td>
              </template>
              <td
                v-if="hasComparison"
                class="wp-num wp-strong"
                :class="pctDelta(sec.totalTax, sec.compareTotalTax).cls"
              >
                {{ pctDelta(sec.totalTax, sec.compareTotalTax).text }}
              </td>
            </tr>

            <tr v-if="!sec.rows.length">
              <td :colspan="totalColumns" class="tx-indent wp-muted">No tax lines in this section for the selected period.</td>
            </tr>

            <!-- Tax or Account Parent Rows -->
            <template v-for="r in sec.rows" :key="r.key">
              <tr
                class="tx-parent-row"
                :class="{
                  'wp-clickable': isRowFoldable(r) || Boolean(r.accountId),
                  'is-open': isRowUnfolded(r),
                }"
                :tabindex="isRowFoldable(r) || r.accountId ? 0 : undefined"
                @click="toggleRow(r)"
                @keydown.enter.prevent="toggleRow(r)"
              >
                <td class="tx-indent">
                  <div class="tx-row-cell">
                    <div class="tx-row-main">
                      <v-icon
                        v-if="isRowFoldable(r)"
                        :icon="isRowUnfolded(r) ? 'mdi-menu-down' : 'mdi-menu-right'"
                        size="18"
                        class="tx-caret"
                        aria-hidden="true"
                      />
                      <span v-if="r.code" class="wp-code">{{ r.code }}</span>
                      <span :class="{ 'wp-strong': isRowFoldable(r) }">{{ r.label }}</span>
                      <span v-if="effectiveRate(r.base, r.tax, r.rate)" class="tx-rate-tag">
                        {{ effectiveRate(r.base, r.tax, r.rate) }}
                      </span>
                      <span v-if="r.documentCount" class="tx-doc-count">{{ r.documentCount }} doc(s)</span>
                      <button
                        v-if="r.accountId"
                        type="button"
                        class="tx-ledger-pill"
                        @click.stop="openAccountLedger(r.accountId, r.code || r.label)"
                      >
                        General Ledger
                      </button>
                    </div>
                    <span class="tx-bar-track" aria-hidden="true">
                      <span class="tx-bar-fill" :style="{ width: `${sharePct(r.tax, sec.totalTax)}%` }" />
                    </span>
                  </div>
                </td>

                <template v-for="col in periodColumns" :key="`${r.key}-${col.key}`">
                  <td
                    class="wp-num"
                    :class="{
                      'wp-negative': isNegative(col.key === 'main' ? r.base : r.compareBase),
                      'is-zero': isZeroVal(col.key === 'main' ? r.base : r.compareBase),
                    }"
                  >
                    {{ fmtVal(col.key === 'main' ? r.base : r.compareBase) }}
                  </td>
                  <td
                    class="wp-num"
                    :class="{
                      'wp-negative': isNegative(col.key === 'main' ? r.tax : r.compareTax),
                      'is-zero': isZeroVal(col.key === 'main' ? r.tax : r.compareTax),
                    }"
                  >
                    {{ fmtVal(col.key === 'main' ? r.tax : r.compareTax) }}
                  </td>
                </template>

                <td v-if="hasComparison" class="wp-num" :class="pctDelta(r.tax, r.compareTax).cls">
                  {{ pctDelta(r.tax, r.compareTax).text }}
                </td>
              </tr>

              <!-- Unfolded Child Breakdown Rows -->
              <template v-if="isRowUnfolded(r)">
                <tr
                  v-for="c in r.children"
                  :key="c.key"
                  class="tx-child-row"
                  :class="{ 'wp-clickable': Boolean(c.accountId) }"
                  :tabindex="c.accountId ? 0 : undefined"
                  @click="openAccountLedger(c.accountId, c.code || c.label)"
                  @keydown.enter.prevent="openAccountLedger(c.accountId, c.code || c.label)"
                >
                  <td class="tx-child-indent">
                    <div class="tx-row-main">
                      <span v-if="c.code" class="wp-code">{{ c.code }}</span>
                      <span>{{ c.label }}</span>
                      <span v-if="c.rate" class="tx-rate-tag">{{ effectiveRate(c.base, c.tax, c.rate) }}</span>
                      <button
                        v-if="c.accountId"
                        type="button"
                        class="tx-ledger-pill"
                        @click.stop="openAccountLedger(c.accountId, c.code || c.label)"
                      >
                        General Ledger
                      </button>
                    </div>
                  </td>

                  <template v-for="col in periodColumns" :key="`${c.key}-${col.key}`">
                    <td
                      class="wp-num"
                      :class="{
                        'wp-negative': isNegative(col.key === 'main' ? c.base : c.compareBase),
                        'is-zero': isZeroVal(col.key === 'main' ? c.base : c.compareBase),
                      }"
                    >
                      {{ fmtVal(col.key === 'main' ? c.base : c.compareBase) }}
                    </td>
                    <td
                      class="wp-num"
                      :class="{
                        'wp-negative': isNegative(col.key === 'main' ? c.tax : c.compareTax),
                        'is-zero': isZeroVal(col.key === 'main' ? c.tax : c.compareTax),
                      }"
                    >
                      {{ fmtVal(col.key === 'main' ? c.tax : c.compareTax) }}
                    </td>
                  </template>

                  <td v-if="hasComparison" class="wp-num" :class="pctDelta(c.tax, c.compareTax).cls">
                    {{ pctDelta(c.tax, c.compareTax).text }}
                  </td>
                </tr>
              </template>
            </template>
          </tbody>

          <tfoot>
            <tr class="tx-foot">
              <th scope="row">Net VAT Payable (Output − Input)</th>
              <template v-for="col in periodColumns" :key="`foot-${col.key}`">
                <td />
                <td
                  class="wp-num"
                  :class="{ 'wp-negative': isNegative(col.key === 'main' ? kpis.netVat : kpis.cmpNetVat) }"
                >
                  {{ fmtVal(col.key === 'main' ? kpis.netVat : kpis.cmpNetVat) }}
                </td>
              </template>
              <td v-if="hasComparison" class="wp-num" :class="pctDelta(kpis.netVat, kpis.cmpNetVat).cls">
                {{ pctDelta(kpis.netVat, kpis.cmpNetVat).text }}
              </td>
            </tr>
          </tfoot>
        </v-table>
      </div>
    </template>
  </div>
</template>

<style scoped>
.tx-root,
.tx-sheet {
  width: 100%;
}

.tx-kpis .wp-stat {
  cursor: default;
}

.tx-kpis .wp-stat:hover {
  background: none;
}

.tx-stat-top {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
}

.tx-pill {
  display: inline-flex;
  align-items: center;
  padding: 1px 7px;
  border-radius: var(--erp-radius-sm);
  background: var(--erp-surface-raised);
  color: var(--erp-text-secondary);
  font-size: 11px;
  font-weight: 600;
}

.tx-pill.is-ok {
  background: var(--erp-status-success-bg);
  color: var(--erp-status-success);
}

.tx-pill.is-warn {
  background: var(--erp-status-warning-bg);
  color: var(--erp-status-warning);
}

.tx-compliance-links {
  display: inline-flex;
  align-items: center;
  gap: 4px;
}

.tx-link-chip {
  padding: 1px 7px;
  border: 1px solid var(--erp-border);
  border-radius: var(--erp-radius-sm);
  background: var(--erp-surface);
  color: var(--erp-link);
  font: inherit;
  font-size: 11px;
  font-weight: 600;
  cursor: pointer;
}

.tx-link-chip:hover {
  background: var(--erp-primary-soft);
}

.tx-table {
  --wp-min-width: 760px;
  --wp-th-bg: var(--erp-surface-raised);
}

.tx-table th {
  text-align: left;
}

.tx-super-head th {
  border-bottom: 1px solid var(--erp-border);
  font-size: 12px;
}

.tx-super-blank {
  background: var(--erp-surface) !important;
}

.tx-super-period {
  font-weight: 700 !important;
  color: var(--erp-text-primary) !important;
}

.tx-col-label {
  min-width: 280px;
}

.tx-col-num {
  width: 170px;
}

.tx-col-pct {
  width: 96px;
}

.tx-section-row th,
.tx-section-row td {
  background: var(--erp-surface-raised);
}

.tx-indent {
  padding-left: 24px !important;
}

.tx-child-indent {
  padding-left: 48px !important;
}

.tx-parent-row.is-open td {
  background: var(--erp-background);
}

.tx-child-row td {
  font-size: 12.5px;
}

.tx-row-cell {
  display: flex;
  flex-direction: column;
  gap: 4px;
}

.tx-row-main {
  display: inline-flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 6px;
}

.tx-caret {
  margin-left: -4px;
  color: var(--erp-text-secondary);
}

.tx-rate-tag {
  padding: 0 6px;
  border-radius: var(--erp-radius-sm);
  background: var(--erp-primary-soft);
  color: var(--erp-action);
  font-size: 11px;
  font-weight: 600;
  font-variant-numeric: tabular-nums;
}

.tx-doc-count {
  color: var(--erp-text-muted);
  font-size: 11.5px;
}

.tx-ledger-pill {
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

.tx-ledger-pill:hover {
  background: var(--erp-primary-soft);
}

tr:hover .tx-ledger-pill,
tr:focus-within .tx-ledger-pill {
  opacity: 1;
}

.tx-bar-track {
  display: block;
  max-width: 180px;
  height: 3px;
  border-radius: 2px;
  background: var(--erp-divider);
  overflow: hidden;
}

.tx-bar-fill {
  display: block;
  height: 100%;
  border-radius: 2px;
  background: var(--erp-action);
  opacity: 0.72;
}

.tx-pos {
  color: var(--erp-status-success);
}

.is-zero {
  color: var(--erp-text-muted);
}

.tx-foot th,
.tx-foot td {
  font-weight: 700;
  border-top: 2px solid var(--erp-border-strong) !important;
  background: var(--erp-surface-raised);
}
</style>
