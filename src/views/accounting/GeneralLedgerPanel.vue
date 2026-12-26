<script setup lang="ts">
import { computed, onMounted, reactive, ref, watch } from 'vue';
import { useRoute } from 'vue-router';
import {
  formatBalanceSheetAmount,
  roundingUnitLabel,
  type BalanceSheetRounding,
  type FinancialJournalDto,
  type LedgerLineDto,
  type TrialBalanceDto,
  type TrialBalanceRowDto,
} from '@nusa-erp/core-manifest';
import LoadingState from '@/components/common/LoadingState.vue';
import EmptyState from '@/components/common/EmptyState.vue';
import { useRequest } from '@/composables/useRequest';
import { useRouteTab } from '@/composables/useRouteTab';
import { accountingApi } from '@/features/accounting/api/accounting.service';
import { useAccountingNavigation } from '@/features/accounting/composables/useAccountingNavigation';
import { monthStartIso, todayIso } from '@/features/accounting/accounting.meta';
import { invoicingApi } from '@/features/invoicing/api/invoicing.service';
import ReportRangeToolbar, { type ReportOptionToggle } from './ReportRangeToolbar.vue';

const PAGE = 200;
const route = useRoute();
const nav = useAccountingNavigation();
const openRoute = useRouteTab();
const inInvoicing = computed(() => route.path.startsWith('/invoicing'));

const q = route.query as Record<string, string | undefined>;
const dateFrom = ref(q.dateFrom ?? monthStartIso());
const dateTo = ref(q.dateTo ?? todayIso());

const initialJournals = () => {
  if (q.journalIds) return q.journalIds.split(',').map((s) => s.trim()).filter(Boolean);
  if (q.journalId) return [q.journalId];
  return [];
};
const journals = ref<FinancialJournalDto[]>([]);
const selectedJournalIds = ref<string[]>(initialJournals());
const focusedAccountId = ref<string | null>(q.accountId ?? null);
const accountMenuSearch = ref('');

const rounding = ref<BalanceSheetRounding>('decimals');
const unfoldAll = ref(false);
const hideZero = ref(false);
const search = ref('');

interface UnfoldedAccountState {
  opening: string;
  lines: LedgerLineDto[];
  total: number;
  page: number;
  loading: boolean;
  error: string | null;
}
const unfolded = reactive<Record<string, UnfoldedAccountState>>({});

onMounted(async () => {
  try {
    journals.value = (await invoicingApi.getJournals()).filter((j) => j.isActive);
  } catch {
    journals.value = [];
  }
});

const tbReq = useRequest(() =>
  accountingApi.getTrialBalance(dateFrom.value || undefined, dateTo.value || undefined, {
    journalIds: selectedJournalIds.value.length ? selectedJournalIds.value : undefined,
  }),
);
const tbData = computed(() => tbReq.data.value as TrialBalanceDto | null);

async function loadAccount(accountId: string, page = 1) {
  if (!accountId) return;
  unfolded[accountId] ??= { opening: '0.00', lines: [], total: 0, page: 0, loading: false, error: null };
  const state = unfolded[accountId]!;
  state.loading = true;
  state.error = null;
  try {
    const res = await accountingApi.getLedger({
      accountId,
      journalIds: selectedJournalIds.value.length ? selectedJournalIds.value.join(',') : undefined,
      dateFrom: dateFrom.value || undefined,
      dateTo: dateTo.value || undefined,
      page,
      limit: PAGE,
    });
    state.opening = res.openingBalance;
    state.lines = page === 1 ? res.lines.items : [...state.lines, ...res.lines.items];
    state.total = res.lines.total;
    state.page = page;
  } catch (err) {
    state.error = err instanceof Error ? err.message : 'Could not load journal items';
  } finally {
    state.loading = false;
  }
}

const balanceOf = (r: TrialBalanceRowDto) => Number(r.endBalance ?? Number(r.closingDebit) - Number(r.closingCredit));
const initialOf = (r: TrialBalanceRowDto) => Number(r.initialBalance ?? Number(r.openingDebit) - Number(r.openingCredit));

const allAccounts = computed(() => (tbData.value?.rows ?? []).filter((r) => Boolean(r.accountId)));
const filteredMenuAccounts = computed(() => {
  const t = accountMenuSearch.value.trim().toLowerCase();
  return t ? allAccounts.value.filter((a) => `${a.code} ${a.name}`.toLowerCase().includes(t)) : allAccounts.value;
});

const visibleRows = computed(() => {
  const term = search.value.trim().toLowerCase();
  return (tbData.value?.rows ?? []).filter((r) => {
    if (focusedAccountId.value && r.accountId !== focusedAccountId.value) return false;
    const endBal = balanceOf(r);
    const hasMove = Number(r.periodDebit) !== 0 || Number(r.periodCredit) !== 0;
    if (hideZero.value && Math.abs(endBal) < 0.005 && !hasMove) return false;
    if (!hasMove && Math.abs(endBal) < 0.005 && !unfolded[r.accountId]) return false;
    if (!term) return true;
    if (`${r.code} ${r.name}`.toLowerCase().includes(term)) return true;
    const u = unfolded[r.accountId];
    return Boolean(u?.lines.some((l) => `${l.entryNumber} ${l.reference} ${l.label} ${l.partnerName ?? ''}`.toLowerCase().includes(term)));
  });
});

async function unfoldVisibleAccounts() {
  const ids = visibleRows.value.map((r) => r.accountId).filter((id): id is string => Boolean(id) && !unfolded[id]);
  for (let i = 0; i < ids.length; i += 6) {
    await Promise.all(ids.slice(i, i + 6).map((id) => loadAccount(id, 1)));
  }
}

watch(
  [dateFrom, dateTo, selectedJournalIds],
  async () => {
    await tbReq.run();
    const openIds = Object.keys(unfolded);
    if (unfoldAll.value) {
      for (const id of openIds) delete unfolded[id];
      await unfoldVisibleAccounts();
    } else {
      await Promise.all(openIds.map((id) => loadAccount(id, 1)));
    }
  },
  { immediate: true, deep: true },
);

if (focusedAccountId.value) {
  void loadAccount(focusedAccountId.value, 1);
}

function selectFocusedAccount(id: string | null) {
  focusedAccountId.value = id;
  if (id && !unfolded[id]) void loadAccount(id, 1);
}

function toggleAccount(accountId: string) {
  if (!accountId) return;
  if (unfolded[accountId]) {
    delete unfolded[accountId];
    unfoldAll.value = false;
  } else {
    void loadAccount(accountId, 1);
  }
}

const options = computed<ReportOptionToggle[]>(() => [
  { key: 'unfoldAll', label: 'Unfold All', active: unfoldAll.value },
  { key: 'hideZero', label: 'Hide lines at 0', active: hideZero.value, dividerBefore: true },
]);

async function onToggleOption(key: string) {
  if (key === 'unfoldAll') {
    unfoldAll.value = !unfoldAll.value;
    if (unfoldAll.value) {
      await unfoldVisibleAccounts();
    } else {
      for (const id of Object.keys(unfolded)) delete unfolded[id];
    }
  } else if (key === 'hideZero') {
    hideZero.value = !hideZero.value;
  }
}

const currencySymbol = computed(() => tbData.value?.currencySymbol || 'Rp');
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

const maxTurnover = computed(() => {
  const vals = visibleRows.value.map((r) => Math.max(Math.abs(balanceOf(r)), Number(r.periodDebit) + Number(r.periodCredit)));
  return Math.max(1, ...vals);
});
const turnoverPct = (r: TrialBalanceRowDto) =>
  Math.min(100, Math.round((Math.max(Math.abs(balanceOf(r)), Number(r.periodDebit) + Number(r.periodCredit)) / maxTurnover.value) * 100));

const totalDebit = computed(() => visibleRows.value.reduce((s, r) => s + Number(r.periodDebit), 0));
const totalCredit = computed(() => visibleRows.value.reduce((s, r) => s + Number(r.periodCredit), 0));
const totalBalance = computed(() => visibleRows.value.reduce((s, r) => s + balanceOf(r), 0));
const unfoldedCount = computed(() => visibleRows.value.filter((r) => Boolean(unfolded[r.accountId])).length);

const focusedAccountLabel = computed(() => {
  if (!focusedAccountId.value) return 'All Accounts';
  const found = allAccounts.value.find((a) => a.accountId === focusedAccountId.value);
  return found ? `${found.code} ${found.name}` : '1 Account';
});

const canOpenLine = (l: LedgerLineDto) =>
  Boolean(l.source.id) && (l.source.kind === 'INVOICE' || l.source.kind === 'PAYMENT' || (!inInvoicing.value && l.source.kind === 'MANUAL'));

function openSource(l: LedgerLineDto) {
  const { kind, id } = l.source;
  if (!id) return;
  const title = l.reference || l.entryNumber;
  if (kind === 'INVOICE') void openRoute(`/invoicing/invoices/${id}`, title);
  else if (kind === 'PAYMENT') void openRoute(`/invoicing/payments/${id}`, title);
  else if (kind === 'MANUAL' && !inInvoicing.value) nav.openEntry({ id, entryNumber: l.entryNumber });
}

function sourceTag(l: LedgerLineDto): string | null {
  if (l.source.kind === 'INVOICE') return 'Document';
  if (l.source.kind === 'PAYMENT') return 'Payment';
  if (l.source.kind === 'MANUAL') return 'Manual';
  return null;
}

function filteredLinesOf(accountId: string): LedgerLineDto[] {
  const list = unfolded[accountId]?.lines ?? [];
  const term = search.value.trim().toLowerCase();
  if (!term) return list;
  const acc = visibleRows.value.find((r) => r.accountId === accountId);
  if (acc && `${acc.code} ${acc.name}`.toLowerCase().includes(term)) return list;
  return list.filter((l) => `${l.entryNumber} ${l.reference} ${l.label} ${l.partnerName ?? ''}`.toLowerCase().includes(term));
}

function onExport(format: 'pdf' | 'xlsx' | 'csv') {
  if (format === 'csv') return;
  const url = accountingApi.generalLedgerExportUrl({
    format,
    dateFrom: dateFrom.value || undefined,
    dateTo: dateTo.value || undefined,
    journalIds: selectedJournalIds.value.length ? selectedJournalIds.value : undefined,
    accountId: focusedAccountId.value || undefined,
    rounding: rounding.value,
    unfoldAll: unfoldAll.value,
    hideZero: hideZero.value,
    unfolded: Object.keys(unfolded),
    search: search.value || undefined,
  });
  window.open(url, '_blank', 'noopener');
}
</script>

<template>
  <div class="gl-root">
    <ReportRangeToolbar
      v-model:date-from="dateFrom"
      v-model:date-to="dateTo"
      v-model:search="search"
      v-model:selected-journal-ids="selectedJournalIds"
      v-model:rounding="rounding"
      default-preset="month"
      search-placeholder="Search account, entry, label or partner…"
      :journals="journals"
      :options="options"
      :currency-symbol="currencySymbol"
      :unposted-entries-count="tbData?.unpostedEntriesCount ?? 0"
      :export-disabled="!tbData"
      @toggle-option="onToggleOption"
      @export="onExport"
    >
      <template #extra-filters>
        <v-menu :close-on-content-click="false" location="bottom start">
          <template #activator="{ props: menuProps }">
            <v-btn v-bind="menuProps" variant="outlined" prepend-icon="mdi-file-tree-outline" append-icon="mdi-menu-down">
              {{ focusedAccountLabel }}
            </v-btn>
          </template>
          <v-card class="gl-menu-card" min-width="290" max-height="380">
            <div class="pa-2">
              <input
                v-model="accountMenuSearch"
                type="search"
                class="gl-menu-search"
                placeholder="Filter account…"
                aria-label="Filter account"
              />
            </div>
            <v-divider />
            <v-list density="compact" class="py-1">
              <v-list-item :active="!focusedAccountId" @click="selectFocusedAccount(null)">
                <template #prepend>
                  <v-icon :icon="!focusedAccountId ? 'mdi-check' : ''" size="16" class="mr-2" />
                </template>
                <v-list-item-title>All Accounts</v-list-item-title>
              </v-list-item>
              <v-divider v-if="filteredMenuAccounts.length" class="my-1" />
              <v-list-item
                v-for="a in filteredMenuAccounts"
                :key="a.accountId"
                :active="focusedAccountId === a.accountId"
                @click="selectFocusedAccount(a.accountId)"
              >
                <template #prepend>
                  <v-icon :icon="focusedAccountId === a.accountId ? 'mdi-check' : ''" size="16" class="mr-2" />
                </template>
                <v-list-item-title>{{ a.code }} {{ a.name }}</v-list-item-title>
              </v-list-item>
            </v-list>
          </v-card>
        </v-menu>
      </template>
    </ReportRangeToolbar>

    <v-alert v-if="tbReq.error.value" type="error" variant="tonal" density="compact" class="mb-4">
      {{ tbReq.error.value }}
    </v-alert>

    <LoadingState v-if="tbReq.loading.value && !tbData" :rows="8" :columns="5" />

    <template v-else-if="tbData">
      <!-- General Ledger Telemetry Strip -->
      <section class="wp-stat-strip gl-kpis mb-4" aria-label="General ledger summary">
        <div class="wp-stat">
          <span class="wp-stat-label">Active accounts</span>
          <span class="wp-stat-value">{{ visibleRows.length }}</span>
          <span class="wp-stat-hint">{{ unfoldedCount }} unfolded · click any account to inspect items</span>
        </div>
        <div class="wp-stat">
          <span class="wp-stat-label">Period debit</span>
          <span class="wp-stat-value">{{ currencySymbol }} {{ fmtVal(totalDebit) }}</span>
          <span class="wp-stat-hint">{{ fmtShortDate(dateFrom) }} – {{ fmtShortDate(dateTo) }}</span>
        </div>
        <div class="wp-stat">
          <span class="wp-stat-label">Period credit</span>
          <span class="wp-stat-value">{{ currencySymbol }} {{ fmtVal(totalCredit) }}</span>
          <span class="wp-stat-hint">Posted journal movements</span>
        </div>
        <div class="wp-stat">
          <span class="wp-stat-label">Closing net balance</span>
          <span class="wp-stat-value" :class="{ alert: isNegative(totalBalance) }">
            {{ currencySymbol }} {{ fmtVal(totalBalance) }}
          </span>
          <span class="wp-stat-hint">Debit minus credit across shown accounts</span>
        </div>
      </section>

      <EmptyState
        v-if="!visibleRows.length"
        icon="mdi-book-open-page-variant-outline"
        title="No movements"
        description="No account has movements or a balance matching your current filters."
      />

      <!-- Full-Width Odoo 19 General Ledger Table -->
      <div v-else class="wp-table-scroll gl-sheet">
        <v-table class="wp-table gl-table">
          <thead>
            <tr>
              <th scope="col" class="gl-col-acc">
                Account / Entry
                <span v-if="activeRounding.note" class="wp-muted ml-2">({{ activeRounding.note }})</span>
              </th>
              <th scope="col" class="gl-col-date">Date</th>
              <th scope="col" class="gl-col-comm">Communication</th>
              <th scope="col" class="gl-col-partner">Partner</th>
              <th scope="col" class="gl-col-num">Debit</th>
              <th scope="col" class="gl-col-num">Credit</th>
              <th scope="col" class="gl-col-num">Balance</th>
            </tr>
          </thead>

          <tbody v-for="r in visibleRows" :key="r.accountId || r.name">
            <!-- Folded / Unfolded Account Header Row -->
            <tr
              class="gl-acc-row"
              :class="{ 'wp-clickable': Boolean(r.accountId), 'is-open': Boolean(unfolded[r.accountId]) }"
              :tabindex="r.accountId ? 0 : undefined"
              :aria-expanded="r.accountId ? Boolean(unfolded[r.accountId]) : undefined"
              @click="r.accountId && toggleAccount(r.accountId)"
              @keydown.enter.prevent="r.accountId && toggleAccount(r.accountId)"
              @keydown.space.prevent="r.accountId && toggleAccount(r.accountId)"
            >
              <td colspan="4">
                <div class="gl-acc-cell">
                  <div class="gl-acc-title">
                    <v-icon
                      v-if="r.accountId"
                      :icon="unfolded[r.accountId] ? 'mdi-menu-down' : 'mdi-menu-right'"
                      size="18"
                      class="gl-caret"
                      aria-hidden="true"
                    />
                    <span v-if="r.code" class="wp-code mr-1">{{ r.code }}</span>
                    <span class="wp-strong">{{ r.name }}</span>
                    <span v-if="unfolded[r.accountId] && !unfolded[r.accountId]!.loading" class="gl-count-pill">
                      {{ unfolded[r.accountId]!.total }} item(s)
                    </span>
                  </div>
                  <span class="gl-bar-track" aria-hidden="true">
                    <span class="gl-bar-fill" :style="{ width: `${turnoverPct(r)}%` }" />
                  </span>
                </div>
              </td>
              <td class="wp-num wp-strong" :class="{ 'is-zero': isZeroVal(r.periodDebit) }">
                {{ fmtVal(r.periodDebit) }}
              </td>
              <td class="wp-num wp-strong" :class="{ 'is-zero': isZeroVal(r.periodCredit) }">
                {{ fmtVal(r.periodCredit) }}
              </td>
              <td
                class="wp-num wp-strong"
                :class="{ 'wp-negative': isNegative(balanceOf(r)), 'is-zero': isZeroVal(balanceOf(r)) }"
              >
                {{ fmtVal(balanceOf(r)) }}
              </td>
            </tr>

            <!-- Unfolded Journal Items -->
            <template v-if="r.accountId && unfolded[r.accountId]">
              <tr v-if="Math.abs(initialOf(r)) >= 0.005 || Number(unfolded[r.accountId]!.opening) !== 0" class="gl-init-row">
                <td class="gl-indent wp-muted" colspan="4">Initial Balance</td>
                <td class="wp-num">{{ Number(unfolded[r.accountId]!.opening) > 0 ? fmtVal(unfolded[r.accountId]!.opening) : '' }}</td>
                <td class="wp-num">{{ Number(unfolded[r.accountId]!.opening) < 0 ? fmtVal(Math.abs(Number(unfolded[r.accountId]!.opening))) : '' }}</td>
                <td class="wp-num" :class="{ 'wp-negative': isNegative(unfolded[r.accountId]!.opening) }">
                  {{ fmtVal(unfolded[r.accountId]!.opening) }}
                </td>
              </tr>

              <tr
                v-for="l in filteredLinesOf(r.accountId)"
                :key="l.entryLineId"
                class="gl-item-row"
                :class="{ 'wp-clickable': canOpenLine(l) }"
                :tabindex="canOpenLine(l) ? 0 : undefined"
                @click="openSource(l)"
                @keydown.enter.prevent="openSource(l)"
              >
                <td class="gl-indent">
                  <div class="gl-entry-cell">
                    <span class="wp-code">{{ l.entryNumber }}</span>
                    <span class="gl-jcode">{{ l.journalCode }}</span>
                    <span v-if="sourceTag(l)" class="gl-src-tag">{{ sourceTag(l) }}</span>
                    <button v-if="canOpenLine(l)" type="button" class="gl-open-pill" @click.stop="openSource(l)">
                      Open
                    </button>
                  </div>
                </td>
                <td class="wp-num">{{ fmtShortDate(l.date) }}</td>
                <td class="gl-comm-cell">{{ l.label || l.reference }}</td>
                <td>{{ l.partnerName || '' }}</td>
                <td class="wp-num">{{ fmtVal(l.debit, true) }}</td>
                <td class="wp-num">{{ fmtVal(l.credit, true) }}</td>
                <td class="wp-num" :class="{ 'wp-negative': isNegative(l.runningBalance) }">
                  {{ fmtVal(l.runningBalance) }}
                </td>
              </tr>

              <tr
                v-if="
                  unfolded[r.accountId]!.loading ||
                  unfolded[r.accountId]!.error ||
                  unfolded[r.accountId]!.lines.length < unfolded[r.accountId]!.total
                "
                class="gl-item-row"
              >
                <td class="gl-indent" colspan="7">
                  <span v-if="unfolded[r.accountId]!.loading" class="wp-muted">Loading journal items…</span>
                  <span v-else-if="unfolded[r.accountId]!.error" class="wp-negative">{{ unfolded[r.accountId]!.error }}</span>
                  <v-btn
                    v-else
                    variant="text"
                    size="small"
                    color="primary"
                    @click.stop="loadAccount(r.accountId, unfolded[r.accountId]!.page + 1)"
                  >
                    Load more ({{ unfolded[r.accountId]!.total - unfolded[r.accountId]!.lines.length }} remaining)
                  </v-btn>
                </td>
              </tr>
            </template>
          </tbody>

          <tfoot>
            <tr class="gl-foot">
              <td colspan="4">Total General Ledger</td>
              <td class="wp-num">{{ fmtVal(totalDebit) }}</td>
              <td class="wp-num">{{ fmtVal(totalCredit) }}</td>
              <td class="wp-num" :class="{ 'wp-negative': isNegative(totalBalance) }">
                {{ fmtVal(totalBalance) }}
              </td>
            </tr>
          </tfoot>
        </v-table>
      </div>
    </template>
  </div>
</template>

<style scoped>
.gl-root,
.gl-sheet {
  width: 100%;
}

.gl-kpis .wp-stat {
  cursor: default;
}

.gl-kpis .wp-stat:hover {
  background: none;
}

.gl-menu-card {
  border: 1px solid var(--erp-border);
  box-shadow: var(--erp-shadow-md);
}

.gl-menu-search {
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

.gl-table {
  --wp-min-width: 860px;
  --wp-th-bg: var(--erp-surface-raised);
}

.gl-col-acc {
  min-width: 240px;
}

.gl-col-date {
  width: 112px;
}

.gl-col-comm {
  min-width: 210px;
}

.gl-col-partner {
  width: 180px;
}

.gl-col-num {
  width: 148px;
}

.gl-acc-row td {
  background-color: var(--erp-surface);
}

.gl-acc-row.is-open td {
  background-color: var(--erp-background);
}

.gl-acc-cell {
  display: flex;
  flex-direction: column;
  gap: 4px;
}

.gl-acc-title {
  display: inline-flex;
  align-items: center;
  gap: 4px;
}

.gl-caret {
  margin-left: -4px;
  color: var(--erp-text-secondary);
}

.gl-count-pill {
  margin-left: 6px;
  padding: 1px 7px;
  border-radius: 10px;
  background: var(--erp-surface-raised);
  color: var(--erp-text-secondary);
  font-size: 11px;
  font-weight: 600;
}

.gl-bar-track {
  display: block;
  max-width: 160px;
  height: 3px;
  margin-left: 18px;
  border-radius: 2px;
  background: var(--erp-divider);
  overflow: hidden;
}

.gl-bar-fill {
  display: block;
  height: 100%;
  border-radius: 2px;
  background: var(--erp-action);
  opacity: 0.72;
}

.gl-indent {
  padding-left: 34px !important;
}

.gl-init-row td {
  font-size: 12px;
  background-color: var(--erp-surface);
}

.gl-item-row td {
  font-size: 12.5px;
}

.gl-entry-cell {
  display: inline-flex;
  align-items: center;
  gap: 6px;
}

.gl-jcode {
  padding: 1px 5px;
  border-radius: var(--erp-radius-sm);
  background: var(--erp-surface-raised);
  color: var(--erp-text-secondary);
  font-size: 11px;
  font-weight: 600;
}

.gl-src-tag {
  color: var(--erp-text-muted);
  font-size: 11px;
}

.gl-open-pill {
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

.gl-open-pill:hover {
  background: var(--erp-primary-soft);
}

tr:hover .gl-open-pill,
tr:focus-within .gl-open-pill {
  opacity: 1;
}

.gl-comm-cell {
  max-width: 340px;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.gl-foot td {
  border-top: 1.5px solid var(--erp-border-strong) !important;
  background-color: var(--erp-surface-raised);
  font-weight: 700;
}

.is-zero {
  color: var(--erp-text-muted) !important;
  font-weight: 400 !important;
}
</style>
