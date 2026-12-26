<script setup lang="ts">
import { computed, onMounted, ref, watch } from 'vue';
import { useRoute } from 'vue-router';
import {
  formatBalanceSheetAmount,
  roundingUnitLabel,
  type BalanceSheetRounding,
  type FinancialJournalDto,
  type PartnerLedgerDto,
  type PartnerLedgerLineDto,
  type PartnerLedgerPartnerDto,
} from '@nusa-erp/core-manifest';
import LoadingState from '@/components/common/LoadingState.vue';
import EmptyState from '@/components/common/EmptyState.vue';
import { useRequest } from '@/composables/useRequest';
import { useRouteTab } from '@/composables/useRouteTab';
import { accountingApi } from '@/features/accounting/api/accounting.service';
import { useAccountingNavigation } from '@/features/accounting/composables/useAccountingNavigation';
import { todayIso, yearStartIso } from '@/features/accounting/accounting.meta';
import { invoicingApi } from '@/features/invoicing/api/invoicing.service';
import ReportRangeToolbar, { type ReportOptionToggle } from './ReportRangeToolbar.vue';

const props = withDefaults(
  defineProps<{
    initialSide?: 'ALL' | 'CUSTOMER' | 'VENDOR';
    initialPartnerId?: string | null;
  }>(),
  {
    initialSide: undefined,
    initialPartnerId: null,
  },
);

const route = useRoute();
const nav = useAccountingNavigation();
const openRoute = useRouteTab();
const inInvoicing = computed(() => route.path.startsWith('/invoicing'));

const q = route.query as Record<string, string | undefined>;
const dateFrom = ref(q.dateFrom ?? yearStartIso());
const dateTo = ref(q.dateTo ?? `${todayIso().slice(0, 4)}-12-31`);

const side = ref<'ALL' | 'CUSTOMER' | 'VENDOR'>(
  props.initialSide ?? ((q.side as 'CUSTOMER' | 'VENDOR' | 'ALL') || 'ALL'),
);
const selectedPartnerIds = ref<string[]>(
  props.initialPartnerId ? [props.initialPartnerId] : q.partnerId ? [q.partnerId] : [],
);
const partnerMenuSearch = ref('');

const journals = ref<FinancialJournalDto[]>([]);
const selectedJournalIds = ref<string[]>([]);

const rounding = ref<BalanceSheetRounding>('decimals');
const unfoldAll = ref(false);
const unreconciledOnly = ref(false);
const hideZero = ref(false);
const search = ref('');
const unfoldedPartners = ref<string[]>(
  props.initialPartnerId ? [props.initialPartnerId] : q.partnerId ? [q.partnerId] : [],
);
const highlightedMatch = ref<string | null>(null);

// Keep an unfiltered partner directory from the latest broad load so users can still switch partners in the menu
const knownPartners = ref<Array<{ id: string; name: string }>>([]);

onMounted(async () => {
  try {
    journals.value = (await invoicingApi.getJournals()).filter((j) => j.isActive);
  } catch {
    journals.value = [];
  }
});

const req = useRequest(async () => {
  const res = await accountingApi.getPartnerLedger({
    side: side.value,
    partnerIds: selectedPartnerIds.value.length ? selectedPartnerIds.value : undefined,
    journalIds: selectedJournalIds.value.length ? selectedJournalIds.value : undefined,
    unreconciled: unreconciledOnly.value || undefined,
    dateFrom: dateFrom.value || undefined,
    dateTo: dateTo.value || undefined,
  });
  if (!selectedPartnerIds.value.length || !knownPartners.value.length) {
    const merged = new Map(knownPartners.value.map((p) => [p.id, p.name]));
    for (const p of res.partners) merged.set(p.partnerId, p.partnerName);
    knownPartners.value = Array.from(merged.entries())
      .map(([id, name]) => ({ id, name }))
      .sort((a, b) => a.name.localeCompare(b.name));
  }
  return res;
});
const data = computed(() => req.data.value as PartnerLedgerDto | null);

watch([dateFrom, dateTo, side, selectedPartnerIds, selectedJournalIds, unreconciledOnly], () => void req.run(), {
  immediate: true,
  deep: true,
});

const options = computed<ReportOptionToggle[]>(() => [
  { key: 'unfoldAll', label: 'Unfold All', active: unfoldAll.value },
  { key: 'unreconciled', label: 'Unreconciled Entries', active: unreconciledOnly.value, dividerBefore: true },
  { key: 'hideZero', label: 'Hide lines at 0', active: hideZero.value },
]);

function onToggleOption(key: string) {
  if (key === 'unfoldAll') {
    unfoldAll.value = !unfoldAll.value;
    if (!unfoldAll.value) unfoldedPartners.value = [];
  } else if (key === 'unreconciled') {
    unreconciledOnly.value = !unreconciledOnly.value;
  } else if (key === 'hideZero') {
    hideZero.value = !hideZero.value;
  }
}

const SIDE_OPTIONS = [
  { value: 'ALL', label: 'Trade Partners' },
  { value: 'CUSTOMER', label: 'Receivable' },
  { value: 'VENDOR', label: 'Payable' },
] as const;

const sideButtonLabel = computed(() => {
  const found = SIDE_OPTIONS.find((o) => o.value === side.value);
  return `Account: ${found?.label ?? 'Trade Partners'}`;
});

const partnerButtonLabel = computed(() => {
  if (!selectedPartnerIds.value.length) return 'Partners';
  if (selectedPartnerIds.value.length === 1) {
    const id = selectedPartnerIds.value[0]!;
    const name = knownPartners.value.find((p) => p.id === id)?.name || q.partnerName || '1 Partner';
    return `Partner: ${name}`;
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
const fmtShortDate = (iso: string | null | undefined) => {
  if (!iso) return '';
  const [y, m, d] = iso.slice(0, 10).split('-');
  return `${m}/${d}/${y}`;
};

const searchTerm = computed(() => search.value.trim().toLowerCase());

const visiblePartners = computed(() => {
  const term = searchTerm.value;
  return (data.value?.partners ?? []).filter((p) => {
    if (
      hideZero.value &&
      Math.abs(Number(p.closingBalance)) < 0.005 &&
      Math.abs(Number(p.periodDebit)) < 0.005 &&
      Math.abs(Number(p.periodCredit)) < 0.005
    ) {
      return false;
    }
    if (!term) return true;
    if (p.partnerName.toLowerCase().includes(term)) return true;
    return p.lines.some((l) =>
      `${l.entryNumber} ${l.reference} ${l.label} ${l.accountCode} ${l.matchingNumber ?? ''}`.toLowerCase().includes(term),
    );
  });
});

function isPartnerUnfolded(p: PartnerLedgerPartnerDto): boolean {
  return unfoldAll.value || Boolean(searchTerm.value) || unfoldedPartners.value.includes(p.partnerId);
}

function togglePartner(p: PartnerLedgerPartnerDto) {
  if (unfoldAll.value) {
    unfoldAll.value = false;
    unfoldedPartners.value = visiblePartners.value.filter((x) => x.partnerId !== p.partnerId).map((x) => x.partnerId);
    return;
  }
  const idx = unfoldedPartners.value.indexOf(p.partnerId);
  if (idx >= 0) unfoldedPartners.value.splice(idx, 1);
  else unfoldedPartners.value.push(p.partnerId);
}

function visibleLinesOf(p: PartnerLedgerPartnerDto): PartnerLedgerLineDto[] {
  const term = searchTerm.value;
  if (!term || p.partnerName.toLowerCase().includes(term)) return p.lines;
  return p.lines.filter((l) =>
    `${l.entryNumber} ${l.reference} ${l.label} ${l.accountCode} ${l.matchingNumber ?? ''}`.toLowerCase().includes(term),
  );
}

const maxExposure = computed(() => {
  const vals = visiblePartners.value.map((p) =>
    Math.max(Math.abs(Number(p.closingBalance)), Number(p.periodDebit) + Number(p.periodCredit)),
  );
  return Math.max(1, ...vals);
});
const exposurePct = (p: PartnerLedgerPartnerDto) =>
  Math.min(
    100,
    Math.round(
      (Math.max(Math.abs(Number(p.closingBalance)), Number(p.periodDebit) + Number(p.periodCredit)) / maxExposure.value) * 100,
    ),
  );

const totals = computed(() => {
  const ps = visiblePartners.value;
  return {
    debit: ps.reduce((s, p) => s + Number(p.periodDebit), 0),
    credit: ps.reduce((s, p) => s + Number(p.periodCredit), 0),
    closing: ps.reduce((s, p) => s + Number(p.closingBalance), 0),
    unreconciled: ps.reduce((s, p) => s + (p.unreconciledCount ?? 0), 0),
    overdue: ps.reduce((s, p) => s + (p.overdueCount ?? 0), 0),
    unfolded: ps.filter(isPartnerUnfolded).length,
  };
});

const canOpenLine = (l: PartnerLedgerLineDto) =>
  Boolean(l.source.id) && (l.source.kind === 'INVOICE' || l.source.kind === 'PAYMENT' || (!inInvoicing.value && l.source.kind === 'MANUAL'));

function openSource(l: PartnerLedgerLineDto) {
  const { kind, id } = l.source;
  if (!id) return;
  const title = l.reference || l.entryNumber;
  if (kind === 'INVOICE') void openRoute(`/invoicing/invoices/${id}`, title);
  else if (kind === 'PAYMENT') void openRoute(`/invoicing/payments/${id}`, title);
  else if (kind === 'MANUAL' && !inInvoicing.value) nav.openEntry({ id, entryNumber: l.entryNumber });
}

function toggleHighlightMatch(code: string | null | undefined) {
  if (!code) return;
  highlightedMatch.value = highlightedMatch.value === code ? null : code;
}

function onExport(format: 'pdf' | 'xlsx' | 'csv') {
  if (format === 'csv') return;
  const url = accountingApi.partnerLedgerExportUrl({
    format,
    side: side.value,
    partnerIds: selectedPartnerIds.value.length ? selectedPartnerIds.value : undefined,
    journalIds: selectedJournalIds.value.length ? selectedJournalIds.value : undefined,
    unreconciled: unreconciledOnly.value || undefined,
    search: search.value || undefined,
    dateFrom: dateFrom.value || undefined,
    dateTo: dateTo.value || undefined,
    rounding: rounding.value,
    unfoldAll: unfoldAll.value,
    hideZero: hideZero.value,
    unfolded: unfoldedPartners.value,
  });
  window.open(url, '_blank', 'noopener');
}
</script>

<template>
  <div class="plg-root">
    <ReportRangeToolbar
      v-model:date-from="dateFrom"
      v-model:date-to="dateTo"
      v-model:search="search"
      v-model:selected-journal-ids="selectedJournalIds"
      v-model:rounding="rounding"
      default-preset="year"
      search-placeholder="Search partner, entry, reference or match…"
      :journals="journals"
      :options="options"
      :currency-symbol="currencySymbol"
      :unposted-entries-count="data?.unpostedEntriesCount ?? 0"
      :export-disabled="!data"
      @toggle-option="onToggleOption"
      @export="onExport"
    >
      <template #extra-filters>
        <!-- Odoo 19 Account Filter: Trade Partners / Receivable / Payable -->
        <v-menu location="bottom start">
          <template #activator="{ props: menuProps }">
            <v-btn v-bind="menuProps" variant="outlined" prepend-icon="mdi-account-cash-outline" append-icon="mdi-menu-down">
              {{ sideButtonLabel }}
            </v-btn>
          </template>
          <v-card class="plg-menu-card" min-width="210">
            <v-list density="compact" class="py-1">
              <v-list-item
                v-for="opt in SIDE_OPTIONS"
                :key="opt.value"
                :active="side === opt.value"
                @click="side = opt.value"
              >
                <template #prepend>
                  <v-icon :icon="side === opt.value ? 'mdi-check' : ''" size="16" class="mr-2" />
                </template>
                <v-list-item-title>{{ opt.label }}</v-list-item-title>
              </v-list-item>
            </v-list>
          </v-card>
        </v-menu>

        <!-- Odoo 19 Multi-Partner Filter -->
        <v-menu :close-on-content-click="false" location="bottom start">
          <template #activator="{ props: menuProps }">
            <v-btn v-bind="menuProps" variant="outlined" prepend-icon="mdi-account-multiple-outline" append-icon="mdi-menu-down">
              {{ partnerButtonLabel }}
            </v-btn>
          </template>
          <v-card class="plg-menu-card" min-width="280" max-height="380">
            <div class="pa-2">
              <input
                v-model="partnerMenuSearch"
                type="search"
                class="plg-menu-search"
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
      </template>
    </ReportRangeToolbar>

    <v-alert v-if="req.error.value" type="error" variant="tonal" density="compact" class="mb-4">
      {{ req.error.value }}
    </v-alert>

    <LoadingState v-if="req.loading.value && !data" :rows="8" :columns="6" />

    <template v-else-if="data">
      <!-- Partner Exposure Telemetry Strip -->
      <section class="wp-stat-strip plg-kpis mb-4" aria-label="Partner ledger summary">
        <div class="wp-stat">
          <div class="plg-stat-top">
            <span class="wp-stat-label">Active partners</span>
            <span v-if="totals.overdue > 0" class="plg-pill is-err">{{ totals.overdue }} overdue</span>
            <span v-else-if="totals.unreconciled > 0" class="plg-pill">{{ totals.unreconciled }} open</span>
          </div>
          <span class="wp-stat-value">{{ visiblePartners.length }}</span>
          <span class="wp-stat-hint">{{ totals.unfolded }} unfolded · click a row to expand ledger</span>
        </div>
        <div class="wp-stat">
          <span class="wp-stat-label">Period debit</span>
          <span class="wp-stat-value">{{ currencySymbol }} {{ fmtVal(totals.debit) }}</span>
          <span class="wp-stat-hint">Invoices &amp; outbound settlements</span>
        </div>
        <div class="wp-stat">
          <span class="wp-stat-label">Period credit</span>
          <span class="wp-stat-value">{{ currencySymbol }} {{ fmtVal(totals.credit) }}</span>
          <span class="wp-stat-hint">Bills, credit notes &amp; receipts</span>
        </div>
        <div class="wp-stat">
          <span class="wp-stat-label">Net partner exposure</span>
          <span class="wp-stat-value" :class="{ alert: isNegative(totals.closing) }">
            {{ currencySymbol }} {{ fmtVal(totals.closing) }}
          </span>
          <span class="wp-stat-hint">
            {{ unreconciledOnly ? 'Open unreconciled residual balance' : 'Receivable (+) minus payable (−)' }}
          </span>
        </div>
      </section>

      <div v-if="highlightedMatch" class="plg-match-banner mb-3">
        <span>Highlighting allocation match <strong>{{ highlightedMatch }}</strong></span>
        <v-btn variant="text" size="x-small" color="primary" @click="highlightedMatch = null">Clear highlight</v-btn>
      </div>

      <EmptyState
        v-if="!visiblePartners.length"
        icon="mdi-account-details-outline"
        title="No partner movements"
        description="No partner control-account entries match your selected period and options."
      />

      <!-- Full-Width Odoo 19 Partner Ledger Table -->
      <div v-else class="wp-table-scroll plg-sheet">
        <v-table class="wp-table plg-table">
          <thead>
            <tr>
              <th scope="col" class="plg-col-partner">
                Partner / Entry
                <span v-if="activeRounding.note" class="wp-muted ml-2">({{ activeRounding.note }})</span>
              </th>
              <th scope="col" class="plg-col-journal">Journal</th>
              <th scope="col" class="plg-col-acc">Account</th>
              <th scope="col" class="plg-col-date">Invoice Date</th>
              <th scope="col" class="plg-col-date">Due Date</th>
              <th scope="col" class="plg-col-match">Matching</th>
              <th scope="col" class="plg-col-num">Debit</th>
              <th scope="col" class="plg-col-num">Credit</th>
              <th scope="col" class="plg-col-num">Balance</th>
            </tr>
          </thead>

          <tbody v-for="p in visiblePartners" :key="p.partnerId">
            <!-- Folded / Unfolded Partner Header Row -->
            <tr
              class="plg-partner-row wp-clickable"
              :class="{ 'is-open': isPartnerUnfolded(p) }"
              tabindex="0"
              :aria-expanded="isPartnerUnfolded(p)"
              @click="togglePartner(p)"
              @keydown.enter.prevent="togglePartner(p)"
              @keydown.space.prevent="togglePartner(p)"
            >
              <td colspan="6">
                <div class="plg-partner-cell">
                  <div class="plg-partner-main">
                    <v-icon
                      :icon="isPartnerUnfolded(p) ? 'mdi-menu-down' : 'mdi-menu-right'"
                      size="18"
                      class="plg-caret"
                      aria-hidden="true"
                    />
                    <span class="wp-strong">{{ p.partnerName }}</span>
                    <span class="plg-count-tag">{{ p.lines.length }} item(s)</span>
                    <span v-if="(p.overdueCount ?? 0) > 0" class="plg-pill is-err">
                      {{ p.overdueCount }} overdue
                    </span>
                    <span v-else-if="(p.unreconciledCount ?? 0) > 0" class="plg-pill">
                      {{ p.unreconciledCount }} open
                    </span>
                  </div>
                  <span class="plg-bar-track" aria-hidden="true">
                    <span
                      class="plg-bar-fill"
                      :class="{ 'is-payable': isNegative(p.closingBalance) }"
                      :style="{ width: `${exposurePct(p)}%` }"
                    />
                  </span>
                </div>
              </td>
              <td class="wp-num wp-strong" :class="{ 'is-zero': isZeroVal(p.periodDebit) }">
                {{ fmtVal(p.periodDebit) }}
              </td>
              <td class="wp-num wp-strong" :class="{ 'is-zero': isZeroVal(p.periodCredit) }">
                {{ fmtVal(p.periodCredit) }}
              </td>
              <td
                class="wp-num wp-strong"
                :class="{ 'wp-negative': isNegative(p.closingBalance), 'is-zero': isZeroVal(p.closingBalance) }"
              >
                {{ fmtVal(p.closingBalance) }}
              </td>
            </tr>

            <!-- Unfolded Partner Items -->
            <template v-if="isPartnerUnfolded(p)">
              <tr v-if="!isZeroVal(p.openingBalance)" class="plg-init-row">
                <td class="plg-indent wp-muted" colspan="6">Initial Balance</td>
                <td class="wp-num">{{ Number(p.openingBalance) > 0 ? fmtVal(p.openingBalance) : '' }}</td>
                <td class="wp-num">{{ Number(p.openingBalance) < 0 ? fmtVal(Math.abs(Number(p.openingBalance))) : '' }}</td>
                <td class="wp-num" :class="{ 'wp-negative': isNegative(p.openingBalance) }">
                  {{ fmtVal(p.openingBalance) }}
                </td>
              </tr>

              <tr
                v-for="l in visibleLinesOf(p)"
                :key="l.entryLineId"
                class="plg-item-row"
                :class="{
                  'wp-clickable': canOpenLine(l),
                  'is-match-hl': Boolean(highlightedMatch && l.matchingNumber === highlightedMatch),
                }"
                :tabindex="canOpenLine(l) ? 0 : undefined"
                @click="openSource(l)"
                @keydown.enter.prevent="openSource(l)"
              >
                <td class="plg-indent">
                  <div class="plg-entry-wrap">
                    <span class="wp-code">{{ l.reference || l.entryNumber }}</span>
                    <span v-if="l.label && l.label !== l.reference" class="plg-label-sub" :title="l.label">
                      {{ l.label }}
                    </span>
                    <button v-if="canOpenLine(l)" type="button" class="plg-open-pill" @click.stop="openSource(l)">
                      Open
                    </button>
                  </div>
                </td>
                <td>
                  <span class="plg-jcode">{{ l.journalCode }}</span>
                </td>
                <td class="plg-acc-cell" :title="`${l.accountCode} ${l.accountName}`">
                  <span class="wp-code">{{ l.accountCode }}</span> {{ l.accountName }}
                </td>
                <td class="wp-num">{{ fmtShortDate(l.invoiceDate || l.date) }}</td>
                <td class="wp-num">
                  <span v-if="l.dueDate" :class="{ 'wp-negative wp-strong': l.isOverdue }">
                    {{ fmtShortDate(l.dueDate) }}
                  </span>
                  <span v-if="l.isOverdue" class="plg-overdue-dot" title="Past due and unsettled">Due</span>
                </td>
                <td>
                  <button
                    v-if="l.matchingNumber"
                    type="button"
                    class="plg-match-badge"
                    :class="{
                      'is-partial': l.matchingNumber === 'P',
                      'is-rev': l.matchingNumber.startsWith('REV'),
                      'is-active': highlightedMatch === l.matchingNumber,
                    }"
                    :title="`Filter matching group ${l.matchingNumber}`"
                    @click.stop="toggleHighlightMatch(l.matchingNumber)"
                  >
                    {{ l.matchingNumber }}
                  </button>
                </td>
                <td class="wp-num">{{ fmtVal(l.debit, true) }}</td>
                <td class="wp-num">{{ fmtVal(l.credit, true) }}</td>
                <td class="wp-num" :class="{ 'wp-negative': isNegative(l.runningBalance) }">
                  {{ fmtVal(l.runningBalance) }}
                </td>
              </tr>
            </template>
          </tbody>

          <tfoot>
            <tr class="plg-foot">
              <td colspan="6">Total Partner Ledger</td>
              <td class="wp-num">{{ fmtVal(totals.debit) }}</td>
              <td class="wp-num">{{ fmtVal(totals.credit) }}</td>
              <td class="wp-num" :class="{ 'wp-negative': isNegative(totals.closing) }">
                {{ fmtVal(totals.closing) }}
              </td>
            </tr>
          </tfoot>
        </v-table>
      </div>
    </template>
  </div>
</template>

<style scoped>
.plg-root,
.plg-sheet {
  width: 100%;
}

.plg-kpis .wp-stat {
  cursor: default;
}

.plg-kpis .wp-stat:hover {
  background: none;
}

.plg-stat-top {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
}

.plg-pill {
  display: inline-flex;
  align-items: center;
  padding: 1px 7px;
  border-radius: var(--erp-radius-sm);
  background: var(--erp-surface-raised);
  color: var(--erp-text-secondary);
  font-size: 11px;
  font-weight: 600;
}

.plg-pill.is-err {
  background: var(--erp-status-error-bg);
  color: var(--erp-status-error);
}

.plg-menu-card {
  border: 1px solid var(--erp-border);
  box-shadow: var(--erp-shadow-md);
}

.plg-menu-search {
  width: 100%;
  height: 30px;
  padding: 0 8px;
  border: 1px solid var(--erp-border-strong);
  border-radius: var(--erp-radius-sm);
  background: var(--erp-surface);
  color: var(--erp-text-primary);
  font: inherit;
  font-size: 12px;
}

.plg-match-banner {
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: 6px 12px;
  border: 1px solid var(--erp-border);
  border-radius: var(--erp-radius-md);
  background: var(--erp-primary-soft);
  font-size: 12.5px;
}

.plg-table {
  --wp-min-width: 980px;
  --wp-th-bg: var(--erp-surface-raised);
}

.plg-col-partner {
  min-width: 240px;
}

.plg-col-journal {
  width: 82px;
}

.plg-col-acc {
  width: 190px;
}

.plg-col-date {
  width: 112px;
}

.plg-col-match {
  width: 92px;
}

.plg-col-num {
  width: 142px;
}

.plg-partner-row td {
  background-color: var(--erp-surface);
}

.plg-partner-row.is-open td {
  background-color: var(--erp-background);
}

.plg-partner-cell {
  display: flex;
  flex-direction: column;
  gap: 4px;
}

.plg-partner-main {
  display: inline-flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 6px;
}

.plg-caret {
  margin-left: -4px;
  color: var(--erp-text-secondary);
}

.plg-count-tag {
  color: var(--erp-text-muted);
  font-size: 11.5px;
}

.plg-bar-track {
  display: block;
  max-width: 170px;
  height: 3px;
  margin-left: 18px;
  border-radius: 2px;
  background: var(--erp-divider);
  overflow: hidden;
}

.plg-bar-fill {
  display: block;
  height: 100%;
  border-radius: 2px;
  background: var(--erp-action);
  opacity: 0.72;
}

.plg-bar-fill.is-payable {
  background: var(--erp-status-warning);
}

.plg-indent {
  padding-left: 34px !important;
}

.plg-init-row td {
  font-size: 12px;
  background-color: var(--erp-surface);
}

.plg-item-row td {
  font-size: 12.5px;
}

.plg-item-row.is-match-hl td {
  background-color: var(--erp-primary-soft) !important;
}

.plg-entry-wrap {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  max-width: 300px;
}

.plg-label-sub {
  color: var(--erp-text-secondary);
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.plg-open-pill {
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
  flex-shrink: 0;
  transition: opacity 0.12s ease;
}

.plg-open-pill:hover {
  background: var(--erp-primary-soft);
}

tr:hover .plg-open-pill,
tr:focus-within .plg-open-pill {
  opacity: 1;
}

.plg-jcode {
  padding: 1px 5px;
  border-radius: var(--erp-radius-sm);
  background: var(--erp-surface-raised);
  color: var(--erp-text-secondary);
  font-size: 11px;
  font-weight: 600;
}

.plg-acc-cell {
  max-width: 190px;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.plg-overdue-dot {
  margin-left: 4px;
  padding: 0 5px;
  border-radius: var(--erp-radius-sm);
  background: var(--erp-status-error-bg);
  color: var(--erp-status-error);
  font-size: 10.5px;
  font-weight: 600;
}

.plg-match-badge {
  display: inline-flex;
  align-items: center;
  padding: 1px 7px;
  border: 1px solid transparent;
  border-radius: var(--erp-radius-sm);
  background: var(--erp-status-success-bg);
  color: var(--erp-status-success);
  font: inherit;
  font-size: 11px;
  font-weight: 700;
  cursor: pointer;
}

.plg-match-badge.is-partial {
  background: var(--erp-status-warning-bg);
  color: var(--erp-status-warning);
}

.plg-match-badge.is-rev {
  background: var(--erp-status-info-bg);
  color: var(--erp-status-info);
}

.plg-match-badge.is-active {
  border-color: var(--erp-action);
}

.plg-foot td {
  border-top: 1.5px solid var(--erp-border-strong) !important;
  background-color: var(--erp-surface-raised);
  font-weight: 700;
}

.is-zero {
  color: var(--erp-text-muted) !important;
  font-weight: 400 !important;
}
</style>
