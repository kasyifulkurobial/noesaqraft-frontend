<script setup lang="ts">
import { computed, ref, watch } from 'vue';
import { useRoute } from 'vue-router';
import {
  roundingUnitLabel,
  type BalanceSheetPeriodOrder,
  type BalanceSheetRounding,
  type FinancialJournalDto,
} from '@nusa-erp/core-manifest';
import { useRouteTab } from '@/composables/useRouteTab';
import { useAccountingNavigation } from '@/features/accounting/composables/useAccountingNavigation';
import { todayIso } from '@/features/accounting/accounting.meta';

export type RangePresetMode = 'month' | 'quarter' | 'year' | 'custom';
export type RangeComparisonMode = 'none' | 'previous_period' | 'same_last_year' | 'custom';

export interface ReportOptionToggle {
  key: string;
  label: string;
  active: boolean;
  dividerBefore?: boolean;
}

export interface ReportVariantChoice {
  value: string;
  label: string;
}

const props = withDefaults(
  defineProps<{
    dateFrom: string;
    dateTo: string;
    defaultPreset?: RangePresetMode;
    search?: string;
    searchPlaceholder?: string;
    showSearch?: boolean;
    showComparison?: boolean;
    showPeriodOrder?: boolean;
    compareFrom?: string;
    compareTo?: string;
    periodOrder?: BalanceSheetPeriodOrder;
    journals?: FinancialJournalDto[];
    selectedJournalIds?: string[];
    allJournalsLabel?: string;
    options?: ReportOptionToggle[];
    variants?: ReportVariantChoice[];
    variant?: string;
    rounding?: BalanceSheetRounding;
    currencySymbol?: string;
    unpostedEntriesCount?: number;
    exportDisabled?: boolean;
    showCsvExport?: boolean;
  }>(),
  {
    defaultPreset: 'year',
    search: '',
    searchPlaceholder: 'Search account or code…',
    showSearch: true,
    showComparison: false,
    showPeriodOrder: true,
    compareFrom: undefined,
    compareTo: undefined,
    periodOrder: 'descending',
    journals: () => [],
    selectedJournalIds: () => [],
    allJournalsLabel: 'All Journals',
    options: () => [],
    variants: () => [],
    variant: undefined,
    rounding: 'decimals',
    currencySymbol: 'Rp',
    unpostedEntriesCount: 0,
    exportDisabled: false,
    showCsvExport: false,
  },
);

const emit = defineEmits<{
  'update:dateFrom': [value: string];
  'update:dateTo': [value: string];
  'update:search': [value: string];
  'update:compareFrom': [value: string | undefined];
  'update:compareTo': [value: string | undefined];
  'update:periodOrder': [value: BalanceSheetPeriodOrder];
  'update:selectedJournalIds': [value: string[]];
  'update:variant': [value: string];
  'update:rounding': [value: BalanceSheetRounding];
  'toggle-option': [key: string];
  export: [format: 'pdf' | 'xlsx' | 'csv'];
}>();

const route = useRoute();
const nav = useAccountingNavigation();
const openRoute = useRouteTab();
const inInvoicing = computed(() => route.path.startsWith('/invoicing'));

const pad2 = (n: number) => String(n).padStart(2, '0');
const isoOfUtc = (d: Date) => `${d.getUTCFullYear()}-${pad2(d.getUTCMonth() + 1)}-${pad2(d.getUTCDate())}`;
const startOfMonthIso = (year: number, month0: number) => `${year}-${pad2(month0 + 1)}-01`;
const endOfMonthIso = (year: number, month0: number) => isoOfUtc(new Date(Date.UTC(year, month0 + 1, 0)));

const MONTH_NAMES = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
const SHORT_MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const QUARTER_NAMES = ['Jan – Mar', 'Apr – Jun', 'Jul – Sep', 'Oct – Dec'];

function inferInitialPreset(from: string, to: string, fallback: RangePresetMode) {
  const [fy, fm, fd] = (from || todayIso()).split('-').map(Number);
  const [ty, tm, td] = (to || todayIso()).split('-').map(Number);
  const year = ty || fy || new Date().getUTCFullYear();
  const month0 = (tm || 1) - 1;
  if (fy === ty && fm === 1 && fd === 1 && tm === 12 && td === 31) {
    return { mode: 'year' as RangePresetMode, year, month0, q0: Math.floor(month0 / 3) };
  }
  if (fy === ty && fm === tm && fd === 1 && to === endOfMonthIso(year, month0)) {
    return { mode: 'month' as RangePresetMode, year, month0, q0: Math.floor(month0 / 3) };
  }
  if (fy === ty && fd === 1 && ((fm === 1 && tm === 3) || (fm === 4 && tm === 6) || (fm === 7 && tm === 9) || (fm === 10 && tm === 12)) && to === endOfMonthIso(year, month0)) {
    return { mode: 'quarter' as RangePresetMode, year, month0, q0: Math.floor(month0 / 3) };
  }
  // When opened with default year-to-today or custom query params, honour defaultPreset unless explicit custom dates were passed
  if (from && to && (route.query.dateFrom || route.query.dateTo)) {
    return { mode: 'custom' as RangePresetMode, year, month0, q0: Math.floor(month0 / 3) };
  }
  return { mode: fallback, year, month0, q0: Math.floor(month0 / 3) };
}

const init = inferInitialPreset(props.dateFrom, props.dateTo, props.defaultPreset);
const mode = ref<RangePresetMode>(init.mode);
const selMonthYear = ref(init.year);
const selMonth = ref(init.month0);
const selQuarterYear = ref(init.year);
const selQuarter = ref(init.q0);
const selYear = ref(init.year);
const customFrom = ref(props.dateFrom || `${init.year}-01-01`);
const customTo = ref(props.dateTo || todayIso());

const comparisonMode = ref<RangeComparisonMode>('none');
const customCmpFrom = ref(props.dateFrom || `${init.year - 1}-01-01`);
const customCmpTo = ref(props.dateTo || `${init.year - 1}-12-31`);

function computeRangeForMode(m: RangePresetMode): { from: string; to: string } {
  if (m === 'month') {
    return { from: startOfMonthIso(selMonthYear.value, selMonth.value), to: endOfMonthIso(selMonthYear.value, selMonth.value) };
  }
  if (m === 'quarter') {
    const startM = selQuarter.value * 3;
    return { from: startOfMonthIso(selQuarterYear.value, startM), to: endOfMonthIso(selQuarterYear.value, startM + 2) };
  }
  if (m === 'year') {
    return { from: `${selYear.value}-01-01`, to: `${selYear.value}-12-31` };
  }
  return { from: customFrom.value || props.dateFrom, to: customTo.value || props.dateTo };
}

function applyPreset(m: RangePresetMode) {
  mode.value = m;
  const next = computeRangeForMode(m);
  if (next.from !== props.dateFrom) emit('update:dateFrom', next.from);
  if (next.to !== props.dateTo) emit('update:dateTo', next.to);
}

// Sync initial preset dates on mount if not overridden by URL query params
if (!route.query.dateFrom && !route.query.dateTo) {
  applyPreset(mode.value);
}

function stepSubPreset(target: 'month' | 'quarter' | 'year', delta: -1 | 1) {
  if (target === 'month') {
    const d = new Date(Date.UTC(selMonthYear.value, selMonth.value + delta, 1));
    selMonthYear.value = d.getUTCFullYear();
    selMonth.value = d.getUTCMonth();
    applyPreset('month');
  } else if (target === 'quarter') {
    const total = selQuarterYear.value * 4 + selQuarter.value + delta;
    selQuarterYear.value = Math.floor(total / 4);
    selQuarter.value = ((total % 4) + 4) % 4;
    applyPreset('quarter');
  } else {
    selYear.value += delta;
    applyPreset('year');
  }
}

/** 1-click inline toolbar stepping: steps the currently active preset (or shifts custom range by its day span). */
function stepActivePeriod(delta: -1 | 1) {
  if (mode.value === 'month' || mode.value === 'quarter' || mode.value === 'year') {
    stepSubPreset(mode.value, delta);
    return;
  }
  const f = new Date(`${props.dateFrom}T00:00:00Z`);
  const t = new Date(`${props.dateTo}T00:00:00Z`);
  const span = Math.max(1, Math.round((t.getTime() - f.getTime()) / 864e5) + 1);
  f.setUTCDate(f.getUTCDate() + delta * span);
  t.setUTCDate(t.getUTCDate() + delta * span);
  customFrom.value = isoOfUtc(f);
  customTo.value = isoOfUtc(t);
  applyPreset('custom');
}

watch([customFrom, customTo], () => {
  if (mode.value === 'custom' && customFrom.value && customTo.value && customFrom.value <= customTo.value) {
    applyPreset('custom');
  }
});

/** Recomputes Odoo 19 comparison dates whenever primary period or comparison mode changes. */
watch(
  [() => props.dateFrom, () => props.dateTo, comparisonMode, customCmpFrom, customCmpTo, mode],
  () => {
    if (!props.showComparison || comparisonMode.value === 'none') {
      emit('update:compareFrom', undefined);
      emit('update:compareTo', undefined);
      return;
    }
    if (comparisonMode.value === 'custom') {
      emit('update:compareFrom', customCmpFrom.value || undefined);
      emit('update:compareTo', customCmpTo.value || undefined);
      return;
    }
    const [fy, fm, fd] = props.dateFrom.split('-').map(Number);
    const [ty, tm, td] = props.dateTo.split('-').map(Number);
    if (!fy || !ty) return;

    if (comparisonMode.value === 'same_last_year') {
      if (mode.value === 'month') {
        emit('update:compareFrom', startOfMonthIso(fy - 1, (fm ?? 1) - 1));
        emit('update:compareTo', endOfMonthIso(ty - 1, (tm ?? 1) - 1));
        return;
      }
      if (mode.value === 'quarter') {
        const startM = selQuarter.value * 3;
        emit('update:compareFrom', startOfMonthIso(selQuarterYear.value - 1, startM));
        emit('update:compareTo', endOfMonthIso(selQuarterYear.value - 1, startM + 2));
        return;
      }
      if (mode.value === 'year') {
        emit('update:compareFrom', `${selYear.value - 1}-01-01`);
        emit('update:compareTo', `${selYear.value - 1}-12-31`);
        return;
      }
      const maxFrom = new Date(Date.UTC(fy - 1, fm ?? 1, 0)).getUTCDate();
      const maxTo = new Date(Date.UTC(ty - 1, tm ?? 1, 0)).getUTCDate();
      emit('update:compareFrom', `${fy - 1}-${pad2(fm ?? 1)}-${pad2(Math.min(fd ?? 1, maxFrom))}`);
      emit('update:compareTo', `${ty - 1}-${pad2(tm ?? 1)}-${pad2(Math.min(td ?? 1, maxTo))}`);
      return;
    }

    // previous_period
    if (mode.value === 'month') {
      const d = new Date(Date.UTC(selMonthYear.value, selMonth.value - 1, 1));
      emit('update:compareFrom', startOfMonthIso(d.getUTCFullYear(), d.getUTCMonth()));
      emit('update:compareTo', endOfMonthIso(d.getUTCFullYear(), d.getUTCMonth()));
      return;
    }
    if (mode.value === 'quarter') {
      const total = selQuarterYear.value * 4 + selQuarter.value - 1;
      const qy = Math.floor(total / 4);
      const qq = ((total % 4) + 4) % 4;
      emit('update:compareFrom', startOfMonthIso(qy, qq * 3));
      emit('update:compareTo', endOfMonthIso(qy, qq * 3 + 2));
      return;
    }
    if (mode.value === 'year') {
      emit('update:compareFrom', `${selYear.value - 1}-01-01`);
      emit('update:compareTo', `${selYear.value - 1}-12-31`);
      return;
    }
    const f = new Date(`${props.dateFrom}T00:00:00Z`);
    const t = new Date(`${props.dateTo}T00:00:00Z`);
    const span = Math.max(1, Math.round((t.getTime() - f.getTime()) / 864e5) + 1);
    const prevTo = new Date(f.getTime() - 864e5);
    const prevFrom = new Date(prevTo.getTime() - (span - 1) * 864e5);
    emit('update:compareFrom', isoOfUtc(prevFrom));
    emit('update:compareTo', isoOfUtc(prevTo));
  },
  { immediate: true },
);

const fmtShortDate = (iso: string) => {
  const [y, m, d] = iso.slice(0, 10).split('-');
  return `${m}/${d}/${y}`;
};

const monthDisplay = computed(() => `${MONTH_NAMES[selMonth.value]} ${selMonthYear.value}`);
const quarterDisplay = computed(() => `${QUARTER_NAMES[selQuarter.value]} ${selQuarterYear.value}`);

const periodButtonLabel = computed(() => {
  if (mode.value === 'month') return `${SHORT_MONTHS[selMonth.value]} ${selMonthYear.value}`;
  if (mode.value === 'quarter') return `Q${selQuarter.value + 1} ${selQuarterYear.value}`;
  if (mode.value === 'year') return `${selYear.value}`;
  return `${fmtShortDate(props.dateFrom)} – ${fmtShortDate(props.dateTo)}`;
});

const comparisonButtonLabel = computed(() => {
  if (comparisonMode.value === 'previous_period') return 'Comparison: Previous Period';
  if (comparisonMode.value === 'same_last_year') return 'Comparison: Last Year';
  if (comparisonMode.value === 'custom' && props.compareFrom && props.compareTo) {
    return `Comparison: ${fmtShortDate(props.compareFrom)} – ${fmtShortDate(props.compareTo)}`;
  }
  return 'Comparison';
});

const journalButtonLabel = computed(() => {
  if (!props.selectedJournalIds.length || props.selectedJournalIds.length === props.journals.length) {
    return props.allJournalsLabel;
  }
  const picked = props.journals.filter((j) => props.selectedJournalIds.includes(j.id)).map((j) => j.code);
  return picked.length <= 3 ? picked.join(', ') : `${picked.length} Journals`;
});

const optionsButtonLabel = computed(() => {
  const active = props.options.filter((o) => o.active).map((o) => o.label);
  if (!active.length) return 'Options';
  return active.length <= 2 ? `Options: ${active.join(', ')}` : `Options (${active.length})`;
});

const activeVariantLabel = computed(() => {
  const found = props.variants.find((v) => v.value === props.variant);
  return found ? `Report: ${found.label}` : 'Report';
});

const roundingChoices = computed(() =>
  (['decimals', 'units', 'thousands', 'millions'] as BalanceSheetRounding[]).map((r) => ({
    value: r,
    ...roundingUnitLabel(props.currencySymbol || 'Rp', r),
  })),
);
const activeRounding = computed(() => roundingUnitLabel(props.currencySymbol || 'Rp', props.rounding));

function toggleJournal(id: string) {
  const next = props.selectedJournalIds.includes(id)
    ? props.selectedJournalIds.filter((x) => x !== id)
    : [...props.selectedJournalIds, id];
  emit('update:selectedJournalIds', next);
}

function openUnpostedEntries() {
  if (inInvoicing.value) void openRoute('/invoicing/customer-invoices?status=DRAFT', 'Draft Invoices');
  else nav.open('/accounting/entries?status=DRAFT', 'Journal Entries', 'mdi-notebook-edit-outline', 'entries');
}
</script>

<template>
  <div class="rrt-wrap">
    <section class="rrt-bar mb-3" aria-label="Report controls">
      <!-- Left: Export actions + inline instant search -->
      <div class="rrt-left">
        <v-btn
          color="primary"
          variant="flat"
          prepend-icon="mdi-file-pdf-box"
          :disabled="exportDisabled"
          @click="emit('export', 'pdf')"
        >
          PDF
        </v-btn>
        <v-btn
          variant="outlined"
          prepend-icon="mdi-file-excel-outline"
          :disabled="exportDisabled"
          @click="emit('export', 'xlsx')"
        >
          XLSX
        </v-btn>
        <v-btn
          v-if="showCsvExport"
          variant="outlined"
          prepend-icon="mdi-file-delimited-outline"
          :disabled="exportDisabled"
          @click="emit('export', 'csv')"
        >
          CSV
        </v-btn>

        <div v-if="showSearch" class="rrt-search">
          <v-icon icon="mdi-magnify" size="16" class="rrt-search-icon" aria-hidden="true" />
          <input
            :value="search"
            type="search"
            class="rrt-search-input"
            :placeholder="searchPlaceholder"
            :aria-label="searchPlaceholder"
            @input="emit('update:search', ($event.target as HTMLInputElement).value)"
          />
          <button
            v-if="search"
            type="button"
            class="rrt-search-clear"
            aria-label="Clear search"
            @click="emit('update:search', '')"
          >
            <v-icon icon="mdi-close" size="14" />
          </button>
        </div>
      </div>

      <!-- Right: Innovative 1-click period stepper + Odoo 19 filter menus + custom report slots -->
      <div class="rrt-right">
        <!-- 1. 1-Click Inline Period Stepper + Odoo 19 Period Popover -->
        <div class="rrt-period-group" role="group" aria-label="Report period">
          <button
            type="button"
            class="rrt-step-btn"
            aria-label="Previous period"
            title="Previous period"
            @click="stepActivePeriod(-1)"
          >
            <v-icon icon="mdi-chevron-left" size="17" />
          </button>

          <v-menu :close-on-content-click="false" location="bottom start">
            <template #activator="{ props: menuProps }">
              <button v-bind="menuProps" type="button" class="rrt-period-trigger">
                <v-icon icon="mdi-calendar-range-outline" size="16" class="rrt-trigger-icon" />
                <span>{{ periodButtonLabel }}</span>
                <v-icon icon="mdi-menu-down" size="16" class="rrt-trigger-caret" />
              </button>
            </template>
            <v-card class="rrt-menu-card" min-width="330">
              <v-list density="compact" class="py-1">
                <v-list-item :active="mode === 'month'" @click="applyPreset('month')">
                  <template #prepend>
                    <v-icon :icon="mode === 'month' ? 'mdi-check' : ''" size="16" class="mr-2" />
                  </template>
                  <div class="rrt-row">
                    <span>Month</span>
                    <div class="rrt-sub-stepper" @click.stop>
                      <v-btn icon="mdi-chevron-left" variant="text" size="x-small" aria-label="Previous month" @click="stepSubPreset('month', -1)" />
                      <span class="rrt-step-val" @click="applyPreset('month')">{{ monthDisplay }}</span>
                      <v-btn icon="mdi-chevron-right" variant="text" size="x-small" aria-label="Next month" @click="stepSubPreset('month', 1)" />
                    </div>
                  </div>
                </v-list-item>

                <v-list-item :active="mode === 'quarter'" @click="applyPreset('quarter')">
                  <template #prepend>
                    <v-icon :icon="mode === 'quarter' ? 'mdi-check' : ''" size="16" class="mr-2" />
                  </template>
                  <div class="rrt-row">
                    <span>Quarter</span>
                    <div class="rrt-sub-stepper" @click.stop>
                      <v-btn icon="mdi-chevron-left" variant="text" size="x-small" aria-label="Previous quarter" @click="stepSubPreset('quarter', -1)" />
                      <span class="rrt-step-val" @click="applyPreset('quarter')">{{ quarterDisplay }}</span>
                      <v-btn icon="mdi-chevron-right" variant="text" size="x-small" aria-label="Next quarter" @click="stepSubPreset('quarter', 1)" />
                    </div>
                  </div>
                </v-list-item>

                <v-list-item :active="mode === 'year'" @click="applyPreset('year')">
                  <template #prepend>
                    <v-icon :icon="mode === 'year' ? 'mdi-check' : ''" size="16" class="mr-2" />
                  </template>
                  <div class="rrt-row">
                    <span>Year</span>
                    <div class="rrt-sub-stepper" @click.stop>
                      <v-btn icon="mdi-chevron-left" variant="text" size="x-small" aria-label="Previous year" @click="stepSubPreset('year', -1)" />
                      <span class="rrt-step-val" @click="applyPreset('year')">{{ selYear }}</span>
                      <v-btn icon="mdi-chevron-right" variant="text" size="x-small" aria-label="Next year" @click="stepSubPreset('year', 1)" />
                    </div>
                  </div>
                </v-list-item>

                <v-divider class="my-1" />

                <v-list-item :active="mode === 'custom'" @click="applyPreset('custom')">
                  <template #prepend>
                    <v-icon :icon="mode === 'custom' ? 'mdi-check' : ''" size="16" class="mr-2" />
                  </template>
                  <v-list-item-title>Custom Dates</v-list-item-title>
                </v-list-item>

                <div v-if="mode === 'custom'" class="rrt-custom-dates px-4 py-2" @click.stop>
                  <label class="rrt-date-field">
                    <span>From</span>
                    <input v-model="customFrom" type="date" class="rrt-date-input" aria-label="Custom start date" />
                  </label>
                  <label class="rrt-date-field">
                    <span>To</span>
                    <input v-model="customTo" type="date" class="rrt-date-input" aria-label="Custom end date" />
                  </label>
                </div>
              </v-list>
            </v-card>
          </v-menu>

          <button
            type="button"
            class="rrt-step-btn"
            aria-label="Next period"
            title="Next period"
            @click="stepActivePeriod(1)"
          >
            <v-icon icon="mdi-chevron-right" size="17" />
          </button>
        </div>

        <!-- 2. % Comparison Filter -->
        <v-menu v-if="showComparison" :close-on-content-click="false" location="bottom start">
          <template #activator="{ props: menuProps }">
            <v-btn v-bind="menuProps" variant="outlined" prepend-icon="mdi-percent" append-icon="mdi-menu-down">
              {{ comparisonButtonLabel }}
            </v-btn>
          </template>
          <v-card class="rrt-menu-card" min-width="290">
            <v-list density="compact" class="py-1">
              <v-list-item
                v-for="opt in [
                  { id: 'none', label: 'No Comparison' },
                  { id: 'previous_period', label: 'Previous Period' },
                  { id: 'same_last_year', label: 'Same Period Last Year' },
                  { id: 'custom', label: 'Custom Dates' },
                ] as const"
                :key="opt.id"
                :active="comparisonMode === opt.id"
                @click="comparisonMode = opt.id"
              >
                <template #prepend>
                  <v-icon :icon="comparisonMode === opt.id ? 'mdi-check' : ''" size="16" class="mr-2" />
                </template>
                <v-list-item-title>{{ opt.label }}</v-list-item-title>
              </v-list-item>

              <div v-if="comparisonMode === 'custom'" class="rrt-custom-dates px-4 py-2" @click.stop>
                <label class="rrt-date-field">
                  <span>From</span>
                  <input v-model="customCmpFrom" type="date" class="rrt-date-input" aria-label="Comparison start date" />
                </label>
                <label class="rrt-date-field">
                  <span>To</span>
                  <input v-model="customCmpTo" type="date" class="rrt-date-input" aria-label="Comparison end date" />
                </label>
              </div>

              <template v-if="showPeriodOrder">
                <v-divider class="my-1" />
                <div class="rrt-row px-4 py-2">
                  <span class="wp-muted">Period order</span>
                  <select
                    :value="periodOrder"
                    class="rrt-select"
                    aria-label="Period order"
                    @change="emit('update:periodOrder', ($event.target as HTMLSelectElement).value as BalanceSheetPeriodOrder)"
                  >
                    <option value="descending">Descending</option>
                    <option value="ascending">Ascending</option>
                  </select>
                </div>
              </template>
            </v-list>
          </v-card>
        </v-menu>

        <!-- Extra report-specific filter menus (e.g. Partner Ledger's Account & Partners menus) -->
        <slot name="extra-filters" />

        <!-- 3. All Journals Multi-Select -->
        <v-menu v-if="journals.length" :close-on-content-click="false" location="bottom start">
          <template #activator="{ props: menuProps }">
            <v-btn v-bind="menuProps" variant="outlined" prepend-icon="mdi-book-open-page-variant-outline" append-icon="mdi-menu-down">
              {{ journalButtonLabel }}
            </v-btn>
          </template>
          <v-card class="rrt-menu-card" min-width="250" max-height="360">
            <v-list density="compact" class="py-1">
              <v-list-item :active="selectedJournalIds.length === 0" @click="emit('update:selectedJournalIds', [])">
                <template #prepend>
                  <v-icon :icon="selectedJournalIds.length === 0 ? 'mdi-check' : ''" size="16" class="mr-2" />
                </template>
                <v-list-item-title>{{ allJournalsLabel }}</v-list-item-title>
              </v-list-item>
              <v-divider class="my-1" />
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

        <!-- 4. Options Menu -->
        <v-menu v-if="options.length" :close-on-content-click="false" location="bottom start">
          <template #activator="{ props: menuProps }">
            <v-btn v-bind="menuProps" variant="outlined" prepend-icon="mdi-tune-variant" append-icon="mdi-menu-down">
              {{ optionsButtonLabel }}
            </v-btn>
          </template>
          <v-card class="rrt-menu-card" min-width="230">
            <v-list density="compact" class="py-1">
              <template v-for="opt in options" :key="opt.key">
                <v-divider v-if="opt.dividerBefore" class="my-1" />
                <v-list-item :active="opt.active" @click="emit('toggle-option', opt.key)">
                  <template #prepend>
                    <v-icon :icon="opt.active ? 'mdi-check' : ''" size="16" class="mr-2" />
                  </template>
                  <v-list-item-title>{{ opt.label }}</v-list-item-title>
                </v-list-item>
              </template>
            </v-list>
          </v-card>
        </v-menu>

        <!-- 5. Report Variant Menu -->
        <v-menu v-if="variants.length" location="bottom start">
          <template #activator="{ props: menuProps }">
            <v-btn v-bind="menuProps" variant="outlined" prepend-icon="mdi-book-outline" append-icon="mdi-menu-down">
              {{ activeVariantLabel }}
            </v-btn>
          </template>
          <v-card class="rrt-menu-card" min-width="220">
            <v-list density="compact" class="py-1">
              <v-list-item
                v-for="v in variants"
                :key="v.value"
                :active="variant === v.value"
                @click="emit('update:variant', v.value)"
              >
                <template #prepend>
                  <v-icon :icon="variant === v.value ? 'mdi-check' : ''" size="16" class="mr-2" />
                </template>
                <v-list-item-title>{{ v.label }}</v-list-item-title>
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
          <v-card class="rrt-menu-card" min-width="150">
            <v-list density="compact" class="py-1">
              <v-list-item
                v-for="r in roundingChoices"
                :key="r.value"
                :active="rounding === r.value"
                @click="emit('update:rounding', r.value)"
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

    <!-- Odoo 19 Unposted Entries Banner -->
    <v-alert
      v-if="unpostedEntriesCount > 0"
      type="info"
      variant="tonal"
      density="compact"
      class="mb-4"
    >
      There are
      <v-btn variant="text" class="link-btn" @click="openUnpostedEntries">unposted Journal Entries</v-btn>
      prior or included in this period.
    </v-alert>
  </div>
</template>

<style scoped>
.rrt-bar {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 10px 16px;
}

.rrt-left,
.rrt-right {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 8px;
}

.rrt-search {
  position: relative;
  display: inline-flex;
  align-items: center;
  height: 34px;
  min-width: 210px;
  padding: 0 8px 0 30px;
  border: 1px solid var(--erp-border-control);
  border-radius: var(--erp-radius-md);
  background: var(--erp-surface);
  transition: border-color 0.15s ease;
}

.rrt-search:focus-within {
  border-color: var(--erp-action);
  box-shadow: 0 0 0 1px var(--erp-action);
}

.rrt-search-icon {
  position: absolute;
  left: 9px;
  color: var(--erp-text-muted);
  pointer-events: none;
}

.rrt-search-input {
  width: 100%;
  border: none;
  background: transparent;
  color: var(--erp-text-primary);
  font: inherit;
  font-size: 13px;
}

.rrt-search-clear {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  padding: 2px;
  border: none;
  border-radius: 4px;
  background: transparent;
  color: var(--erp-text-muted);
  cursor: pointer;
}

.rrt-search-clear:hover {
  color: var(--erp-text-primary);
  background: var(--erp-hover);
}

/* Segmented 1-click period stepper + menu trigger */
.rrt-period-group {
  display: inline-flex;
  align-items: stretch;
  height: 34px;
  border: 1px solid var(--erp-border-control);
  border-radius: var(--erp-radius-md);
  background: var(--erp-surface);
  overflow: hidden;
}

.rrt-step-btn,
.rrt-period-trigger {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  border: none;
  background: transparent;
  color: var(--erp-text-primary);
  font: inherit;
  font-size: 13px;
  font-weight: 600;
  cursor: pointer;
  transition: background-color 0.14s ease;
}

.rrt-step-btn {
  width: 28px;
  color: var(--erp-text-secondary);
}

.rrt-period-trigger {
  gap: 6px;
  padding: 0 10px;
  border-left: 1px solid var(--erp-border);
  border-right: 1px solid var(--erp-border);
  font-variant-numeric: tabular-nums;
}

.rrt-step-btn:hover,
.rrt-period-trigger:hover {
  background: var(--erp-primary-soft);
}

.rrt-trigger-icon {
  color: var(--erp-text-secondary);
}

.rrt-trigger-caret {
  margin-right: -2px;
  color: var(--erp-text-secondary);
}

.rrt-menu-card {
  border: 1px solid var(--erp-border);
  box-shadow: var(--erp-shadow-md);
}

.rrt-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  width: 100%;
  font-size: 13px;
}

.rrt-sub-stepper {
  display: inline-flex;
  align-items: center;
  gap: 2px;
}

.rrt-step-val {
  min-width: 118px;
  font-size: 12px;
  font-weight: 600;
  color: var(--erp-text-secondary);
  text-align: center;
}

.rrt-custom-dates {
  display: flex;
  flex-direction: column;
  gap: 6px;
  border-top: 1px solid var(--erp-divider);
}

.rrt-date-field {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
  font-size: 12px;
  color: var(--erp-text-secondary);
}

.rrt-date-input,
.rrt-select {
  height: 30px;
  padding: 0 8px;
  border: 1px solid var(--erp-border-strong);
  border-radius: var(--erp-radius-sm);
  background: var(--erp-surface);
  color: var(--erp-text-primary);
  font: inherit;
  font-size: 12px;
}
</style>
