<script setup lang="ts">
import { computed, onMounted, ref, watch } from 'vue';
import { useRoute } from 'vue-router';
import {
  formatBalanceSheetAmount,
  roundingUnitLabel,
  type BalanceSheetRounding,
  type FinancialAccountType,
  type FinancialJournalDto,
  type TrialBalanceDto,
  type TrialBalanceRowDto,
} from '@nusa-erp/core-manifest';
import LoadingState from '@/components/common/LoadingState.vue';
import EmptyState from '@/components/common/EmptyState.vue';
import { useRequest } from '@/composables/useRequest';
import { accountingApi } from '@/features/accounting/api/accounting.service';
import { useAccountingNavigation } from '@/features/accounting/composables/useAccountingNavigation';
import { monthStartIso, todayIso } from '@/features/accounting/accounting.meta';
import { invoicingApi } from '@/features/invoicing/api/invoicing.service';
import ReportRangeToolbar, { type ReportOptionToggle } from './ReportRangeToolbar.vue';

const route = useRoute();
const nav = useAccountingNavigation();

const dateFrom = ref((route.query.dateFrom as string) || monthStartIso());
const dateTo = ref((route.query.dateTo as string) || todayIso());
const compareFrom = ref<string | undefined>(undefined);
const compareTo = ref<string | undefined>(undefined);

const journals = ref<FinancialJournalDto[]>([]);
const selectedJournalIds = ref<string[]>([]);

const rounding = ref<BalanceSheetRounding>('decimals');
const hideZero = ref(false);
const splitColumns = ref(false);
const groupByType = ref(false);
const search = ref('');

onMounted(async () => {
  try {
    journals.value = (await invoicingApi.getJournals()).filter((j) => j.isActive);
  } catch {
    journals.value = [];
  }
});

const req = useRequest(() =>
  accountingApi.getTrialBalance(dateFrom.value || undefined, dateTo.value || undefined, {
    compareFrom: compareFrom.value,
    compareTo: compareTo.value,
    journalIds: selectedJournalIds.value.length ? selectedJournalIds.value : undefined,
  }),
);
const data = computed(() => req.data.value as TrialBalanceDto | null);

watch([dateFrom, dateTo, compareFrom, compareTo, selectedJournalIds], () => void req.run(), {
  immediate: true,
  deep: true,
});

const options = computed<ReportOptionToggle[]>(() => [
  { key: 'hideZero', label: 'Hide lines at 0', active: hideZero.value },
  { key: 'groupByType', label: 'Group by Account Type', active: groupByType.value, dividerBefore: true },
  { key: 'splitColumns', label: 'Split Dr/Cr Opening & Closing', active: splitColumns.value },
]);

function onToggleOption(key: string) {
  if (key === 'hideZero') hideZero.value = !hideZero.value;
  else if (key === 'groupByType') groupByType.value = !groupByType.value;
  else if (key === 'splitColumns') splitColumns.value = !splitColumns.value;
}

const currencySymbol = computed(() => data.value?.currencySymbol || 'Rp');
const activeRounding = computed(() => roundingUnitLabel(currencySymbol.value, rounding.value));
const fmtVal = (v: number | string | null | undefined, blankZero = false) => {
  if (v === null || v === undefined) return '';
  const n = Number(v);
  if (blankZero && Math.abs(n) < 0.005) return '';
  return formatBalanceSheetAmount(n, rounding.value);
};
const isNegative = (v: number | string | null | undefined) => Number(v ?? 0) < -0.004;
const isZeroVal = (v: number | string | null | undefined) => Math.abs(Number(v ?? 0)) < 0.005;

const fmtShortDate = (iso: string) => {
  const [y, m, d] = iso.slice(0, 10).split('-');
  return `${m}/${d}/${y}`;
};
const rangeHeader = (from: string | null | undefined, to: string | null | undefined) => {
  if (!from || !to) return to ? `Up to ${fmtShortDate(to)}` : '';
  if (from.slice(0, 4) === to.slice(0, 4) && from.endsWith('-01-01') && to.endsWith('-12-31')) return from.slice(0, 4);
  return `${fmtShortDate(from)} – ${fmtShortDate(to)}`;
};

const hasComparison = computed(() => Boolean(data.value?.compareFrom && data.value?.compareTo));
const initialOf = (r: TrialBalanceRowDto) => Number(r.initialBalance ?? Number(r.openingDebit) - Number(r.openingCredit));
const endOf = (r: TrialBalanceRowDto) => Number(r.endBalance ?? Number(r.closingDebit) - Number(r.closingCredit));

const filteredRows = computed(() => {
  const term = search.value.trim().toLowerCase();
  return (data.value?.rows ?? []).filter((r) => {
    if (term && !`${r.code} ${r.name} ${r.type}`.toLowerCase().includes(term)) return false;
    if (hideZero.value) {
      const init = initialOf(r);
      const end = endOf(r);
      const mv = Number(r.periodDebit) + Number(r.periodCredit) + Number(r.compareDebit ?? 0) + Number(r.compareCredit ?? 0);
      if (Math.abs(init) < 0.005 && Math.abs(end) < 0.005 && Math.abs(mv) < 0.005) return false;
    }
    return true;
  });
});

const TYPE_META: Record<FinancialAccountType, { label: string; plural: string }> = {
  ASSET: { label: 'Asset', plural: 'Assets' },
  LIABILITY: { label: 'Liability', plural: 'Liabilities' },
  EQUITY: { label: 'Equity', plural: 'Equity' },
  INCOME: { label: 'Income', plural: 'Income' },
  EXPENSE: { label: 'Expense', plural: 'Expenses' },
};

const groupedBlocks = computed(() => {
  if (!groupByType.value) return [{ key: 'all', title: null as string | null, rows: filteredRows.value }];
  const order: FinancialAccountType[] = ['ASSET', 'LIABILITY', 'EQUITY', 'INCOME', 'EXPENSE'];
  return order
    .map((t) => ({
      key: t,
      title: TYPE_META[t].plural,
      rows: filteredRows.value.filter((r) => r.type === t),
    }))
    .filter((b) => b.rows.length > 0);
});

const maxActivity = computed(() => {
  const vals = filteredRows.value.map((r) =>
    Math.max(Math.abs(endOf(r)), Number(r.periodDebit) + Number(r.periodCredit)),
  );
  return Math.max(1, ...vals);
});
const activityPct = (r: TrialBalanceRowDto) =>
  Math.min(100, Math.round((Math.max(Math.abs(endOf(r)), Number(r.periodDebit) + Number(r.periodCredit)) / maxActivity.value) * 100));

const sumRows = (rows: TrialBalanceRowDto[], pick: (r: TrialBalanceRowDto) => number) =>
  rows.reduce((s, r) => s + pick(r), 0);

const footerTotals = computed(() => {
  const rows = filteredRows.value;
  return {
    initial: sumRows(rows, initialOf),
    openDr: sumRows(rows, (r) => Number(r.openingDebit)),
    openCr: sumRows(rows, (r) => Number(r.openingCredit)),
    cmpDr: sumRows(rows, (r) => Number(r.compareDebit ?? 0)),
    cmpCr: sumRows(rows, (r) => Number(r.compareCredit ?? 0)),
    periodDr: sumRows(rows, (r) => Number(r.periodDebit)),
    periodCr: sumRows(rows, (r) => Number(r.periodCredit)),
    end: sumRows(rows, endOf),
    closeDr: sumRows(rows, (r) => Number(r.closingDebit)),
    closeCr: sumRows(rows, (r) => Number(r.closingCredit)),
  };
});

function openAccount(r: TrialBalanceRowDto) {
  if (!r.accountId) return;
  nav.openLedger(r.accountId, r.code || r.name, {
    dateFrom: dateFrom.value || undefined,
    dateTo: dateTo.value || undefined,
    journalIds: selectedJournalIds.value.length ? selectedJournalIds.value.join(',') : undefined,
  });
}

function onExport(format: 'pdf' | 'xlsx' | 'csv') {
  if (format === 'csv') return;
  const url = accountingApi.trialBalanceExportUrl({
    format,
    dateFrom: dateFrom.value || undefined,
    dateTo: dateTo.value || undefined,
    compareFrom: compareFrom.value,
    compareTo: compareTo.value,
    journalIds: selectedJournalIds.value.length ? selectedJournalIds.value : undefined,
    rounding: rounding.value,
    hideZero: hideZero.value,
    splitColumns: splitColumns.value,
    groupByType: groupByType.value,
    search: search.value || undefined,
  });
  window.open(url, '_blank', 'noopener');
}
</script>

<template>
  <div class="tb-root">
    <ReportRangeToolbar
      v-model:date-from="dateFrom"
      v-model:date-to="dateTo"
      v-model:search="search"
      v-model:compare-from="compareFrom"
      v-model:compare-to="compareTo"
      v-model:selected-journal-ids="selectedJournalIds"
      v-model:rounding="rounding"
      default-preset="month"
      show-comparison
      :show-period-order="false"
      :journals="journals"
      :options="options"
      :currency-symbol="currencySymbol"
      :unposted-entries-count="data?.unpostedEntriesCount ?? 0"
      :export-disabled="!data"
      @toggle-option="onToggleOption"
      @export="onExport"
    />

    <v-alert v-if="req.error.value" type="error" variant="tonal" density="compact" class="mb-4">
      {{ req.error.value }}
    </v-alert>

    <v-alert v-if="data && !data.isBalanced" type="error" variant="tonal" density="compact" class="mb-4">
      The Trial Balance is not balanced. Contact the system administrator before posting further.
    </v-alert>

    <LoadingState v-if="req.loading.value && !data" :rows="8" :columns="5" />

    <template v-else-if="data">
      <!-- Ledger Equilibrium Telemetry Strip -->
      <section class="wp-stat-strip tb-kpis mb-4" aria-label="Trial balance highlights">
        <div class="wp-stat">
          <div class="tb-stat-top">
            <span class="wp-stat-label">Ledger equilibrium</span>
            <span class="tb-pill" :class="data.isBalanced ? 'is-ok' : 'is-err'">
              {{ data.isBalanced ? 'Balanced' : 'Unbalanced' }}
            </span>
          </div>
          <span class="wp-stat-value">{{ filteredRows.length }} accounts</span>
          <span class="wp-stat-hint">Active in {{ rangeHeader(data.dateFrom, data.dateTo) }}</span>
        </div>
        <div class="wp-stat">
          <span class="wp-stat-label">Initial balance</span>
          <span class="wp-stat-value">{{ currencySymbol }} {{ fmtVal(footerTotals.initial) }}</span>
          <span class="wp-stat-hint">
            Dr {{ fmtVal(data.totals.openingDebit) }} · Cr {{ fmtVal(data.totals.openingCredit) }}
          </span>
        </div>
        <div class="wp-stat">
          <span class="wp-stat-label">Period turnover</span>
          <span class="wp-stat-value">{{ currencySymbol }} {{ fmtVal(footerTotals.periodDr) }}</span>
          <span class="wp-stat-hint">Total debits equal total credits</span>
        </div>
        <div class="wp-stat">
          <span class="wp-stat-label">End balance</span>
          <span class="wp-stat-value">{{ currencySymbol }} {{ fmtVal(footerTotals.end) }}</span>
          <span class="wp-stat-hint">
            Dr {{ fmtVal(data.totals.closingDebit) }} · Cr {{ fmtVal(data.totals.closingCredit) }}
          </span>
        </div>
      </section>

      <EmptyState
        v-if="!filteredRows.length"
        icon="mdi-scale-balance"
        title="No trial balance accounts"
        description="No accounts have opening balances or posted movements matching your current filter."
      />

      <!-- Full-Width Odoo 19 Trial Balance Table -->
      <div v-else class="wp-table-scroll tb-sheet">
        <v-table class="wp-table tb-table">
          <thead>
            <tr class="tb-head-period">
              <th scope="col" class="tb-col-name">
                <span v-if="activeRounding.note" class="wp-muted">{{ activeRounding.note }}</span>
              </th>
              <th :colspan="splitColumns ? 2 : 1" scope="colgroup" class="tb-period-box">
                Initial Balance
              </th>
              <th v-if="hasComparison" colspan="2" scope="colgroup" class="tb-period-box">
                {{ rangeHeader(data.compareFrom, data.compareTo) }}
              </th>
              <th colspan="2" scope="colgroup" class="tb-period-box">
                {{ rangeHeader(data.dateFrom, data.dateTo) }}
              </th>
              <th :colspan="splitColumns ? 2 : 1" scope="colgroup" class="tb-period-box">
                End Balance
              </th>
            </tr>
            <tr class="tb-head-sub">
              <th scope="col" class="tb-col-name">Account</th>
              <template v-if="splitColumns">
                <th scope="col" class="tb-col-val">Debit</th>
                <th scope="col" class="tb-col-val">Credit</th>
              </template>
              <th v-else scope="col" class="tb-col-val">Balance</th>

              <template v-if="hasComparison">
                <th scope="col" class="tb-col-val">Debit</th>
                <th scope="col" class="tb-col-val">Credit</th>
              </template>

              <th scope="col" class="tb-col-val">Debit</th>
              <th scope="col" class="tb-col-val">Credit</th>

              <template v-if="splitColumns">
                <th scope="col" class="tb-col-val">Debit</th>
                <th scope="col" class="tb-col-val">Credit</th>
              </template>
              <th v-else scope="col" class="tb-col-val">Balance</th>
            </tr>
          </thead>

          <tbody>
            <template v-for="block in groupedBlocks" :key="block.key">
              <tr v-if="block.title" class="tb-group-banner">
                <td :colspan="1 + (splitColumns ? 4 : 2) + (hasComparison ? 2 : 0) + 2">
                  {{ block.title }} ({{ block.rows.length }})
                </td>
              </tr>

              <tr
                v-for="r in block.rows"
                :key="r.accountId || r.name"
                :class="{ 'wp-clickable': Boolean(r.accountId) }"
                :tabindex="r.accountId ? 0 : undefined"
                @click="openAccount(r)"
                @keydown.enter.prevent="openAccount(r)"
              >
                <td class="tb-col-name">
                  <div class="tb-name-cell">
                    <div class="tb-name-main">
                      <span v-if="r.code" class="wp-code mr-1">{{ r.code }}</span>
                      <span>{{ r.name }}</span>
                      <span v-if="!r.isActive" class="wp-muted ml-1">(archived)</span>
                      <span class="tb-type-tag">{{ TYPE_META[r.type]?.label ?? r.type }}</span>

                      <template v-if="r.accountId">
                        <button type="button" class="tb-drill-pill" @click.stop="openAccount(r)">
                          General Ledger
                        </button>
                        <v-menu location="bottom start">
                          <template #activator="{ props: dotProps }">
                            <v-btn
                              v-bind="dotProps"
                              icon="mdi-dots-vertical"
                              variant="text"
                              size="x-small"
                              class="tb-row-menu"
                              :aria-label="`Actions for ${r.name}`"
                              @click.stop
                            />
                          </template>
                          <v-card class="tb-menu-card" min-width="160">
                            <v-list density="compact" class="py-1">
                              <v-list-item @click="openAccount(r)">
                                <v-list-item-title>General Ledger</v-list-item-title>
                              </v-list-item>
                            </v-list>
                          </v-card>
                        </v-menu>
                      </template>
                    </div>
                    <span class="tb-bar-track" aria-hidden="true">
                      <span class="tb-bar-fill" :style="{ width: `${activityPct(r)}%` }" />
                    </span>
                  </div>
                </td>

                <!-- Initial Balance -->
                <template v-if="splitColumns">
                  <td class="wp-num tb-col-val tb-cell-div">{{ fmtVal(r.openingDebit, true) }}</td>
                  <td class="wp-num tb-col-val">{{ fmtVal(r.openingCredit, true) }}</td>
                </template>
                <td
                  v-else
                  class="wp-num tb-col-val tb-cell-div"
                  :class="{ 'wp-negative': isNegative(initialOf(r)), 'is-zero': isZeroVal(initialOf(r)) }"
                >
                  {{ fmtVal(initialOf(r)) }}
                </td>

                <!-- Comparison Period -->
                <template v-if="hasComparison">
                  <td class="wp-num tb-col-val tb-cell-div" :class="{ 'is-zero': isZeroVal(r.compareDebit) }">
                    {{ fmtVal(r.compareDebit) }}
                  </td>
                  <td class="wp-num tb-col-val" :class="{ 'is-zero': isZeroVal(r.compareCredit) }">
                    {{ fmtVal(r.compareCredit) }}
                  </td>
                </template>

                <!-- Current Period -->
                <td class="wp-num tb-col-val tb-cell-div" :class="{ 'is-zero': isZeroVal(r.periodDebit) }">
                  {{ fmtVal(r.periodDebit) }}
                </td>
                <td class="wp-num tb-col-val" :class="{ 'is-zero': isZeroVal(r.periodCredit) }">
                  {{ fmtVal(r.periodCredit) }}
                </td>

                <!-- End Balance -->
                <template v-if="splitColumns">
                  <td class="wp-num tb-col-val tb-cell-div wp-strong">{{ fmtVal(r.closingDebit, true) }}</td>
                  <td class="wp-num tb-col-val wp-strong">{{ fmtVal(r.closingCredit, true) }}</td>
                </template>
                <td
                  v-else
                  class="wp-num tb-col-val tb-cell-div wp-strong"
                  :class="{ 'wp-negative': isNegative(endOf(r)), 'is-zero': isZeroVal(endOf(r)) }"
                >
                  {{ fmtVal(endOf(r)) }}
                </td>
              </tr>
            </template>
          </tbody>

          <tfoot>
            <tr class="tb-foot">
              <td>Total</td>
              <template v-if="splitColumns">
                <td class="wp-num tb-cell-div">{{ fmtVal(footerTotals.openDr) }}</td>
                <td class="wp-num">{{ fmtVal(footerTotals.openCr) }}</td>
              </template>
              <td v-else class="wp-num tb-cell-div" :class="{ 'wp-negative': isNegative(footerTotals.initial) }">
                {{ fmtVal(footerTotals.initial) }}
              </td>

              <template v-if="hasComparison">
                <td class="wp-num tb-cell-div">{{ fmtVal(footerTotals.cmpDr) }}</td>
                <td class="wp-num">{{ fmtVal(footerTotals.cmpCr) }}</td>
              </template>

              <td class="wp-num tb-cell-div">{{ fmtVal(footerTotals.periodDr) }}</td>
              <td class="wp-num">{{ fmtVal(footerTotals.periodCr) }}</td>

              <template v-if="splitColumns">
                <td class="wp-num tb-cell-div">{{ fmtVal(footerTotals.closeDr) }}</td>
                <td class="wp-num">{{ fmtVal(footerTotals.closeCr) }}</td>
              </template>
              <td v-else class="wp-num tb-cell-div" :class="{ 'wp-negative': isNegative(footerTotals.end) }">
                {{ fmtVal(footerTotals.end) }}
              </td>
            </tr>
          </tfoot>
        </v-table>
      </div>
    </template>
  </div>
</template>

<style scoped>
.tb-root,
.tb-sheet {
  width: 100%;
}

.tb-kpis .wp-stat {
  cursor: default;
}

.tb-kpis .wp-stat:hover {
  background: none;
}

.tb-stat-top {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
}

.tb-pill {
  display: inline-flex;
  align-items: center;
  padding: 1px 7px;
  border-radius: var(--erp-radius-sm);
  font-size: 11px;
  font-weight: 600;
}

.tb-pill.is-ok {
  background: var(--erp-status-success-bg);
  color: var(--erp-status-success);
}

.tb-pill.is-err {
  background: var(--erp-status-error-bg);
  color: var(--erp-status-error);
}

.tb-table {
  --wp-min-width: 780px;
  --wp-th-bg: var(--erp-surface);
}

.tb-col-val {
  width: 148px;
}

.tb-period-box {
  background-color: var(--erp-surface-raised) !important;
  border-left: 1px solid var(--erp-border);
  color: var(--erp-text-primary) !important;
}

.tb-head-sub th {
  border-top: 1px solid var(--erp-divider);
  border-bottom: 1px solid var(--erp-border) !important;
}

.tb-cell-div {
  border-left: 1px solid var(--erp-divider);
}

.tb-group-banner td {
  background-color: var(--erp-surface-raised);
  font-weight: 700;
  color: var(--erp-text-primary);
}

.tb-name-cell {
  display: flex;
  flex-direction: column;
  gap: 4px;
}

.tb-name-main {
  display: inline-flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 4px;
}

.tb-type-tag {
  margin-left: 4px;
  padding: 1px 6px;
  border-radius: var(--erp-radius-sm);
  background: var(--erp-background);
  color: var(--erp-text-muted);
  font-size: 11px;
  font-weight: 500;
}

.tb-bar-track {
  display: block;
  max-width: 140px;
  height: 3px;
  border-radius: 2px;
  background: var(--erp-divider);
  overflow: hidden;
}

.tb-bar-fill {
  display: block;
  height: 100%;
  border-radius: 2px;
  background: var(--erp-action);
  opacity: 0.7;
}

.tb-drill-pill {
  margin-left: 6px;
  padding: 2px 8px;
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

.tb-drill-pill:hover {
  background: var(--erp-primary-soft);
}

.tb-row-menu {
  opacity: 0;
  transition: opacity 0.12s ease;
}

tr:hover .tb-drill-pill,
tr:focus-within .tb-drill-pill,
tr:hover .tb-row-menu,
tr:focus-within .tb-row-menu {
  opacity: 1;
}

.tb-menu-card {
  border: 1px solid var(--erp-border);
  box-shadow: var(--erp-shadow-md);
}

.tb-foot td {
  border-top: 1.5px solid var(--erp-border-strong) !important;
  background-color: var(--erp-surface-raised);
  font-weight: 700;
}

.is-zero {
  color: var(--erp-text-muted) !important;
  font-weight: 400 !important;
}
</style>
