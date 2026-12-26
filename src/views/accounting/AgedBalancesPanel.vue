<script setup lang="ts">
import { computed, ref, watch } from 'vue';
import { useRoute } from 'vue-router';
import {
  formatBalanceSheetAmount,
  roundingUnitLabel,
  type AgedBasedOn,
  type AgedPartnerBalanceDto,
  type AgedPartnerDocumentDto,
  type BalanceSheetRounding,
  type PartnerBalanceRowDto,
} from '@nusa-erp/core-manifest';
import LoadingState from '@/components/common/LoadingState.vue';
import EmptyState from '@/components/common/EmptyState.vue';
import { useRequest } from '@/composables/useRequest';
import { useRouteTab } from '@/composables/useRouteTab';
import { downloadCsv, type CsvCell } from '@/lib/csv';
import { accountingApi } from '@/features/accounting/api/accounting.service';
import { useAccountingNavigation } from '@/features/accounting/composables/useAccountingNavigation';
import { todayIso } from '@/features/accounting/accounting.meta';

type DateMode = 'today' | 'month' | 'quarter' | 'year' | 'custom';
type SortKey = 'partner' | 'date' | 'p0' | 'p1' | 'p2' | 'p3' | 'p4' | 'p5' | 'total';

const props = withDefaults(
  defineProps<{
    initialSide?: 'CUSTOMER' | 'VENDOR';
  }>(),
  {
    initialSide: 'CUSTOMER',
  },
);

const emit = defineEmits<{
  'change-side': [side: 'CUSTOMER' | 'VENDOR'];
  'drill-partner-ledger': [partnerId: string, partnerName: string, side: 'CUSTOMER' | 'VENDOR'];
}>();

const route = useRoute();
const nav = useAccountingNavigation();
const openRoute = useRouteTab();
const inInvoicing = computed(() => route.path.startsWith('/invoicing'));

const q = route.query as Record<string, string | undefined>;
const pad2 = (n: number) => String(n).padStart(2, '0');
const isoOfUtc = (d: Date) => `${d.getUTCFullYear()}-${pad2(d.getUTCMonth() + 1)}-${pad2(d.getUTCDate())}`;
const endOfMonthIso = (year: number, month0: number) => isoOfUtc(new Date(Date.UTC(year, month0 + 1, 0)));
const endOfQuarterIso = (year: number, q0: number) => endOfMonthIso(year, q0 * 3 + 2);
const endOfYearIso = (year: number) => `${year}-12-31`;

const nowParts = () => {
  const base = q.asOf || q.dateTo || todayIso();
  const [y, m, d] = base.split('-').map(Number);
  return { iso: base, year: y || new Date().getUTCFullYear(), month0: (m ?? 1) - 1, day: d ?? 1 };
};

const init = nowParts();
const dateMode = ref<DateMode>(q.asOf || q.dateTo ? 'custom' : 'today');
const selYear = ref(init.year);
const selMonth = ref(init.month0);
const selQuarter = ref(Math.floor(init.month0 / 3));
const selQuarterYear = ref(init.year);
const selEndYear = ref(init.year);
const customDate = ref(init.iso);

const side = ref<'CUSTOMER' | 'VENDOR'>(props.initialSide);
watch(
  () => props.initialSide,
  (next) => {
    side.value = next;
  },
);

const basedOn = ref<AgedBasedOn>('DUE_DATE');
const intervalDays = ref<15 | 30 | 60 | 90>(30);
const selectedPartnerIds = ref<string[]>([]);
const partnerMenuSearch = ref('');
const knownPartners = ref<Array<{ id: string; name: string }>>([]);

const rounding = ref<BalanceSheetRounding>('decimals');
const unfoldAll = ref(false);
const showAccount = ref(false);
const hideZero = ref(false);
const search = ref('');
const unfoldedPartners = ref<string[]>([]);
const activeBucketFilter = ref<0 | 1 | 2 | 3 | 4 | 5 | null>(null);

const sortKey = ref<SortKey>('partner');
const sortDir = ref<'asc' | 'desc'>('asc');

const MONTH_NAMES = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
const QUARTER_NAMES = ['Jan – Mar', 'Apr – Jun', 'Jul – Sep', 'Oct – Dec'];

const asOf = computed(() => {
  if (dateMode.value === 'today') return todayIso();
  if (dateMode.value === 'month') return endOfMonthIso(selYear.value, selMonth.value);
  if (dateMode.value === 'quarter') return endOfQuarterIso(selQuarterYear.value, selQuarter.value);
  if (dateMode.value === 'year') return endOfYearIso(selEndYear.value);
  return customDate.value || todayIso();
});

function stepSubPeriod(kind: 'month' | 'quarter' | 'year', delta: -1 | 1) {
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

function stepActiveDate(delta: -1 | 1) {
  if (dateMode.value === 'month' || dateMode.value === 'quarter' || dateMode.value === 'year') {
    stepSubPeriod(dateMode.value, delta);
    return;
  }
  const d = new Date(`${asOf.value}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + delta * intervalDays.value);
  customDate.value = isoOfUtc(d);
  dateMode.value = 'custom';
}

const fmtShortDate = (iso: string | null | undefined) => {
  if (!iso) return '';
  const [y, m, d] = iso.slice(0, 10).split('-');
  return `${m}/${d}/${y}`;
};

const monthDisplay = computed(() => `${MONTH_NAMES[selMonth.value]} ${selYear.value}`);
const quarterDisplay = computed(() => `${QUARTER_NAMES[selQuarter.value]} ${selQuarterYear.value}`);
const dateButtonLabel = computed(() => `As of ${fmtShortDate(asOf.value)}`);

function selectSide(next: 'CUSTOMER' | 'VENDOR') {
  if (next === side.value) return;
  if (inInvoicing.value) {
    const targetPath = next === 'CUSTOMER' ? '/invoicing/reports/aged-receivable' : '/invoicing/reports/aged-payable';
    const targetTitle = next === 'CUSTOMER' ? 'Aged Receivable' : 'Aged Payable';
    void openRoute(`${targetPath}?asOf=${asOf.value}`, targetTitle);
    return;
  }
  side.value = next;
  selectedPartnerIds.value = [];
  knownPartners.value = [];
  emit('change-side', next);
}

const req = useRequest(async () => {
  const res = await accountingApi.getAgedBalances(side.value, asOf.value, {
    basedOn: basedOn.value,
    interval: intervalDays.value,
    partnerIds: selectedPartnerIds.value.length ? selectedPartnerIds.value : undefined,
  });
  if (!selectedPartnerIds.value.length || !knownPartners.value.length) {
    const merged = new Map(knownPartners.value.map((p) => [p.id, p.name]));
    for (const r of res.rows) merged.set(r.partnerId, r.partnerName);
    knownPartners.value = Array.from(merged.entries())
      .map(([id, name]) => ({ id, name }))
      .sort((a, b) => a.name.localeCompare(b.name));
  }
  return res;
});
const data = computed(() => req.data.value as AgedPartnerBalanceDto | null);

watch([side, asOf, basedOn, intervalDays, selectedPartnerIds], () => void req.run(), {
  immediate: true,
  deep: true,
});

const currencySymbol = computed(() => data.value?.currencySymbol || 'Rp');
const activeRounding = computed(() => roundingUnitLabel(currencySymbol.value, rounding.value));
const roundingChoices = computed(() =>
  (['decimals', 'units', 'thousands', 'millions'] as BalanceSheetRounding[]).map((r) => ({
    value: r,
    ...roundingUnitLabel(currencySymbol.value, r),
  })),
);

const bucketLabels = computed<[string, string, string, string, string, string]>(() => {
  if (data.value?.bucketLabels) return data.value.bucketLabels;
  const iv = intervalDays.value;
  return ['At Date', `1-${iv}`, `${iv + 1}-${iv * 2}`, `${iv * 2 + 1}-${iv * 3}`, `${iv * 3 + 1}-${iv * 4}`, 'Older'];
});

const partnerButtonLabel = computed(() => {
  if (!selectedPartnerIds.value.length) return 'Partners';
  if (selectedPartnerIds.value.length === 1) {
    const id = selectedPartnerIds.value[0]!;
    return `Partner: ${knownPartners.value.find((p) => p.id === id)?.name || '1 selected'}`;
  }
  return `Partners (${selectedPartnerIds.value.length})`;
});

const filteredKnownPartners = computed(() => {
  const t = partnerMenuSearch.value.trim().toLowerCase();
  return t ? knownPartners.value.filter((p) => p.name.toLowerCase().includes(t)) : knownPartners.value;
});

function toggleSelectedPartner(id: string) {
  const idx = selectedPartnerIds.value.indexOf(id);
  if (idx >= 0) selectedPartnerIds.value.splice(idx, 1);
  else {
    selectedPartnerIds.value.push(id);
    if (!unfoldedPartners.value.includes(id)) unfoldedPartners.value.push(id);
  }
}

const optionsButtonLabel = computed(() => {
  const active: string[] = [];
  if (unfoldAll.value) active.push('Unfold All');
  if (showAccount.value) active.push('Account');
  if (hideZero.value) active.push('Hide 0');
  return active.length ? `Options: ${active.join(', ')}` : 'Options';
});

function toggleUnfoldAll() {
  unfoldAll.value = !unfoldAll.value;
  if (!unfoldAll.value) unfoldedPartners.value = [];
}

const rowBuckets = (r: PartnerBalanceRowDto): [number, number, number, number, number, number] => [
  Number(r.period0 ?? r.current ?? 0),
  Number(r.period1 ?? r.days1To30 ?? 0),
  Number(r.period2 ?? r.days31To60 ?? 0),
  Number(r.period3 ?? r.days61To90 ?? 0),
  Number(r.period4 ?? r.daysOver90 ?? 0),
  Number(r.period5 ?? 0),
];
const docBuckets = (d: AgedPartnerDocumentDto): [number, number, number, number, number, number] => [
  Number(d.period0),
  Number(d.period1),
  Number(d.period2),
  Number(d.period3),
  Number(d.period4),
  Number(d.period5),
];

const fmtVal = (v: number | string | null | undefined, blankZero = false) => {
  if (v === null || v === undefined) return '';
  const n = Number(v);
  if (blankZero && Math.abs(n) < 0.005) return '';
  return formatBalanceSheetAmount(n, rounding.value);
};
const isNegative = (v: number | string | null | undefined) => Number(v ?? 0) < -0.004;
const isZeroVal = (v: number | string | null | undefined) => Math.abs(Number(v ?? 0)) < 0.005;

const searchTerm = computed(() => search.value.trim().toLowerCase());

const visibleRows = computed(() => {
  const term = searchTerm.value;
  const bf = activeBucketFilter.value;
  const filtered = (data.value?.rows ?? []).filter((r) => {
    const bs = rowBuckets(r);
    const total = Number(r.amountDue);
    if (hideZero.value && Math.abs(total) < 0.005 && bs.every((x) => Math.abs(x) < 0.005)) return false;
    if (bf !== null && Math.abs(bs[bf] ?? 0) < 0.005) return false;
    if (!term) return true;
    if (r.partnerName.toLowerCase().includes(term)) return true;
    return (r.lines ?? []).some((l) =>
      `${l.documentNumber} ${l.reference ?? ''} ${l.accountCode} ${l.accountName}`.toLowerCase().includes(term),
    );
  });

  const dir = sortDir.value === 'asc' ? 1 : -1;
  return [...filtered].sort((a, b) => {
    const ba = rowBuckets(a);
    const bb = rowBuckets(b);
    if (sortKey.value === 'partner') return dir * a.partnerName.localeCompare(b.partnerName);
    if (sortKey.value === 'date') return dir * (a.earliestDate || '9999-99-99').localeCompare(b.earliestDate || '9999-99-99');
    if (sortKey.value === 'total') return dir * (Number(a.amountDue) - Number(b.amountDue));
    const idx = Number(sortKey.value.slice(1)) as 0 | 1 | 2 | 3 | 4 | 5;
    return dir * ((ba[idx] ?? 0) - (bb[idx] ?? 0));
  });
});

function toggleSort(k: SortKey) {
  if (sortKey.value === k) {
    sortDir.value = sortDir.value === 'asc' ? 'desc' : 'asc';
  } else {
    sortKey.value = k;
    sortDir.value = k === 'partner' || k === 'date' ? 'asc' : 'desc';
  }
}

function sortIcon(k: SortKey): string {
  if (sortKey.value !== k) return 'mdi-unfold-more-horizontal';
  return sortDir.value === 'asc' ? 'mdi-arrow-up' : 'mdi-arrow-down';
}

function isPartnerUnfolded(r: PartnerBalanceRowDto): boolean {
  return unfoldAll.value || Boolean(searchTerm.value) || unfoldedPartners.value.includes(r.partnerId);
}

function togglePartner(r: PartnerBalanceRowDto) {
  if (unfoldAll.value) {
    unfoldAll.value = false;
    unfoldedPartners.value = visibleRows.value.filter((x) => x.partnerId !== r.partnerId).map((x) => x.partnerId);
    return;
  }
  const idx = unfoldedPartners.value.indexOf(r.partnerId);
  if (idx >= 0) unfoldedPartners.value.splice(idx, 1);
  else unfoldedPartners.value.push(r.partnerId);
}

function visibleDocsOf(r: PartnerBalanceRowDto): AgedPartnerDocumentDto[] {
  const docs = r.lines ?? [];
  const term = searchTerm.value;
  const bf = activeBucketFilter.value;
  return docs.filter((l) => {
    if (bf !== null && l.bucketIndex !== bf) return false;
    if (!term || r.partnerName.toLowerCase().includes(term)) return true;
    return `${l.documentNumber} ${l.reference ?? ''} ${l.accountCode} ${l.accountName}`.toLowerCase().includes(term);
  });
}

const computedTotals = computed(() => {
  const buckets = [0, 0, 0, 0, 0, 0] as [number, number, number, number, number, number];
  let total = 0;
  let docs = 0;
  for (const r of visibleRows.value) {
    const bs = rowBuckets(r);
    for (const i of [0, 1, 2, 3, 4, 5] as const) buckets[i] += bs[i];
    total += Number(r.amountDue);
    docs += r.documentCount;
  }
  const earlyOverdue = buckets[1] + buckets[2];
  const criticalOverdue = buckets[3] + buckets[4] + buckets[5];
  const posBase = buckets.reduce((s, x) => s + Math.max(0, x), 0);
  const currentShare = posBase > 0 ? Math.round((Math.max(0, buckets[0]) / posBase) * 100) : 0;
  const shares = buckets.map((b) => (posBase > 0 ? (Math.max(0, b) / posBase) * 100 : 0));
  return { buckets, total, docs, earlyOverdue, criticalOverdue, currentShare, shares, posBase };
});

const SPECTRUM_CLASSES = ['seg-0', 'seg-1', 'seg-2', 'seg-3', 'seg-4', 'seg-5'] as const;

function toggleBucketFilter(idx: 0 | 1 | 2 | 3 | 4 | 5) {
  activeBucketFilter.value = activeBucketFilter.value === idx ? null : idx;
}

function openDocument(doc: AgedPartnerDocumentDto) {
  const title = doc.documentNumber;
  if (doc.kind === 'PAYMENT') void openRoute(`/invoicing/payments/${doc.id}`, title);
  else void openRoute(`/invoicing/invoices/${doc.id}`, title);
}

function openPartnerLedger(r: PartnerBalanceRowDto) {
  emit('drill-partner-ledger', r.partnerId, r.partnerName, r.side);
}

function openUnpostedEntries() {
  if (inInvoicing.value) void openRoute('/invoicing/customer-invoices?status=DRAFT', 'Draft Invoices');
  else nav.open('/accounting/entries?status=DRAFT', 'Journal Entries', 'mdi-notebook-edit-outline', 'entries');
}

function exportFile(format: 'pdf' | 'xlsx') {
  const url = accountingApi.agedBalancesExportUrl({
    format,
    side: side.value,
    asOf: asOf.value,
    basedOn: basedOn.value,
    interval: intervalDays.value,
    partnerIds: selectedPartnerIds.value.length ? selectedPartnerIds.value : undefined,
    search: search.value || undefined,
    rounding: rounding.value,
    unfoldAll: unfoldAll.value,
    showAccount: showAccount.value,
    hideZero: hideZero.value,
    unfolded: unfoldedPartners.value,
  });
  window.open(url, '_blank', 'noopener');
}

function exportCsv() {
  if (!data.value) return;
  const labels = bucketLabels.value;
  const header: CsvCell[] = ['Partner / Document', 'Invoice Date', ...(showAccount.value ? ['Account'] : []), ...labels, 'Total'];
  const rows: CsvCell[][] = [header];
  for (const r of visibleRows.value) {
    const bs = rowBuckets(r);
    rows.push([
      r.partnerName,
      r.earliestDate ?? '',
      ...(showAccount.value ? [''] : []),
      ...bs.map((n) => n.toFixed(2)),
      Number(r.amountDue).toFixed(2),
    ]);
    if (isPartnerUnfolded(r)) {
      for (const d of visibleDocsOf(r)) {
        const dbs = docBuckets(d);
        rows.push([
          `  ${d.documentNumber}${d.reference ? ` (${d.reference})` : ''}`,
          d.invoiceDate,
          ...(showAccount.value ? [`${d.accountCode} ${d.accountName}`] : []),
          ...dbs.map((n) => n.toFixed(2)),
          Number(d.total).toFixed(2),
        ]);
      }
    }
  }
  const t = computedTotals.value;
  rows.push([
    side.value === 'CUSTOMER' ? 'Total Aged Receivable' : 'Total Aged Payable',
    '',
    ...(showAccount.value ? [''] : []),
    ...t.buckets.map((n) => n.toFixed(2)),
    t.total.toFixed(2),
  ]);
  downloadCsv(`aged-${side.value === 'CUSTOMER' ? 'receivable' : 'payable'}-${asOf.value}`, rows);
}

const sectionBannerTitle = computed(() => (side.value === 'CUSTOMER' ? 'Aged Receivable' : 'Aged Payable'));
const totalRowTitle = computed(() => (side.value === 'CUSTOMER' ? 'Total Aged Receivable' : 'Total Aged Payable'));
const colCount = computed(() => (showAccount.value ? 10 : 9));
</script>

<template>
  <div class="agb-root">
    <!-- Odoo 19 As-Of Control Bar -->
    <section class="agb-bar mb-3" aria-label="Aged balance controls">
      <div class="agb-left">
        <v-btn color="primary" variant="flat" prepend-icon="mdi-file-pdf-box" :disabled="!data" @click="exportFile('pdf')">
          PDF
        </v-btn>
        <v-btn variant="outlined" prepend-icon="mdi-file-excel-outline" :disabled="!data" @click="exportFile('xlsx')">
          XLSX
        </v-btn>
        <v-btn variant="outlined" prepend-icon="mdi-file-delimited-outline" :disabled="!data" @click="exportCsv">
          CSV
        </v-btn>

        <div class="agb-search">
          <v-icon icon="mdi-magnify" size="16" class="agb-search-icon" aria-hidden="true" />
          <input
            v-model="search"
            type="search"
            class="agb-search-input"
            placeholder="Search partner, invoice or ref…"
            aria-label="Search partner, invoice or reference"
          />
          <button v-if="search" type="button" class="agb-search-clear" aria-label="Clear search" @click="search = ''">
            <v-icon icon="mdi-close" size="14" />
          </button>
        </div>
      </div>

      <div class="agb-right">
        <!-- 1. 1-Click As-Of Date Stepper + Presets -->
        <div class="agb-period-group" role="group" aria-label="As of date">
          <button type="button" class="agb-step-btn" aria-label="Step date backward" @click="stepActiveDate(-1)">
            <v-icon icon="mdi-chevron-left" size="17" />
          </button>

          <v-menu :close-on-content-click="false" location="bottom start">
            <template #activator="{ props: menuProps }">
              <button v-bind="menuProps" type="button" class="agb-period-trigger">
                <v-icon icon="mdi-calendar-outline" size="16" class="agb-trigger-icon" />
                <span>{{ dateButtonLabel }}</span>
                <v-icon icon="mdi-menu-down" size="16" class="agb-trigger-caret" />
              </button>
            </template>
            <v-card class="agb-menu-card" min-width="320">
              <v-list density="compact" class="py-1">
                <v-list-item :active="dateMode === 'today'" @click="dateMode = 'today'">
                  <template #prepend>
                    <v-icon :icon="dateMode === 'today' ? 'mdi-check' : ''" size="16" class="mr-2" />
                  </template>
                  <div class="agb-row">
                    <span>Today</span>
                    <span class="wp-muted">{{ fmtShortDate(todayIso()) }}</span>
                  </div>
                </v-list-item>

                <v-list-item :active="dateMode === 'month'" @click="dateMode = 'month'">
                  <template #prepend>
                    <v-icon :icon="dateMode === 'month' ? 'mdi-check' : ''" size="16" class="mr-2" />
                  </template>
                  <div class="agb-row">
                    <span>End of Month</span>
                    <div class="agb-sub-stepper" @click.stop>
                      <v-btn icon="mdi-chevron-left" variant="text" size="x-small" aria-label="Previous month" @click="stepSubPeriod('month', -1)" />
                      <span class="agb-step-val" @click="dateMode = 'month'">{{ monthDisplay }}</span>
                      <v-btn icon="mdi-chevron-right" variant="text" size="x-small" aria-label="Next month" @click="stepSubPeriod('month', 1)" />
                    </div>
                  </div>
                </v-list-item>

                <v-list-item :active="dateMode === 'quarter'" @click="dateMode = 'quarter'">
                  <template #prepend>
                    <v-icon :icon="dateMode === 'quarter' ? 'mdi-check' : ''" size="16" class="mr-2" />
                  </template>
                  <div class="agb-row">
                    <span>End of Quarter</span>
                    <div class="agb-sub-stepper" @click.stop>
                      <v-btn icon="mdi-chevron-left" variant="text" size="x-small" aria-label="Previous quarter" @click="stepSubPeriod('quarter', -1)" />
                      <span class="agb-step-val" @click="dateMode = 'quarter'">{{ quarterDisplay }}</span>
                      <v-btn icon="mdi-chevron-right" variant="text" size="x-small" aria-label="Next quarter" @click="stepSubPeriod('quarter', 1)" />
                    </div>
                  </div>
                </v-list-item>

                <v-list-item :active="dateMode === 'year'" @click="dateMode = 'year'">
                  <template #prepend>
                    <v-icon :icon="dateMode === 'year' ? 'mdi-check' : ''" size="16" class="mr-2" />
                  </template>
                  <div class="agb-row">
                    <span>End of Year</span>
                    <div class="agb-sub-stepper" @click.stop>
                      <v-btn icon="mdi-chevron-left" variant="text" size="x-small" aria-label="Previous year" @click="stepSubPeriod('year', -1)" />
                      <span class="agb-step-val" @click="dateMode = 'year'">{{ selEndYear }}</span>
                      <v-btn icon="mdi-chevron-right" variant="text" size="x-small" aria-label="Next year" @click="stepSubPeriod('year', 1)" />
                    </div>
                  </div>
                </v-list-item>

                <v-divider class="my-1" />

                <v-list-item :active="dateMode === 'custom'" @click="dateMode = 'custom'">
                  <template #prepend>
                    <v-icon :icon="dateMode === 'custom' ? 'mdi-check' : ''" size="16" class="mr-2" />
                  </template>
                  <div class="agb-row" @click.stop>
                    <span>Specific Date</span>
                    <input
                      v-model="customDate"
                      type="date"
                      class="agb-date-input"
                      aria-label="Specific as-of date"
                      @change="dateMode = 'custom'"
                    />
                  </div>
                </v-list-item>
              </v-list>
            </v-card>
          </v-menu>

          <button type="button" class="agb-step-btn" aria-label="Step date forward" @click="stepActiveDate(1)">
            <v-icon icon="mdi-chevron-right" size="17" />
          </button>
        </div>

        <!-- 2. Account: Receivable / Payable -->
        <v-menu location="bottom start">
          <template #activator="{ props: menuProps }">
            <v-btn v-bind="menuProps" variant="outlined" prepend-icon="mdi-account-outline" append-icon="mdi-menu-down">
              Account: {{ side === 'CUSTOMER' ? 'Receivable' : 'Payable' }}
            </v-btn>
          </template>
          <v-card class="agb-menu-card" min-width="200">
            <v-list density="compact" class="py-1">
              <v-list-item :active="side === 'CUSTOMER'" @click="selectSide('CUSTOMER')">
                <template #prepend>
                  <v-icon :icon="side === 'CUSTOMER' ? 'mdi-check' : ''" size="16" class="mr-2" />
                </template>
                <v-list-item-title>Receivable</v-list-item-title>
              </v-list-item>
              <v-list-item :active="side === 'VENDOR'" @click="selectSide('VENDOR')">
                <template #prepend>
                  <v-icon :icon="side === 'VENDOR' ? 'mdi-check' : ''" size="16" class="mr-2" />
                </template>
                <v-list-item-title>Payable</v-list-item-title>
              </v-list-item>
            </v-list>
          </v-card>
        </v-menu>

        <!-- 3. Partners Multi-Select -->
        <v-menu :close-on-content-click="false" location="bottom start">
          <template #activator="{ props: menuProps }">
            <v-btn v-bind="menuProps" variant="outlined" prepend-icon="mdi-folder-account-outline" append-icon="mdi-menu-down">
              {{ partnerButtonLabel }}
            </v-btn>
          </template>
          <v-card class="agb-menu-card" min-width="270" max-height="380">
            <div class="pa-2">
              <input
                v-model="partnerMenuSearch"
                type="search"
                class="agb-menu-search"
                placeholder="Filter partner…"
                aria-label="Filter partner"
              />
            </div>
            <v-divider />
            <v-list density="compact" class="py-1">
              <v-list-item :active="selectedPartnerIds.length === 0" @click="selectedPartnerIds = []">
                <template #prepend>
                  <v-icon :icon="selectedPartnerIds.length === 0 ? 'mdi-check' : ''" size="16" class="mr-2" />
                </template>
                <v-list-item-title>All Partners</v-list-item-title>
              </v-list-item>
              <v-divider v-if="filteredKnownPartners.length" class="my-1" />
              <v-list-item
                v-for="p in filteredKnownPartners"
                :key="p.id"
                :active="selectedPartnerIds.includes(p.id)"
                @click="toggleSelectedPartner(p.id)"
              >
                <template #prepend>
                  <v-icon :icon="selectedPartnerIds.includes(p.id) ? 'mdi-check' : ''" size="16" class="mr-2" />
                </template>
                <v-list-item-title>{{ p.name }}</v-list-item-title>
              </v-list-item>
            </v-list>
          </v-card>
        </v-menu>

        <!-- 4. Based on Due Date / Invoice Date -->
        <v-menu location="bottom start">
          <template #activator="{ props: menuProps }">
            <v-btn v-bind="menuProps" variant="outlined" prepend-icon="mdi-file-clock-outline" append-icon="mdi-menu-down">
              {{ basedOn === 'INVOICE_DATE' ? 'Based on Invoice Date' : 'Based on Due Date' }}
            </v-btn>
          </template>
          <v-card class="agb-menu-card" min-width="210">
            <v-list density="compact" class="py-1">
              <v-list-item :active="basedOn === 'DUE_DATE'" @click="basedOn = 'DUE_DATE'">
                <template #prepend>
                  <v-icon :icon="basedOn === 'DUE_DATE' ? 'mdi-check' : ''" size="16" class="mr-2" />
                </template>
                <v-list-item-title>Based on Due Date</v-list-item-title>
              </v-list-item>
              <v-list-item :active="basedOn === 'INVOICE_DATE'" @click="basedOn = 'INVOICE_DATE'">
                <template #prepend>
                  <v-icon :icon="basedOn === 'INVOICE_DATE' ? 'mdi-check' : ''" size="16" class="mr-2" />
                </template>
                <v-list-item-title>Based on Invoice Date</v-list-item-title>
              </v-list-item>
            </v-list>
          </v-card>
        </v-menu>

        <!-- 5. Interval Length (15 / 30 / 60 / 90 Days) -->
        <v-menu location="bottom start">
          <template #activator="{ props: menuProps }">
            <v-btn v-bind="menuProps" variant="outlined" prepend-icon="mdi-calendar-week-outline" append-icon="mdi-menu-down">
              {{ intervalDays }} Days
            </v-btn>
          </template>
          <v-card class="agb-menu-card" min-width="160">
            <v-list density="compact" class="py-1">
              <v-list-item
                v-for="iv in [15, 30, 60, 90] as const"
                :key="iv"
                :active="intervalDays === iv"
                @click="intervalDays = iv"
              >
                <template #prepend>
                  <v-icon :icon="intervalDays === iv ? 'mdi-check' : ''" size="16" class="mr-2" />
                </template>
                <v-list-item-title>{{ iv }} Days</v-list-item-title>
              </v-list-item>
            </v-list>
          </v-card>
        </v-menu>

        <!-- 6. Options -->
        <v-menu :close-on-content-click="false" location="bottom start">
          <template #activator="{ props: menuProps }">
            <v-btn v-bind="menuProps" variant="outlined" prepend-icon="mdi-tune-variant" append-icon="mdi-menu-down">
              {{ optionsButtonLabel }}
            </v-btn>
          </template>
          <v-card class="agb-menu-card" min-width="210">
            <v-list density="compact" class="py-1">
              <v-list-item :active="unfoldAll" @click="toggleUnfoldAll">
                <template #prepend>
                  <v-icon :icon="unfoldAll ? 'mdi-check' : ''" size="16" class="mr-2" />
                </template>
                <v-list-item-title>Unfold All</v-list-item-title>
              </v-list-item>
              <v-list-item :active="showAccount" @click="showAccount = !showAccount">
                <template #prepend>
                  <v-icon :icon="showAccount ? 'mdi-check' : ''" size="16" class="mr-2" />
                </template>
                <v-list-item-title>Show Account</v-list-item-title>
              </v-list-item>
              <v-divider class="my-1" />
              <v-list-item :active="hideZero" @click="hideZero = !hideZero">
                <template #prepend>
                  <v-icon :icon="hideZero ? 'mdi-check' : ''" size="16" class="mr-2" />
                </template>
                <v-list-item-title>Hide lines at 0</v-list-item-title>
              </v-list-item>
            </v-list>
          </v-card>
        </v-menu>

        <!-- 7. Rounding -->
        <v-menu location="bottom end">
          <template #activator="{ props: menuProps }">
            <v-btn v-bind="menuProps" variant="outlined" append-icon="mdi-menu-down">
              {{ activeRounding.short }}
            </v-btn>
          </template>
          <v-card class="agb-menu-card" min-width="150">
            <v-list density="compact" class="py-1">
              <v-list-item
                v-for="r in roundingChoices"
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

    <!-- Odoo 19 Unposted Entries Banner -->
    <v-alert
      v-if="(data?.unpostedEntriesCount ?? 0) > 0"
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

    <LoadingState v-if="req.loading.value && !data" :rows="7" :columns="6" />

    <template v-else-if="data">
      <!-- Aging Risk Telemetry Strip -->
      <section class="wp-stat-strip agb-kpis mb-3" aria-label="Aging summary">
        <div class="wp-stat">
          <div class="agb-stat-top">
            <span class="wp-stat-label">Total open {{ side === 'CUSTOMER' ? 'receivable' : 'payable' }}</span>
            <span class="agb-pill">{{ visibleRows.length }} partners</span>
          </div>
          <span class="wp-stat-value" :class="{ alert: isNegative(computedTotals.total) }">
            {{ currencySymbol }} {{ fmtVal(computedTotals.total) }}
          </span>
          <span class="wp-stat-hint">{{ computedTotals.docs }} open document(s) as of {{ fmtShortDate(data.asOf) }}</span>
        </div>

        <div class="wp-stat">
          <div class="agb-stat-top">
            <span class="wp-stat-label">At date (current)</span>
            <span class="agb-pill is-ok">{{ computedTotals.currentShare }}%</span>
          </div>
          <span class="wp-stat-value">{{ currencySymbol }} {{ fmtVal(computedTotals.buckets[0]) }}</span>
          <span class="wp-stat-hint">Not yet past {{ basedOn === 'INVOICE_DATE' ? 'invoice' : 'due' }} date</span>
        </div>

        <div class="wp-stat">
          <span class="wp-stat-label">1–{{ intervalDays * 2 }} days aged</span>
          <span class="wp-stat-value">{{ currencySymbol }} {{ fmtVal(computedTotals.earlyOverdue) }}</span>
          <span class="wp-stat-hint">Buckets {{ bucketLabels[1] }} &amp; {{ bucketLabels[2] }} days</span>
        </div>

        <div class="wp-stat">
          <div class="agb-stat-top">
            <span class="wp-stat-label">{{ intervalDays * 2 + 1 }}+ days critical</span>
            <span v-if="computedTotals.criticalOverdue > 0.005" class="agb-pill is-err">Action needed</span>
          </div>
          <span class="wp-stat-value" :class="{ alert: computedTotals.criticalOverdue > 0.005 }">
            {{ currencySymbol }} {{ fmtVal(computedTotals.criticalOverdue) }}
          </span>
          <span class="wp-stat-hint">Buckets {{ bucketLabels[3] }}, {{ bucketLabels[4] }} &amp; Older</span>
        </div>
      </section>

      <!-- Interactive 6-Bucket Aging Distribution Spectrum -->
      <section v-if="computedTotals.posBase > 0" class="agb-spectrum-card mb-4" aria-label="Aging bucket distribution">
        <div class="agb-spectrum-bar" role="group" aria-label="Filter by aging bucket">
          <template v-for="(share, idx) in computedTotals.shares" :key="idx">
            <button
              v-if="share > 0"
              type="button"
              class="agb-seg"
              :class="[
                SPECTRUM_CLASSES[idx],
                { 'is-dim': activeBucketFilter !== null && activeBucketFilter !== idx },
              ]"
              :style="{ width: `${Math.max(1.5, share)}%` }"
              :title="`${bucketLabels[idx]}: ${currencySymbol} ${fmtVal(computedTotals.buckets[idx])} (${share.toFixed(1)}%)`"
              @click="toggleBucketFilter(idx as 0 | 1 | 2 | 3 | 4 | 5)"
            />
          </template>
        </div>

        <div class="agb-spectrum-legend">
          <button
            v-for="(lbl, idx) in bucketLabels"
            :key="lbl"
            type="button"
            class="agb-chip"
            :class="{ 'is-active': activeBucketFilter === idx }"
            @click="toggleBucketFilter(idx as 0 | 1 | 2 | 3 | 4 | 5)"
          >
            <i class="agb-dot" :class="SPECTRUM_CLASSES[idx]" aria-hidden="true" />
            <span>{{ lbl }}</span>
            <strong class="agb-chip-val">{{ fmtVal(computedTotals.buckets[idx]) }}</strong>
          </button>

          <button v-if="activeBucketFilter !== null" type="button" class="agb-clear-chip" @click="activeBucketFilter = null">
            Clear bucket filter
          </button>
        </div>
      </section>

      <EmptyState
        v-if="!visibleRows.length"
        icon="mdi-clock-check-outline"
        title="No open aged balances"
        :description="`No open ${side === 'CUSTOMER' ? 'customer receivables' : 'vendor payables'} match your filters as of ${fmtShortDate(data.asOf)}.`"
      />

      <!-- Full-Width Sortable & Foldable Odoo 19 Aging Sheet -->
      <div v-else class="wp-table-scroll agb-sheet">
        <v-table class="wp-table agb-table">
          <thead>
            <tr class="agb-super-head">
              <th :colspan="showAccount ? 3 : 2" class="agb-super-blank">
                <span v-if="activeRounding.note" class="wp-muted">{{ activeRounding.note }}</span>
              </th>
              <th colspan="7" class="agb-super-period">As of {{ fmtShortDate(data.asOf) }}</th>
            </tr>
            <tr>
              <th scope="col" class="agb-col-partner">
                <button type="button" class="agb-sort-btn" @click="toggleSort('partner')">
                  <span>Partner</span>
                  <v-icon :icon="sortIcon('partner')" size="14" />
                </button>
              </th>
              <th scope="col" class="agb-col-date">
                <button type="button" class="agb-sort-btn" @click="toggleSort('date')">
                  <span>Invoice Date</span>
                  <v-icon :icon="sortIcon('date')" size="14" />
                </button>
              </th>
              <th v-if="showAccount" scope="col" class="agb-col-acc">Account</th>
              <th
                v-for="(lbl, idx) in bucketLabels"
                :key="lbl"
                scope="col"
                class="agb-col-num"
                :class="{ 'is-filtered': activeBucketFilter === idx }"
              >
                <button type="button" class="agb-sort-btn" @click="toggleSort(`p${idx}` as SortKey)">
                  <span>{{ lbl }}</span>
                  <v-icon :icon="sortIcon(`p${idx}` as SortKey)" size="14" />
                </button>
              </th>
              <th scope="col" class="agb-col-num">
                <button type="button" class="agb-sort-btn" @click="toggleSort('total')">
                  <span>Total</span>
                  <v-icon :icon="sortIcon('total')" size="14" />
                </button>
              </th>
            </tr>
          </thead>

          <tbody>
            <!-- Odoo 19 Section Banner Row -->
            <tr class="agb-banner-row">
              <td :colspan="colCount" class="wp-strong">{{ sectionBannerTitle }}</td>
            </tr>
          </tbody>

          <tbody v-for="r in visibleRows" :key="r.partnerId">
            <!-- Foldable Partner Summary Row -->
            <tr
              class="agb-partner-row wp-clickable"
              :class="{ 'is-open': isPartnerUnfolded(r) }"
              tabindex="0"
              :aria-expanded="isPartnerUnfolded(r)"
              @click="togglePartner(r)"
              @keydown.enter.prevent="togglePartner(r)"
              @keydown.space.prevent="togglePartner(r)"
            >
              <td>
                <div class="agb-partner-cell">
                  <v-icon
                    :icon="isPartnerUnfolded(r) ? 'mdi-menu-down' : 'mdi-menu-right'"
                    size="18"
                    class="agb-caret"
                    aria-hidden="true"
                  />
                  <span class="wp-strong">{{ r.partnerName }}</span>
                  <span class="agb-count-tag">{{ r.documentCount }}</span>
                  <button
                    type="button"
                    class="agb-ledger-pill"
                    title="Open Partner Ledger"
                    @click.stop="openPartnerLedger(r)"
                  >
                    Partner Ledger
                  </button>
                </div>
              </td>
              <td class="wp-num wp-muted">{{ fmtShortDate(r.earliestDate) }}</td>
              <td v-if="showAccount" />
              <td
                v-for="(val, idx) in rowBuckets(r)"
                :key="idx"
                class="wp-num"
                :class="{
                  'wp-negative': isNegative(val),
                  'is-zero': isZeroVal(val),
                  'agb-crit': idx >= 3 && val > 0.005,
                }"
              >
                {{ fmtVal(val) }}
              </td>
              <td
                class="wp-num wp-strong"
                :class="{ 'wp-negative': isNegative(r.amountDue), 'is-zero': isZeroVal(r.amountDue) }"
              >
                {{ fmtVal(r.amountDue) }}
              </td>
            </tr>

            <!-- Unfolded Open Documents / Credits / Advance Payments -->
            <template v-if="isPartnerUnfolded(r)">
              <tr
                v-for="doc in visibleDocsOf(r)"
                :key="`${doc.kind}-${doc.id}`"
                class="agb-doc-row wp-clickable"
                tabindex="0"
                @click="openDocument(doc)"
                @keydown.enter.prevent="openDocument(doc)"
              >
                <td class="agb-indent">
                  <div class="agb-doc-wrap">
                    <span class="wp-code">{{ doc.documentNumber }}</span>
                    <span v-if="doc.kind === 'CREDIT_NOTE'" class="agb-kind-tag">Credit</span>
                    <span v-else-if="doc.kind === 'PAYMENT'" class="agb-kind-tag">Advance</span>
                    <span v-if="doc.reference" class="agb-ref-sub" :title="doc.reference">{{ doc.reference }}</span>
                    <button type="button" class="agb-open-pill" @click.stop="openDocument(doc)">Open</button>
                  </div>
                </td>
                <td class="wp-num" :title="doc.dueDate ? `Due ${fmtShortDate(doc.dueDate)}` : undefined">
                  {{ fmtShortDate(doc.invoiceDate) }}
                </td>
                <td v-if="showAccount" class="agb-acc-cell" :title="`${doc.accountCode} ${doc.accountName}`">
                  <span class="wp-code">{{ doc.accountCode }}</span> {{ doc.accountName }}
                </td>
                <td
                  v-for="(val, idx) in docBuckets(doc)"
                  :key="idx"
                  class="wp-num"
                  :class="{ 'wp-negative': isNegative(val), 'is-zero': isZeroVal(val) }"
                >
                  {{ fmtVal(val, true) }}
                </td>
                <td class="wp-num" :class="{ 'wp-negative': isNegative(doc.total) }">
                  {{ fmtVal(doc.total) }}
                </td>
              </tr>
            </template>
          </tbody>

          <tfoot>
            <tr class="agb-foot">
              <td :colspan="showAccount ? 3 : 2">{{ totalRowTitle }}</td>
              <td
                v-for="(val, idx) in computedTotals.buckets"
                :key="idx"
                class="wp-num"
                :class="{ 'wp-negative': isNegative(val), 'is-zero': isZeroVal(val) }"
              >
                {{ fmtVal(val) }}
              </td>
              <td class="wp-num" :class="{ 'wp-negative': isNegative(computedTotals.total) }">
                {{ fmtVal(computedTotals.total) }}
              </td>
            </tr>
          </tfoot>
        </v-table>
      </div>
    </template>
  </div>
</template>

<style scoped>
.agb-root,
.agb-sheet {
  width: 100%;
}

.agb-bar {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 10px 16px;
}

.agb-left,
.agb-right {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 8px;
}

.agb-search {
  position: relative;
  display: inline-flex;
  align-items: center;
  height: 34px;
  min-width: 220px;
  padding: 0 8px 0 30px;
  border: 1px solid var(--erp-border-control);
  border-radius: var(--erp-radius-md);
  background: var(--erp-surface);
  transition: border-color 0.15s ease;
}

.agb-search:focus-within {
  border-color: var(--erp-action);
  box-shadow: 0 0 0 1px var(--erp-action);
}

.agb-search-icon {
  position: absolute;
  left: 9px;
  color: var(--erp-text-muted);
  pointer-events: none;
}

.agb-search-input {
  width: 100%;
  border: none;
  outline: none;
  background: transparent;
  color: var(--erp-text-primary);
  font: inherit;
  font-size: 13px;
}

.agb-search-clear {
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

.agb-period-group {
  display: inline-flex;
  align-items: stretch;
  height: 34px;
  border: 1px solid var(--erp-border-control);
  border-radius: var(--erp-radius-md);
  background: var(--erp-surface);
  overflow: hidden;
}

.agb-step-btn,
.agb-period-trigger {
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

.agb-step-btn {
  width: 28px;
  color: var(--erp-text-secondary);
}

.agb-period-trigger {
  gap: 6px;
  padding: 0 10px;
  border-left: 1px solid var(--erp-border);
  border-right: 1px solid var(--erp-border);
  font-variant-numeric: tabular-nums;
}

.agb-step-btn:hover,
.agb-period-trigger:hover {
  background: var(--erp-primary-soft);
}

.agb-trigger-icon,
.agb-trigger-caret {
  color: var(--erp-text-secondary);
}

.agb-menu-card {
  border: 1px solid var(--erp-border);
  box-shadow: var(--erp-shadow-md);
}

.agb-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  width: 100%;
  font-size: 13px;
}

.agb-sub-stepper {
  display: inline-flex;
  align-items: center;
  gap: 2px;
}

.agb-step-val {
  min-width: 112px;
  text-align: center;
  font-size: 12.5px;
  font-weight: 500;
}

.agb-date-input,
.agb-menu-search {
  height: 30px;
  padding: 0 8px;
  border: 1px solid var(--erp-border-strong);
  border-radius: var(--erp-radius-sm);
  background: var(--erp-surface);
  color: var(--erp-text-primary);
  font: inherit;
  font-size: 12px;
}

.agb-menu-search {
  width: 100%;
}

.agb-kpis .wp-stat {
  cursor: default;
}

.agb-kpis .wp-stat:hover {
  background: none;
}

.agb-stat-top {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
}

.agb-pill {
  display: inline-flex;
  align-items: center;
  padding: 1px 7px;
  border-radius: var(--erp-radius-sm);
  background: var(--erp-surface-raised);
  color: var(--erp-text-secondary);
  font-size: 11px;
  font-weight: 600;
}

.agb-pill.is-ok {
  background: var(--erp-status-success-bg);
  color: var(--erp-status-success);
}

.agb-pill.is-err {
  background: var(--erp-status-error-bg);
  color: var(--erp-status-error);
}

/* Interactive 6-Bucket Aging Distribution Spectrum */
.agb-spectrum-card {
  padding: 12px 14px;
  border: 1px solid var(--erp-border);
  border-radius: var(--erp-radius-md);
  background: var(--erp-surface);
}

.agb-spectrum-bar {
  display: flex;
  width: 100%;
  height: 8px;
  border-radius: 4px;
  background: var(--erp-divider);
  overflow: hidden;
  gap: 2px;
}

.agb-seg {
  height: 100%;
  border: none;
  padding: 0;
  cursor: pointer;
  transition: opacity 0.14s ease;
}

.agb-seg.is-dim {
  opacity: 0.25;
}

.seg-0 {
  background: var(--erp-status-success);
}
.seg-1 {
  background: var(--erp-action);
}
.seg-2 {
  background: #4b83d8;
}
.seg-3 {
  background: var(--erp-status-warning);
}
.seg-4 {
  background: #d95b26;
}
.seg-5 {
  background: var(--erp-status-error);
}

.agb-spectrum-legend {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 6px 10px;
  margin-top: 10px;
}

.agb-chip {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  padding: 3px 9px;
  border: 1px solid var(--erp-border);
  border-radius: var(--erp-radius-sm);
  background: var(--erp-surface);
  color: var(--erp-text-secondary);
  font: inherit;
  font-size: 12px;
  cursor: pointer;
  font-variant-numeric: tabular-nums;
}

.agb-chip:hover {
  background: var(--erp-hover);
}

.agb-chip.is-active {
  border-color: var(--erp-action);
  background: var(--erp-primary-soft);
  color: var(--erp-text-primary);
}

.agb-chip-val {
  color: var(--erp-text-primary);
  font-weight: 600;
}

.agb-dot {
  width: 8px;
  height: 8px;
  border-radius: 2px;
}

.agb-clear-chip {
  padding: 3px 8px;
  border: none;
  border-radius: var(--erp-radius-sm);
  background: transparent;
  color: var(--erp-link);
  font: inherit;
  font-size: 12px;
  font-weight: 600;
  cursor: pointer;
}

/* Table */
.agb-table {
  --wp-min-width: 1040px;
  --wp-th-bg: var(--erp-surface-raised);
}

.agb-super-head th {
  border-bottom: 1px solid var(--erp-border);
  font-size: 12px;
}

.agb-super-blank {
  background: var(--erp-surface) !important;
}

.agb-super-period {
  font-weight: 700 !important;
  color: var(--erp-text-primary) !important;
}

.agb-col-partner {
  min-width: 240px;
}

.agb-col-date {
  width: 115px;
}

.agb-col-acc {
  width: 175px;
}

.agb-col-num {
  width: 128px;
}

.agb-col-num.is-filtered {
  background: var(--erp-primary-soft) !important;
}

.agb-sort-btn {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  padding: 0;
  border: none;
  background: transparent;
  color: inherit;
  font: inherit;
  font-weight: 600;
  cursor: pointer;
}

.agb-sort-btn:hover {
  color: var(--erp-action);
}

.agb-banner-row td {
  background: var(--erp-surface-raised);
  font-size: 13px;
}

.agb-partner-row td {
  background: var(--erp-surface);
}

.agb-partner-row.is-open td {
  background: var(--erp-background);
}

.agb-partner-cell {
  display: inline-flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 6px;
}

.agb-caret {
  margin-left: -4px;
  color: var(--erp-text-secondary);
}

.agb-count-tag {
  padding: 0 6px;
  border-radius: var(--erp-radius-sm);
  background: var(--erp-surface-raised);
  color: var(--erp-text-muted);
  font-size: 11px;
  font-weight: 600;
}

.agb-ledger-pill,
.agb-open-pill {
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

.agb-ledger-pill:hover,
.agb-open-pill:hover {
  background: var(--erp-primary-soft);
}

tr:hover .agb-ledger-pill,
tr:focus-within .agb-ledger-pill,
tr:hover .agb-open-pill,
tr:focus-within .agb-open-pill {
  opacity: 1;
}

.agb-indent {
  padding-left: 34px !important;
}

.agb-doc-row td {
  font-size: 12.5px;
}

.agb-doc-wrap {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  max-width: 310px;
}

.agb-kind-tag {
  padding: 0 5px;
  border-radius: var(--erp-radius-sm);
  background: var(--erp-surface-raised);
  color: var(--erp-text-secondary);
  font-size: 10.5px;
  font-weight: 600;
}

.agb-ref-sub {
  color: var(--erp-text-secondary);
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.agb-acc-cell {
  max-width: 175px;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.agb-crit {
  color: var(--erp-status-error);
  font-weight: 600;
}

.is-zero {
  color: var(--erp-text-muted);
}

.agb-foot td {
  font-weight: 700;
  border-top: 2px solid var(--erp-border-strong) !important;
  background: var(--erp-surface-raised);
}
</style>
