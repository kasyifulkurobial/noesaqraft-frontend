<script setup lang="ts">
import { computed, onMounted, ref, watch } from 'vue';
import { useRoute } from 'vue-router';
import {
  buildBalanceSheetTree,
  formatBalanceSheetAmount,
  roundingUnitLabel,
  type BalanceSheetDto,
  type BalanceSheetPeriodOrder,
  type BalanceSheetRounding,
  type BalanceSheetTreeRow,
  type BalanceSheetVariant,
  type FinancialJournalDto,
} from '@nusa-erp/core-manifest';
import LoadingState from '@/components/common/LoadingState.vue';
import { useRequest } from '@/composables/useRequest';
import { useRouteTab } from '@/composables/useRouteTab';
import { accountingApi } from '@/features/accounting/api/accounting.service';
import { useAccountingNavigation } from '@/features/accounting/composables/useAccountingNavigation';
import { todayIso } from '@/features/accounting/accounting.meta';
import { invoicingApi } from '@/features/invoicing/api/invoicing.service';

type DateMode = 'today' | 'month' | 'quarter' | 'year' | 'custom';
type ComparisonMode = 'none' | 'previous_period' | 'same_last_year' | 'custom';

const route = useRoute();
const nav = useAccountingNavigation();
const openRoute = useRouteTab();
const inInvoicing = computed(() => route.path.startsWith('/invoicing'));

const nowParts = () => {
  const [y, m, d] = todayIso().split('-').map(Number);
  return { year: y!, month: (m ?? 1) - 1, day: d ?? 1 };
};

const init = nowParts();
const dateMode = ref<DateMode>('today');
const selYear = ref(init.year);
const selMonth = ref(init.month); // 0..11
const selQuarter = ref(Math.floor(init.month / 3)); // 0..3
const selQuarterYear = ref(init.year);
const selEndYear = ref(init.year);
const customDate = ref(todayIso());

const comparisonMode = ref<ComparisonMode>('none');
const customCompareDate = ref(todayIso());
const periodOrder = ref<BalanceSheetPeriodOrder>('descending');

const journals = ref<FinancialJournalDto[]>([]);
const selectedJournalIds = ref<string[]>([]);

const variant = ref<BalanceSheetVariant>('us');
const rounding = ref<BalanceSheetRounding>('decimals');
const unfoldAll = ref(false);
const hideZero = ref(false);
const horizontalSplit = ref(false);
const unfoldedKeys = ref<string[]>([]);

const pad2 = (n: number) => String(n).padStart(2, '0');
const isoOfUtc = (d: Date) => `${d.getUTCFullYear()}-${pad2(d.getUTCMonth() + 1)}-${pad2(d.getUTCDate())}`;
const endOfMonthIso = (year: number, month0: number) => isoOfUtc(new Date(Date.UTC(year, month0 + 1, 0)));
const endOfQuarterIso = (year: number, q0: number) => endOfMonthIso(year, q0 * 3 + 2);
const endOfYearIso = (year: number) => `${year}-12-31`;

const asOf = computed(() => {
  if (dateMode.value === 'today') return todayIso();
  if (dateMode.value === 'month') return endOfMonthIso(selYear.value, selMonth.value);
  if (dateMode.value === 'quarter') return endOfQuarterIso(selQuarterYear.value, selQuarter.value);
  if (dateMode.value === 'year') return endOfYearIso(selEndYear.value);
  return customDate.value || todayIso();
});

/** Mirrors Odoo 19 `_get_shifted_dates_period` & `_get_dates_previous_year` for single-date Balance Sheet. */
const compareAsOf = computed<string | undefined>(() => {
  if (comparisonMode.value === 'none') return undefined;
  if (comparisonMode.value === 'custom') return customCompareDate.value || undefined;
  const [y, m, d] = asOf.value.split('-').map(Number);
  const year = y!;
  const month0 = (m ?? 1) - 1;
  const day = d ?? 1;

  if (comparisonMode.value === 'same_last_year') {
    if (dateMode.value === 'month' || dateMode.value === 'quarter' || dateMode.value === 'year') {
      return endOfMonthIso(year - 1, month0);
    }
    const maxDay = new Date(Date.UTC(year - 1, month0 + 1, 0)).getUTCDate();
    return `${year - 1}-${pad2(month0 + 1)}-${pad2(Math.min(day, maxDay))}`;
  }

  // previous_period
  if (dateMode.value === 'month' || dateMode.value === 'custom') return endOfMonthIso(year, month0 - 1);
  if (dateMode.value === 'quarter') return endOfMonthIso(year, Math.floor(month0 / 3) * 3 - 1);
  return endOfYearIso(year - 1); // 'year' and 'today' shift to previous fiscal year end
});

function stepPeriod(kind: 'month' | 'quarter' | 'year', delta: -1 | 1) {
  if (kind === 'month') {
    const d = new Date(Date.UTC(selYear.value, selMonth.value + delta, 1));
    selYear.value = d.getUTCFullYear();
    selMonth.value = d.getUTCMonth();
    dateMode.value = 'month';
  } else if (kind === 'quarter') {
    const total = selQuarterYear.value * 4 + selQuarter.value + delta;
    selQuarterYear.value = Math.floor(total / 4);
    selQuarter.value = ((total % 4) + 4) % 4;
    dateMode.value = 'quarter';
  } else {
    selEndYear.value += delta;
    dateMode.value = 'year';
  }
}

const MONTH_NAMES = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
const QUARTER_NAMES = ['Jan - Mar', 'Apr - Jun', 'Jul - Sep', 'Oct - Dec'];
const monthDisplay = computed(() => `${MONTH_NAMES[selMonth.value]} ${selYear.value}`);
const quarterDisplay = computed(() => `${QUARTER_NAMES[selQuarter.value]} ${selQuarterYear.value}`);

const fmtShortDate = (iso: string) => {
  const [y, m, d] = iso.slice(0, 10).split('-');
  return `${m}/${d}/${y}`;
};

const dateButtonLabel = computed(() => `As of ${fmtShortDate(asOf.value)}`);
const comparisonButtonLabel = computed(() => {
  if (comparisonMode.value === 'previous_period') return 'Comparison: Previous Period';
  if (comparisonMode.value === 'same_last_year') return 'Comparison: Previous Year';
  if (comparisonMode.value === 'custom' && compareAsOf.value) return `Comparison: As of ${fmtShortDate(compareAsOf.value)}`;
  return 'Comparison';
});
const journalButtonLabel = computed(() => {
  if (!selectedJournalIds.value.length || selectedJournalIds.value.length === journals.value.length) return 'All Journals';
  const picked = journals.value.filter((j) => selectedJournalIds.value.includes(j.id)).map((j) => j.code);
  return picked.length <= 3 ? picked.join(', ') : `${picked.length} Journals`;
});
const optionsButtonLabel = computed(() => {
  const active: string[] = [];
  if (unfoldAll.value) active.push('Unfold All');
  if (hideZero.value) active.push('Hide 0');
  if (horizontalSplit.value) active.push('Split');
  return active.length ? `Options: ${active.join(', ')}` : 'Options';
});
const variantButtonLabel = computed(() => (variant.value === 'us' ? 'Report: Balance Sheet (US)' : 'Report: Balance Sheet'));

const req = useRequest(() =>
  accountingApi.getBalanceSheet(asOf.value, {
    compareAsOf: compareAsOf.value,
    journalIds: selectedJournalIds.value.length ? selectedJournalIds.value : undefined,
  }),
);
const data = computed(() => req.data.value as BalanceSheetDto | null);

const currencySymbol = computed(() => data.value?.currencySymbol || 'Rp');
const roundingOptions = computed(() =>
  (['decimals', 'units', 'thousands', 'millions'] as BalanceSheetRounding[]).map((r) => ({
    value: r,
    ...roundingUnitLabel(currencySymbol.value, r),
  })),
);
const activeRounding = computed(() => roundingUnitLabel(currencySymbol.value, rounding.value));

onMounted(async () => {
  try {
    journals.value = (await invoicingApi.getJournals()).filter((j) => j.isActive);
  } catch {
    journals.value = [];
  }
});

watch([asOf, compareAsOf, selectedJournalIds], () => void req.run(), { immediate: true, deep: true });
watch(variant, () => {
  unfoldedKeys.value = [];
});

function toggleJournal(id: string) {
  const idx = selectedJournalIds.value.indexOf(id);
  if (idx >= 0) selectedJournalIds.value.splice(idx, 1);
  else selectedJournalIds.value.push(id);
}

function toggleUnfoldAll() {
  unfoldAll.value = !unfoldAll.value;
  if (!unfoldAll.value) unfoldedKeys.value = [];
}

function toggleRow(row: BalanceSheetTreeRow) {
  if (!row.foldable) return;
  if (unfoldAll.value) {
    // Switching one row off exits global unfoldAll while keeping all other foldable groups open
    const allFoldable = treeRows.value.filter((r) => r.foldable && r.key !== row.key).map((r) => r.key);
    unfoldAll.value = false;
    unfoldedKeys.value = allFoldable;
    return;
  }
  const idx = unfoldedKeys.value.indexOf(row.key);
  if (idx >= 0) unfoldedKeys.value.splice(idx, 1);
  else unfoldedKeys.value.push(row.key);
}

const treeRows = computed(() =>
  data.value
    ? buildBalanceSheetTree(data.value, {
        variant: variant.value,
        unfoldAll: unfoldAll.value,
        hideZero: hideZero.value,
        unfolded: unfoldedKeys.value,
      })
    : [],
);

const splitPanels = computed(() =>
  horizontalSplit.value
    ? [
        { key: 'left', rows: treeRows.value.filter((r) => r.side === 'left') },
        { key: 'right', rows: treeRows.value.filter((r) => r.side === 'right') },
      ]
    : [{ key: 'all', rows: treeRows.value }],
);

const hasComparison = computed(() => Boolean(data.value?.compareAsOf));

const periodColumns = computed(() => {
  if (!data.value) return [];
  const main = {
    key: 'main',
    date: data.value.asOf,
    header: `As of ${fmtShortDate(data.value.asOf)}`,
    pick: (r: BalanceSheetTreeRow) => r.amount,
  };
  if (!data.value.compareAsOf) return [main];
  const cmp = {
    key: 'cmp',
    date: data.value.compareAsOf,
    header: `As of ${fmtShortDate(data.value.compareAsOf)}`,
    pick: (r: BalanceSheetTreeRow) => r.compareAmount,
  };
  return [main, cmp].sort((a, b) =>
    periodOrder.value === 'ascending' ? a.date.localeCompare(b.date) : b.date.localeCompare(a.date),
  );
});

const fmtVal = (v: number | null | undefined) => (v === null || v === undefined ? '' : formatBalanceSheetAmount(v, rounding.value));
const isNegative = (v: number | null | undefined) => v !== null && v !== undefined && v < -0.004;
const isZeroVal = (v: number | null | undefined) => v !== null && v !== undefined && Math.abs(v) < 0.005;

function openAccount(row: BalanceSheetTreeRow) {
  if (row.accountId) {
    nav.openLedger(row.accountId, row.code ?? row.label, {
      dateTo: asOf.value,
      journalIds: selectedJournalIds.value.length ? selectedJournalIds.value.join(',') : undefined,
    });
    return;
  }
  if (row.drillReport === 'profit-loss') {
    const fyStart = `${asOf.value.slice(0, 4)}-01-01`;
    const target = inInvoicing.value ? '/invoicing/reports/profit-loss' : '/accounting/reports/profit-loss';
    void openRoute(`${target}?dateFrom=${fyStart}&dateTo=${asOf.value}`, 'Profit and Loss');
  }
}

function onRowActivate(row: BalanceSheetTreeRow) {
  if (row.foldable) toggleRow(row);
  else if (row.accountId || row.drillReport) openAccount(row);
}

function openUnpostedEntries() {
  if (inInvoicing.value) void openRoute('/invoicing/customer-invoices?status=DRAFT', 'Draft Invoices');
  else nav.open('/accounting/entries?status=DRAFT', 'Journal Entries', 'mdi-notebook-edit-outline', 'entries');
}

function exportFile(format: 'pdf' | 'xlsx') {
  const url = accountingApi.balanceSheetExportUrl({
    format,
    asOf: asOf.value,
    compareAsOf: compareAsOf.value,
    journalIds: selectedJournalIds.value.length ? selectedJournalIds.value : undefined,
    variant: variant.value,
    periodOrder: periodOrder.value,
    rounding: rounding.value,
    unfoldAll: unfoldAll.value,
    hideZero: hideZero.value,
    unfolded: unfoldedKeys.value,
  });
  window.open(url, '_blank', 'noopener');
}
</script>

<template>
  <div class="bs-root">
    <!-- Odoo 19 Control Bar: PDF / XLSX on the left, report filters on the right -->
    <section class="bs-control-bar mb-4" aria-label="Balance Sheet controls">
      <div class="bs-actions">
        <v-btn color="primary" variant="flat" prepend-icon="mdi-file-pdf-box" :disabled="!data" @click="exportFile('pdf')">
          PDF
        </v-btn>
        <v-btn variant="outlined" prepend-icon="mdi-file-excel-outline" :disabled="!data" @click="exportFile('xlsx')">
          XLSX
        </v-btn>
      </div>

      <div class="bs-filters">
        <!-- 1. Date Filter (As of ...) -->
        <v-menu :close-on-content-click="false" location="bottom start">
          <template #activator="{ props: menuProps }">
            <v-btn v-bind="menuProps" variant="outlined" prepend-icon="mdi-calendar-outline" append-icon="mdi-menu-down">
              {{ dateButtonLabel }}
            </v-btn>
          </template>
          <v-card class="bs-menu-card" min-width="320">
            <v-list density="compact" class="py-1">
              <v-list-item :active="dateMode === 'today'" @click="dateMode = 'today'">
                <template #prepend>
                  <v-icon :icon="dateMode === 'today' ? 'mdi-check' : ''" size="16" class="mr-2" />
                </template>
                <v-list-item-title>Today</v-list-item-title>
              </v-list-item>

              <v-list-item :active="dateMode === 'month'" @click="dateMode = 'month'">
                <template #prepend>
                  <v-icon :icon="dateMode === 'month' ? 'mdi-check' : ''" size="16" class="mr-2" />
                </template>
                <div class="bs-period-row">
                  <span>End of Month</span>
                  <div class="bs-stepper" @click.stop>
                    <v-btn icon="mdi-chevron-left" variant="text" size="x-small" aria-label="Previous month" @click="stepPeriod('month', -1)" />
                    <span class="bs-step-val" @click="dateMode = 'month'">{{ monthDisplay }}</span>
                    <v-btn icon="mdi-chevron-right" variant="text" size="x-small" aria-label="Next month" @click="stepPeriod('month', 1)" />
                  </div>
                </div>
              </v-list-item>

              <v-list-item :active="dateMode === 'quarter'" @click="dateMode = 'quarter'">
                <template #prepend>
                  <v-icon :icon="dateMode === 'quarter' ? 'mdi-check' : ''" size="16" class="mr-2" />
                </template>
                <div class="bs-period-row">
                  <span>End of Quarter</span>
                  <div class="bs-stepper" @click.stop>
                    <v-btn icon="mdi-chevron-left" variant="text" size="x-small" aria-label="Previous quarter" @click="stepPeriod('quarter', -1)" />
                    <span class="bs-step-val" @click="dateMode = 'quarter'">{{ quarterDisplay }}</span>
                    <v-btn icon="mdi-chevron-right" variant="text" size="x-small" aria-label="Next quarter" @click="stepPeriod('quarter', 1)" />
                  </div>
                </div>
              </v-list-item>

              <v-list-item :active="dateMode === 'year'" @click="dateMode = 'year'">
                <template #prepend>
                  <v-icon :icon="dateMode === 'year' ? 'mdi-check' : ''" size="16" class="mr-2" />
                </template>
                <div class="bs-period-row">
                  <span>End of Year</span>
                  <div class="bs-stepper" @click.stop>
                    <v-btn icon="mdi-chevron-left" variant="text" size="x-small" aria-label="Previous year" @click="stepPeriod('year', -1)" />
                    <span class="bs-step-val" @click="dateMode = 'year'">{{ selEndYear }}</span>
                    <v-btn icon="mdi-chevron-right" variant="text" size="x-small" aria-label="Next year" @click="stepPeriod('year', 1)" />
                  </div>
                </div>
              </v-list-item>

              <v-divider class="my-1" />

              <v-list-item :active="dateMode === 'custom'" @click="dateMode = 'custom'">
                <template #prepend>
                  <v-icon :icon="dateMode === 'custom' ? 'mdi-check' : ''" size="16" class="mr-2" />
                </template>
                <div class="bs-period-row">
                  <span>Specific Date</span>
                  <input
                    v-if="dateMode === 'custom'"
                    v-model="customDate"
                    type="date"
                    class="bs-date-input"
                    aria-label="Specific as-of date"
                    @click.stop
                  />
                </div>
              </v-list-item>
            </v-list>
          </v-card>
        </v-menu>

        <!-- 2. % Comparison Filter -->
        <v-menu :close-on-content-click="false" location="bottom start">
          <template #activator="{ props: menuProps }">
            <v-btn v-bind="menuProps" variant="outlined" prepend-icon="mdi-percent" append-icon="mdi-menu-down">
              {{ comparisonButtonLabel }}
            </v-btn>
          </template>
          <v-card class="bs-menu-card" min-width="280">
            <v-list density="compact" class="py-1">
              <v-list-item
                v-for="opt in [
                  { id: 'none', label: 'No Comparison' },
                  { id: 'previous_period', label: 'Previous Period' },
                  { id: 'same_last_year', label: 'Same Period Last Year' },
                  { id: 'custom', label: 'Specific Date' },
                ] as const"
                :key="opt.id"
                :active="comparisonMode === opt.id"
                @click="comparisonMode = opt.id"
              >
                <template #prepend>
                  <v-icon :icon="comparisonMode === opt.id ? 'mdi-check' : ''" size="16" class="mr-2" />
                </template>
                <div class="bs-period-row">
                  <span>{{ opt.label }}</span>
                  <input
                    v-if="opt.id === 'custom' && comparisonMode === 'custom'"
                    v-model="customCompareDate"
                    type="date"
                    class="bs-date-input"
                    aria-label="Comparison date"
                    @click.stop
                  />
                </div>
              </v-list-item>

              <v-divider class="my-1" />

              <div class="bs-order-row px-4 py-2">
                <span class="wp-muted">Period order</span>
                <select v-model="periodOrder" class="bs-order-select" aria-label="Period order">
                  <option value="descending">Descending</option>
                  <option value="ascending">Ascending</option>
                </select>
              </div>
            </v-list>
          </v-card>
        </v-menu>

        <!-- 3. All Journals Filter -->
        <v-menu :close-on-content-click="false" location="bottom start">
          <template #activator="{ props: menuProps }">
            <v-btn v-bind="menuProps" variant="outlined" prepend-icon="mdi-book-open-page-variant-outline" append-icon="mdi-menu-down" :disabled="!journals.length">
              {{ journalButtonLabel }}
            </v-btn>
          </template>
          <v-card class="bs-menu-card" min-width="250" max-height="360">
            <v-list density="compact" class="py-1">
              <v-list-item :active="selectedJournalIds.length === 0" @click="selectedJournalIds = []">
                <template #prepend>
                  <v-icon :icon="selectedJournalIds.length === 0 ? 'mdi-check' : ''" size="16" class="mr-2" />
                </template>
                <v-list-item-title>All Journals</v-list-item-title>
              </v-list-item>
              <v-divider v-if="journals.length" class="my-1" />
              <v-list-item
                v-for="j in journals"
                :key="j.id"
                :active="selectedJournalIds.includes(j.id)"
                @click="toggleJournal(j.id)"
              >
                <template #prepend>
                  <v-icon :icon="selectedJournalIds.includes(j.id) ? 'mdi-check' : ''" size="16" class="mr-2" />
                </template>
                <v-list-item-title>{{ j.name }} ({{ j.code }})</v-list-item-title>
              </v-list-item>
            </v-list>
          </v-card>
        </v-menu>

        <!-- 4. Options Filter -->
        <v-menu :close-on-content-click="false" location="bottom start">
          <template #activator="{ props: menuProps }">
            <v-btn v-bind="menuProps" variant="outlined" prepend-icon="mdi-tune-variant" append-icon="mdi-menu-down">
              {{ optionsButtonLabel }}
            </v-btn>
          </template>
          <v-card class="bs-menu-card" min-width="220">
            <v-list density="compact" class="py-1">
              <v-list-item :active="unfoldAll" @click="toggleUnfoldAll">
                <template #prepend>
                  <v-icon :icon="unfoldAll ? 'mdi-check' : ''" size="16" class="mr-2" />
                </template>
                <v-list-item-title>Unfold All</v-list-item-title>
              </v-list-item>
              <v-divider class="my-1" />
              <v-list-item :active="hideZero" @click="hideZero = !hideZero">
                <template #prepend>
                  <v-icon :icon="hideZero ? 'mdi-check' : ''" size="16" class="mr-2" />
                </template>
                <v-list-item-title>Hide lines at 0</v-list-item-title>
              </v-list-item>
              <v-list-item :active="horizontalSplit" @click="horizontalSplit = !horizontalSplit">
                <template #prepend>
                  <v-icon :icon="horizontalSplit ? 'mdi-check' : ''" size="16" class="mr-2" />
                </template>
                <v-list-item-title>Split Horizontally</v-list-item-title>
              </v-list-item>
            </v-list>
          </v-card>
        </v-menu>

        <!-- 5. Report Variant Filter -->
        <v-menu location="bottom start">
          <template #activator="{ props: menuProps }">
            <v-btn v-bind="menuProps" variant="outlined" prepend-icon="mdi-book-outline" append-icon="mdi-menu-down">
              {{ variantButtonLabel }}
            </v-btn>
          </template>
          <v-card class="bs-menu-card" min-width="210">
            <v-list density="compact" class="py-1">
              <v-list-item :active="variant === 'standard'" @click="variant = 'standard'">
                <template #prepend>
                  <v-icon :icon="variant === 'standard' ? 'mdi-check' : ''" size="16" class="mr-2" />
                </template>
                <v-list-item-title>Balance Sheet</v-list-item-title>
              </v-list-item>
              <v-list-item :active="variant === 'us'" @click="variant = 'us'">
                <template #prepend>
                  <v-icon :icon="variant === 'us' ? 'mdi-check' : ''" size="16" class="mr-2" />
                </template>
                <v-list-item-title>Balance Sheet (US)</v-list-item-title>
              </v-list-item>
            </v-list>
          </v-card>
        </v-menu>

        <!-- 6. Rounding Unit Filter (In .Rp / In Rp / In KRp / In MRp) -->
        <v-menu location="bottom end">
          <template #activator="{ props: menuProps }">
            <v-btn v-bind="menuProps" variant="outlined" append-icon="mdi-menu-down">
              {{ activeRounding.short }}
            </v-btn>
          </template>
          <v-card class="bs-menu-card" min-width="150">
            <v-list density="compact" class="py-1">
              <v-list-item
                v-for="r in roundingOptions"
                :key="r.value"
                :active="rounding === r.value"
                @click="rounding = r.value"
              >
                <template #prepend>
                  <v-icon :icon="rounding === r.value ? 'mdi-check' : ''" size="16" class="mr-2" />
                </template>
                <v-list-item-title>{{ r.short }}</v-list-item-title>
              </v-list-item>
            </v-list>
          </v-card>
        </v-menu>
      </div>
    </section>

    <!-- Odoo 19 Unposted Entries Warning Banner -->
    <v-alert
      v-if="data && (data.unpostedEntriesCount ?? 0) > 0"
      type="info"
      variant="tonal"
      density="compact"
      class="mb-4"
    >
      There are
      <v-btn variant="text" class="link-btn" @click="openUnpostedEntries">unposted Journal Entries</v-btn>
      prior or included in this period.
    </v-alert>

    <v-alert v-if="req.error.value" type="error" variant="tonal" density="compact" class="mb-4">
      {{ req.error.value }}
    </v-alert>

    <v-alert v-if="data && !data.isBalanced" type="error" variant="tonal" density="compact" class="mb-4">
      The Balance Sheet is not balanced (difference {{ fmtVal(Number(data.difference)) }}). Contact the system administrator.
    </v-alert>

    <LoadingState v-if="req.loading.value && !data" :rows="8" :columns="2" />

    <!-- Odoo 19 Report Sheet (centered vertical sheet, or side-by-side when Split Horizontally is enabled) -->
    <div
      v-else-if="data"
      class="bs-sheet-wrap"
      :class="{ 'is-split': horizontalSplit, 'has-compare': hasComparison }"
    >
      <div v-for="panel in splitPanels" :key="panel.key" class="wp-table-scroll bs-paper">
        <v-table class="wp-table bs-table">
          <thead>
            <tr class="bs-head-period">
              <th scope="col" class="bs-col-name">
                <span v-if="activeRounding.note" class="wp-muted">{{ activeRounding.note }}</span>
              </th>
              <th v-for="col in periodColumns" :key="col.key" scope="col" class="bs-col-val bs-period-box">
                {{ col.header }}
              </th>
              <th v-if="hasComparison" scope="col" class="bs-col-pct bs-period-box">%</th>
            </tr>
            <tr class="bs-head-sub">
              <th scope="col" class="bs-col-name">Account</th>
              <th v-for="col in periodColumns" :key="`sub-${col.key}`" scope="col" class="bs-col-val">Balance</th>
              <th v-if="hasComparison" scope="col" class="bs-col-pct">Growth</th>
            </tr>
          </thead>
          <tbody>
            <tr
              v-for="row in panel.rows"
              :key="row.key"
              :class="[
                `bs-row-${row.kind}`,
                { 'wp-clickable': row.foldable || Boolean(row.accountId) || Boolean(row.drillReport) },
              ]"
              :tabindex="row.foldable || row.accountId || row.drillReport ? 0 : undefined"
              :aria-expanded="row.foldable ? row.unfolded : undefined"
              @click="onRowActivate(row)"
              @keydown.enter.prevent="onRowActivate(row)"
              @keydown.space.prevent="row.foldable && toggleRow(row)"
            >
              <td class="bs-col-name" :style="{ paddingLeft: `${12 + row.level * 18}px` }">
                <div class="bs-name-wrap">
                  <v-icon
                    v-if="row.foldable"
                    :icon="row.unfolded ? 'mdi-menu-down' : 'mdi-menu-right'"
                    size="18"
                    class="bs-caret"
                    aria-hidden="true"
                  />
                  <span v-else-if="row.kind !== 'banner' && row.kind !== 'subbanner'" class="bs-caret-spacer" aria-hidden="true" />

                  <span v-if="row.code" class="wp-code mr-1">{{ row.code }}</span>
                  <span class="bs-label">{{ row.label }}</span>

                  <v-menu v-if="row.accountId || row.drillReport" location="bottom start">
                    <template #activator="{ props: dotProps }">
                      <v-btn
                        v-bind="dotProps"
                        icon="mdi-dots-vertical"
                        variant="text"
                        size="x-small"
                        class="bs-row-menu"
                        :aria-label="`Actions for ${row.label}`"
                        @click.stop
                      />
                    </template>
                    <v-card class="bs-menu-card" min-width="160">
                      <v-list density="compact" class="py-1">
                        <v-list-item @click="openAccount(row)">
                          <v-list-item-title>
                            {{ row.drillReport === 'profit-loss' ? 'Profit and Loss' : 'General Ledger' }}
                          </v-list-item-title>
                        </v-list-item>
                      </v-list>
                    </v-card>
                  </v-menu>
                </div>
              </td>

              <td
                v-for="col in periodColumns"
                :key="`${row.key}-${col.key}`"
                class="wp-num bs-col-val"
                :class="{
                  'wp-negative': isNegative(col.pick(row)),
                  'is-zero': isZeroVal(col.pick(row)) && row.kind !== 'major_total' && row.kind !== 'total',
                }"
              >
                {{ fmtVal(col.pick(row)) }}
              </td>

              <td
                v-if="hasComparison"
                class="wp-num bs-col-pct"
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
    </div>
  </div>
</template>

<style scoped>
.bs-control-bar {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 10px 16px;
}

.bs-actions,
.bs-filters {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 8px;
}

.bs-menu-card {
  border: 1px solid var(--erp-border);
  box-shadow: var(--erp-shadow-md);
}

.bs-period-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  width: 100%;
  font-size: 13px;
}

.bs-stepper {
  display: inline-flex;
  align-items: center;
  gap: 2px;
}

.bs-step-val {
  min-width: 112px;
  font-size: 12px;
  font-weight: 600;
  color: var(--erp-text-secondary);
  text-align: center;
}

.bs-date-input,
.bs-order-select {
  height: 30px;
  padding: 0 8px;
  border: 1px solid var(--erp-border-strong);
  border-radius: var(--erp-radius-sm);
  background: var(--erp-surface);
  color: var(--erp-text-primary);
  font: inherit;
  font-size: 12px;
}

.bs-order-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
}

.bs-sheet-wrap {
  width: 100%;
}

.bs-sheet-wrap.is-split {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(440px, 1fr));
  gap: 16px;
  align-items: start;
}

.bs-table {
  --wp-min-width: 520px;
  --wp-th-bg: var(--erp-surface);
}

.bs-col-val {
  width: 156px;
}

.bs-col-pct {
  width: 92px;
}

.bs-period-box {
  background-color: var(--erp-surface-raised) !important;
  border-left: 1px solid var(--erp-border);
  color: var(--erp-text-primary) !important;
}

.bs-head-sub th {
  border-top: 1px solid var(--erp-divider);
  border-bottom: 1px solid var(--erp-border) !important;
}

.bs-name-wrap {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  min-width: 0;
}

.bs-caret {
  margin-left: -4px;
  color: var(--erp-text-secondary);
  flex-shrink: 0;
}

.bs-caret-spacer {
  display: inline-block;
  width: 14px;
  flex-shrink: 0;
}

.bs-row-menu {
  opacity: 0;
  transition: opacity 0.12s ease;
}

tr:hover .bs-row-menu,
tr:focus-within .bs-row-menu {
  opacity: 1;
}

/* Hierarchy row weights & backgrounds matching Odoo 19 account_reports */
.bs-row-banner td {
  background-color: var(--erp-surface-raised);
  font-size: 14px;
  font-weight: 700;
  color: var(--erp-text-primary);
  border-top: 1px solid var(--erp-border) !important;
}

.bs-row-subbanner td {
  background-color: var(--erp-background);
  font-weight: 700;
  color: var(--erp-text-primary);
  border-top: 1px solid var(--erp-border) !important;
}

.bs-row-group td {
  font-weight: 600;
  color: var(--erp-text-primary);
}

.bs-row-account td,
.bs-row-leaf td {
  font-weight: 400;
  color: var(--erp-text-primary);
}

.bs-row-total td {
  font-weight: 600;
  border-top: 1px solid var(--erp-border) !important;
}

.bs-row-major_total td {
  font-weight: 700;
  background-color: var(--erp-background);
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

@media (max-width: 600px) {
  .bs-sheet-wrap.is-split {
    grid-template-columns: 1fr;
  }
}
</style>
