<script setup lang="ts">
import { computed, onMounted, ref, watch } from 'vue';
import { useRoute } from 'vue-router';
import {
  buildProfitLossTree,
  computeBalanceSheetGrowth,
  formatBalanceSheetAmount,
  roundingUnitLabel,
  type BalanceSheetPeriodOrder,
  type BalanceSheetRounding,
  type FinancialJournalDto,
  type ProfitLossDto,
  type ProfitLossTreeRow,
  type ProfitLossVariant,
} from '@nusa-erp/core-manifest';
import LoadingState from '@/components/common/LoadingState.vue';
import EmptyState from '@/components/common/EmptyState.vue';
import { useRequest } from '@/composables/useRequest';
import { accountingApi } from '@/features/accounting/api/accounting.service';
import { useAccountingNavigation } from '@/features/accounting/composables/useAccountingNavigation';
import { todayIso, yearStartIso } from '@/features/accounting/accounting.meta';
import { invoicingApi } from '@/features/invoicing/api/invoicing.service';
import ReportRangeToolbar, { type ReportOptionToggle, type ReportVariantChoice } from './ReportRangeToolbar.vue';

const route = useRoute();
const nav = useAccountingNavigation();

const dateFrom = ref((route.query.dateFrom as string) || yearStartIso());
const dateTo = ref((route.query.dateTo as string) || `${todayIso().slice(0, 4)}-12-31`);
const compareFrom = ref<string | undefined>(undefined);
const compareTo = ref<string | undefined>(undefined);
const periodOrder = ref<BalanceSheetPeriodOrder>('descending');

const journals = ref<FinancialJournalDto[]>([]);
const selectedJournalIds = ref<string[]>([]);

const variant = ref<ProfitLossVariant>('us');
const rounding = ref<BalanceSheetRounding>('decimals');
const unfoldAll = ref(false);
const hideZero = ref(false);
const showShare = ref(true);
const search = ref('');
const unfoldedKeys = ref<string[]>([]);

onMounted(async () => {
  try {
    journals.value = (await invoicingApi.getJournals()).filter((j) => j.isActive);
  } catch {
    journals.value = [];
  }
});

const req = useRequest(() =>
  accountingApi.getProfitLoss(dateFrom.value, dateTo.value, {
    compareFrom: compareFrom.value,
    compareTo: compareTo.value,
    journalIds: selectedJournalIds.value.length ? selectedJournalIds.value : undefined,
  }),
);
const data = computed(() => req.data.value as ProfitLossDto | null);

watch([dateFrom, dateTo, compareFrom, compareTo, selectedJournalIds], () => void req.run(), {
  immediate: true,
  deep: true,
});
watch(variant, () => {
  unfoldedKeys.value = [];
});

const variants: ReportVariantChoice[] = [
  { value: 'standard', label: 'Profit and Loss' },
  { value: 'us', label: 'Profit and Loss (US)' },
];

const options = computed<ReportOptionToggle[]>(() => [
  { key: 'unfoldAll', label: 'Unfold All', active: unfoldAll.value },
  { key: 'hideZero', label: 'Hide lines at 0', active: hideZero.value, dividerBefore: true },
  { key: 'showShare', label: 'Show % of Revenue', active: showShare.value },
]);

function onToggleOption(key: string) {
  if (key === 'unfoldAll') {
    unfoldAll.value = !unfoldAll.value;
    if (!unfoldAll.value) unfoldedKeys.value = [];
  } else if (key === 'hideZero') {
    hideZero.value = !hideZero.value;
  } else if (key === 'showShare') {
    showShare.value = !showShare.value;
  }
}

const treeRows = computed(() =>
  data.value
    ? buildProfitLossTree(data.value, {
        variant: variant.value,
        unfoldAll: unfoldAll.value,
        hideZero: hideZero.value,
        unfolded: unfoldedKeys.value,
        search: search.value,
      })
    : [],
);

function toggleRow(row: ProfitLossTreeRow) {
  if (!row.foldable) return;
  if (unfoldAll.value) {
    const others = treeRows.value.filter((r) => r.foldable && r.key !== row.key).map((r) => r.key);
    unfoldAll.value = false;
    unfoldedKeys.value = others;
    return;
  }
  const idx = unfoldedKeys.value.indexOf(row.key);
  if (idx >= 0) unfoldedKeys.value.splice(idx, 1);
  else unfoldedKeys.value.push(row.key);
}

const fmtShortDate = (iso: string) => {
  const [y, m, d] = iso.slice(0, 10).split('-');
  return `${m}/${d}/${y}`;
};
const rangeLabel = (from: string, to: string) => {
  if (from.slice(0, 4) === to.slice(0, 4) && from.endsWith('-01-01') && to.endsWith('-12-31')) {
    return from.slice(0, 4);
  }
  return `${fmtShortDate(from)} – ${fmtShortDate(to)}`;
};

const hasComparison = computed(() => Boolean(data.value?.compareFrom && data.value?.compareTo));
const periodColumns = computed(() => {
  if (!data.value) return [];
  const main = {
    key: 'main',
    date: data.value.dateFrom,
    header: rangeLabel(data.value.dateFrom, data.value.dateTo),
    pick: (r: ProfitLossTreeRow) => r.amount,
  };
  if (!data.value.compareFrom || !data.value.compareTo) return [main];
  const cmp = {
    key: 'cmp',
    date: data.value.compareFrom,
    header: rangeLabel(data.value.compareFrom, data.value.compareTo),
    pick: (r: ProfitLossTreeRow) => r.compareAmount,
  };
  return [main, cmp].sort((a, b) =>
    periodOrder.value === 'ascending' ? a.date.localeCompare(b.date) : b.date.localeCompare(a.date),
  );
});

const currencySymbol = computed(() => data.value?.currencySymbol || 'Rp');
const activeRounding = computed(() => roundingUnitLabel(currencySymbol.value, rounding.value));
const fmtVal = (v: number | string | null | undefined) =>
  v === null || v === undefined ? '' : formatBalanceSheetAmount(v, rounding.value);
const isNegative = (v: number | null | undefined) => v !== null && v !== undefined && v < -0.004;
const isZeroVal = (v: number | null | undefined) => v !== null && v !== undefined && Math.abs(v) < 0.005;

const kpis = computed(() => {
  const d = data.value;
  if (!d) return null;
  const s = d.summary;
  const opRev = Number(s?.operatingRevenue ?? d.totalIncome);
  const gross = Number(s?.grossProfit ?? Number(d.totalIncome) - Number(d.totalExpense));
  const netOp = Number(s?.netOperatingIncome ?? gross);
  const net = Number(s?.netIncome ?? d.netProfit);
  const cmpNet = hasComparison.value ? Number(s?.compare?.netIncome ?? d.compareNetProfit ?? 0) : null;
  const netGrowth = cmpNet !== null ? computeBalanceSheetGrowth(net, cmpNet, true) : null;
  return {
    opRev,
    gross,
    netOp,
    net,
    grossMargin: s?.grossMarginPct ?? (opRev ? Math.round((gross / opRev) * 1000) / 10 : null),
    opMargin: s?.operatingMarginPct ?? (opRev ? Math.round((netOp / opRev) * 1000) / 10 : null),
    netMargin: s?.netMarginPct ?? (opRev ? Math.round((net / opRev) * 1000) / 10 : null),
    netGrowth,
  };
});

function openAccount(row: ProfitLossTreeRow) {
  if (!row.accountId) return;
  nav.openLedger(row.accountId, row.code ?? row.label, {
    dateFrom: dateFrom.value,
    dateTo: dateTo.value,
    journalIds: selectedJournalIds.value.length ? selectedJournalIds.value.join(',') : undefined,
  });
}

function onRowActivate(row: ProfitLossTreeRow) {
  if (row.foldable) toggleRow(row);
  else if (row.accountId) openAccount(row);
}

function onExport(format: 'pdf' | 'xlsx' | 'csv') {
  if (format === 'csv') return;
  const url = accountingApi.profitLossExportUrl({
    format,
    dateFrom: dateFrom.value,
    dateTo: dateTo.value,
    compareFrom: compareFrom.value,
    compareTo: compareTo.value,
    journalIds: selectedJournalIds.value.length ? selectedJournalIds.value : undefined,
    variant: variant.value,
    periodOrder: periodOrder.value,
    rounding: rounding.value,
    unfoldAll: unfoldAll.value,
    hideZero: hideZero.value,
    unfolded: unfoldedKeys.value,
    search: search.value || undefined,
  });
  window.open(url, '_blank', 'noopener');
}
</script>

<template>
  <div class="pl-root">
    <ReportRangeToolbar
      v-model:date-from="dateFrom"
      v-model:date-to="dateTo"
      v-model:search="search"
      v-model:compare-from="compareFrom"
      v-model:compare-to="compareTo"
      v-model:period-order="periodOrder"
      v-model:selected-journal-ids="selectedJournalIds"
      v-model:rounding="rounding"
      default-preset="year"
      show-comparison
      :journals="journals"
      :options="options"
      :variants="variants"
      :variant="variant"
      :currency-symbol="currencySymbol"
      :unposted-entries-count="data?.unpostedEntriesCount ?? 0"
      :export-disabled="!data"
      @update:variant="variant = $event as ProfitLossVariant"
      @toggle-option="onToggleOption"
      @export="onExport"
    />

    <v-alert v-if="req.error.value" type="error" variant="tonal" density="compact" class="mb-4">
      {{ req.error.value }}
    </v-alert>

    <LoadingState v-if="req.loading.value && !data" :rows="8" :columns="3" />

    <template v-else-if="data">
      <!-- Executive Profitability Telemetry Strip -->
      <section v-if="kpis" class="wp-stat-strip pl-kpis mb-4" aria-label="Profitability highlights">
        <div class="wp-stat">
          <span class="wp-stat-label">Operating revenue</span>
          <span class="wp-stat-value">{{ currencySymbol }} {{ fmtVal(kpis.opRev) }}</span>
          <span class="wp-stat-hint">{{ rangeLabel(data.dateFrom, data.dateTo) }}</span>
        </div>
        <div class="wp-stat">
          <div class="pl-stat-top">
            <span class="wp-stat-label">Gross profit</span>
            <span v-if="kpis.grossMargin !== null" class="pl-pill">{{ kpis.grossMargin.toFixed(1) }}% margin</span>
          </div>
          <span class="wp-stat-value" :class="{ alert: kpis.gross < -0.004 }">{{ currencySymbol }} {{ fmtVal(kpis.gross) }}</span>
          <span class="wp-stat-hint">Revenue minus direct cost of sales</span>
        </div>
        <div class="wp-stat">
          <div class="pl-stat-top">
            <span class="wp-stat-label">Operating income</span>
            <span v-if="kpis.opMargin !== null" class="pl-pill">{{ kpis.opMargin.toFixed(1) }}% operating</span>
          </div>
          <span class="wp-stat-value" :class="{ alert: kpis.netOp < -0.004 }">{{ currencySymbol }} {{ fmtVal(kpis.netOp) }}</span>
          <span class="wp-stat-hint">Core operations before other items</span>
        </div>
        <div class="wp-stat">
          <div class="pl-stat-top">
            <span class="wp-stat-label">Net income</span>
            <span
              v-if="kpis.netGrowth"
              class="pl-pill"
              :class="{
                'is-pos': kpis.netGrowth.tone === 'positive',
                'is-neg': kpis.netGrowth.tone === 'negative',
              }"
            >
              {{ kpis.netGrowth.text }} vs compare
            </span>
            <span v-else-if="kpis.netMargin !== null" class="pl-pill">{{ kpis.netMargin.toFixed(1) }}% net</span>
          </div>
          <span class="wp-stat-value" :class="{ alert: kpis.net < -0.004 }">{{ currencySymbol }} {{ fmtVal(kpis.net) }}</span>
          <span class="wp-stat-hint">{{ kpis.net >= 0 ? 'Unallocated profit for period' : 'Net loss for period' }}</span>
        </div>
      </section>

      <EmptyState
        v-if="!treeRows.length"
        icon="mdi-chart-line"
        title="No matching lines"
        description="No income or expense lines match your current filter and search criteria."
      />

      <!-- Full-Width Odoo 19 Profit & Loss Statement -->
      <div v-else class="wp-table-scroll pl-sheet">
        <v-table class="wp-table pl-table">
          <thead>
            <tr class="pl-head-period">
              <th scope="col" class="pl-col-name">
                <span v-if="activeRounding.note" class="wp-muted">{{ activeRounding.note }}</span>
              </th>
              <th v-if="showShare" scope="col" class="pl-col-share pl-period-box">Vertical mix</th>
              <th v-for="col in periodColumns" :key="col.key" scope="col" class="pl-col-val pl-period-box">
                {{ col.header }}
              </th>
              <th v-if="hasComparison" scope="col" class="pl-col-pct pl-period-box">%</th>
            </tr>
            <tr class="pl-head-sub">
              <th scope="col" class="pl-col-name">Account</th>
              <th v-if="showShare" scope="col" class="pl-col-share">% of Revenue</th>
              <th v-for="col in periodColumns" :key="`sub-${col.key}`" scope="col" class="pl-col-val">Balance</th>
              <th v-if="hasComparison" scope="col" class="pl-col-pct">Growth</th>
            </tr>
          </thead>
          <tbody>
            <tr
              v-for="row in treeRows"
              :key="row.key"
              :class="[
                `pl-row-${row.kind}`,
                { 'wp-clickable': row.foldable || Boolean(row.accountId) },
              ]"
              :tabindex="row.foldable || row.accountId ? 0 : undefined"
              :aria-expanded="row.foldable ? row.unfolded : undefined"
              @click="onRowActivate(row)"
              @keydown.enter.prevent="onRowActivate(row)"
              @keydown.space.prevent="row.foldable && toggleRow(row)"
            >
              <td class="pl-col-name" :style="{ paddingLeft: `${12 + row.level * 20}px` }">
                <div class="pl-name-wrap">
                  <v-icon
                    v-if="row.foldable"
                    :icon="row.unfolded ? 'mdi-menu-down' : 'mdi-menu-right'"
                    size="18"
                    class="pl-caret"
                    aria-hidden="true"
                  />
                  <span v-else-if="row.kind !== 'major_total'" class="pl-caret-spacer" aria-hidden="true" />

                  <span v-if="row.code" class="wp-code mr-1">{{ row.code }}</span>
                  <span class="pl-label">{{ row.label }}</span>

                  <template v-if="row.accountId">
                    <button type="button" class="pl-drill-pill" @click.stop="openAccount(row)">
                      General Ledger
                    </button>
                    <v-menu location="bottom start">
                      <template #activator="{ props: dotProps }">
                        <v-btn
                          v-bind="dotProps"
                          icon="mdi-dots-vertical"
                          variant="text"
                          size="x-small"
                          class="pl-row-menu"
                          :aria-label="`Actions for ${row.label}`"
                          @click.stop
                        />
                      </template>
                      <v-card class="pl-menu-card" min-width="160">
                        <v-list density="compact" class="py-1">
                          <v-list-item @click="openAccount(row)">
                            <v-list-item-title>General Ledger</v-list-item-title>
                          </v-list-item>
                        </v-list>
                      </v-card>
                    </v-menu>
                  </template>
                </div>
              </td>

              <td v-if="showShare" class="wp-num pl-col-share">
                <div v-if="row.revenueSharePct !== null && row.amount !== null" class="pl-share-cell">
                  <span class="pl-share-txt">{{ row.revenueSharePct.toFixed(1) }}%</span>
                  <span class="pl-bar-track" aria-hidden="true">
                    <span
                      class="pl-bar-fill"
                      :class="{
                        'is-cost': !row.greenOnPositive,
                        'is-neg': row.amount < -0.004,
                      }"
                      :style="{ width: `${Math.min(100, Math.max(0, Math.abs(row.revenueSharePct)))}%` }"
                    />
                  </span>
                </div>
              </td>

              <td
                v-for="col in periodColumns"
                :key="`${row.key}-${col.key}`"
                class="wp-num pl-col-val"
                :class="{
                  'wp-negative': isNegative(col.pick(row)),
                  'is-zero': isZeroVal(col.pick(row)) && row.kind !== 'major_total' && row.kind !== 'total',
                }"
              >
                {{ fmtVal(col.pick(row)) }}
              </td>

              <td
                v-if="hasComparison"
                class="wp-num pl-col-pct"
                :class="{
                  'growth-pos': row.growth?.tone === 'positive',
                  'growth-neg': row.growth?.tone === 'negative',
                  'growth-muted': row.growth?.tone === 'muted',
                }"
              >
                {{ row.growth?.text ?? '' }}
              </td>
            </tr>
          </tbody>
        </v-table>
      </div>
    </template>
  </div>
</template>

<style scoped>
.pl-root,
.pl-sheet {
  width: 100%;
}

.pl-kpis .wp-stat {
  cursor: default;
}

.pl-kpis .wp-stat:hover {
  background: none;
}

.pl-stat-top {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
}

.pl-pill {
  display: inline-flex;
  align-items: center;
  padding: 1px 7px;
  border-radius: var(--erp-radius-sm);
  background: var(--erp-surface-raised);
  color: var(--erp-text-secondary);
  font-size: 11px;
  font-weight: 600;
  font-variant-numeric: tabular-nums;
}

.pl-pill.is-pos {
  background: var(--erp-status-success-bg);
  color: var(--erp-status-success);
}

.pl-pill.is-neg {
  background: var(--erp-status-error-bg);
  color: var(--erp-status-error);
}

.pl-table {
  --wp-min-width: 640px;
  --wp-th-bg: var(--erp-surface);
}

.pl-col-share {
  width: 170px;
}

.pl-col-val {
  width: 176px;
}

.pl-col-pct {
  width: 100px;
}

.pl-period-box {
  background-color: var(--erp-surface-raised) !important;
  border-left: 1px solid var(--erp-border);
  color: var(--erp-text-primary) !important;
}

.pl-head-sub th {
  border-top: 1px solid var(--erp-divider);
  border-bottom: 1px solid var(--erp-border) !important;
}

.pl-name-wrap {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  min-width: 0;
}

.pl-caret {
  margin-left: -4px;
  color: var(--erp-text-secondary);
  flex-shrink: 0;
}

.pl-caret-spacer {
  display: inline-block;
  width: 14px;
  flex-shrink: 0;
}

.pl-drill-pill {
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
  transition: opacity 0.12s ease, background-color 0.12s ease;
}

.pl-drill-pill:hover {
  background: var(--erp-primary-soft);
}

.pl-row-menu {
  opacity: 0;
  transition: opacity 0.12s ease;
}

tr:hover .pl-drill-pill,
tr:focus-within .pl-drill-pill,
tr:hover .pl-row-menu,
tr:focus-within .pl-row-menu {
  opacity: 1;
}

.pl-menu-card {
  border: 1px solid var(--erp-border);
  box-shadow: var(--erp-shadow-md);
}

.pl-share-cell {
  display: flex;
  align-items: center;
  gap: 8px;
}

.pl-share-txt {
  min-width: 46px;
  font-size: 12px;
  color: var(--erp-text-secondary);
}

.pl-bar-track {
  flex: 1 1 72px;
  max-width: 84px;
  height: 4px;
  border-radius: 2px;
  background: var(--erp-divider);
  overflow: hidden;
}

.pl-bar-fill {
  display: block;
  height: 100%;
  border-radius: 2px;
  background: var(--erp-action);
}

.pl-bar-fill.is-cost {
  background: var(--erp-status-warning);
}

.pl-bar-fill.is-neg {
  background: var(--erp-status-error);
}

.pl-row-group td {
  font-weight: 600;
  color: var(--erp-text-primary);
}

.pl-row-account td {
  font-weight: 400;
  color: var(--erp-text-primary);
}

.pl-row-total td {
  font-weight: 600;
  border-top: 1px solid var(--erp-border) !important;
}

.pl-row-major_total td {
  font-weight: 700;
  background-color: var(--erp-surface-raised);
  border-top: 1.5px solid var(--erp-border-strong) !important;
}

.is-zero {
  color: var(--erp-text-muted) !important;
  font-weight: 400 !important;
}

.growth-pos {
  color: var(--erp-status-success) !important;
  font-weight: 600;
}

.growth-neg {
  color: var(--erp-status-error) !important;
  font-weight: 600;
}

.growth-muted {
  color: var(--erp-text-muted) !important;
}
</style>
