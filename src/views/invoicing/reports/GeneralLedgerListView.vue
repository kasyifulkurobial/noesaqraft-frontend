<script setup lang="ts">
import { computed, reactive, ref, watch } from 'vue';
import { useRoute } from 'vue-router';
import type { LedgerLineDto, TrialBalanceRowDto } from '@nusa-erp/core-manifest';
import LoadingState from '@/components/common/LoadingState.vue';
import EmptyState from '@/components/common/EmptyState.vue';
import PageHeader from '@/components/common/PageHeader.vue';
import SearchField from '@/components/fragments/SearchField.vue';
import { useRequest } from '@/composables/useRequest';
import { useRouteTab } from '@/composables/useRouteTab';
import { downloadCsv } from '@/lib/csv';
import { accountingApi } from '@/features/accounting/api/accounting.service';
import { formatDate, formatIdr, todayIso, yearStartIso } from '@/features/accounting/accounting.meta';

const PAGE = 200;
const route = useRoute();
const openRoute = useRouteTab();
// Another report drills in with ?accountId=…&dateFrom=…&dateTo=…
const query = route.query as Record<string, string | undefined>;
const dateFrom = ref(query.dateFrom ?? yearStartIso());
const dateTo = ref(query.dateTo ?? todayIso());
const search = ref('');

const report = useRequest(() => accountingApi.getTrialBalance(dateFrom.value || undefined, dateTo.value || undefined));

interface Unfolded {
  opening: string;
  lines: LedgerLineDto[];
  total: number;
  page: number;
  loading: boolean;
  error: string | null;
}
const unfolded = reactive<Record<string, Unfolded>>({});

async function load(accountId: string, page = 1) {
  unfolded[accountId] ??= { opening: '0', lines: [], total: 0, page: 0, loading: false, error: null };
  const state = unfolded[accountId]!; // read back: the value `??=` returns is not the reactive one
  state.loading = true;
  state.error = null;
  try {
    const data = await accountingApi.getLedger({
      accountId,
      journalIds: query.journalIds || undefined,
      dateFrom: dateFrom.value || undefined,
      dateTo: dateTo.value || undefined,
      page,
      limit: PAGE,
    });
    state.opening = data.openingBalance;
    state.lines = page === 1 ? data.lines.items : [...state.lines, ...data.lines.items];
    state.total = data.lines.total;
    state.page = page;
  } catch (err) {
    state.error = err instanceof Error ? err.message : 'The account could not be loaded';
  } finally {
    state.loading = false;
  }
}

function toggle(accountId: string) {
  if (unfolded[accountId]) delete unfolded[accountId];
  else void load(accountId);
}

watch(
  [dateFrom, dateTo],
  () => {
    void report.run();
    for (const id of Object.keys(unfolded)) void load(id);
  },
  { immediate: true },
);
if (query.accountId) void load(query.accountId);

const balanceOf = (r: TrialBalanceRowDto) => Number(r.closingDebit) - Number(r.closingCredit);
const rows = computed(() => {
  const term = search.value.trim().toLowerCase();
  return (report.data.value?.rows ?? []).filter(
    (r) =>
      (Number(r.periodDebit) || Number(r.periodCredit) || balanceOf(r) || unfolded[r.accountId]) &&
      (!term || `${r.code} ${r.name}`.toLowerCase().includes(term)),
  );
});
const total = (pick: (r: TrialBalanceRowDto) => number) => rows.value.reduce((a, r) => a + pick(r), 0);

function openSource(l: LedgerLineDto) {
  const { kind, id } = l.source;
  if (!id) return;
  const title = l.reference || l.entryNumber;
  if (kind === 'INVOICE') void openRoute(`/invoicing/invoices/${id}`, title);
  else if (kind === 'PAYMENT') void openRoute(`/invoicing/payments/${id}`, title);
}

function exportCsv() {
  downloadCsv(`general-ledger-${dateFrom.value}_${dateTo.value}`, [
    ['Code', 'Account', 'Debit', 'Credit', 'Balance'],
    ...rows.value.map((r) => [r.code, r.name, r.periodDebit, r.periodCredit, balanceOf(r)]),
  ]);
}
</script>

<template>
  <div class="wp-page pa-4 pa-md-6">
    <PageHeader title="General Ledger" subtitle="Every account with movements or a balance. Open an account to see its journal items; click an item to open its invoice or payment." />

    <section class="wp-card mb-4" aria-label="Report period">
      <div class="wp-toolbar">
        <v-text-field v-model="dateFrom" type="date" label="From" density="compact" variant="outlined" hide-details />
        <v-text-field v-model="dateTo" type="date" label="To" density="compact" variant="outlined" hide-details />
        <SearchField v-model="search" placeholder="Search account…" />
        <v-spacer />
        <v-btn variant="tonal" class="text-none" prepend-icon="mdi-download-outline" :disabled="!rows.length" @click="exportCsv">Export CSV</v-btn>
      </div>
    </section>

    <v-alert v-if="report.error.value" type="error" variant="tonal" density="compact" class="mb-4">{{ report.error.value }}</v-alert>
    <LoadingState v-if="report.loading.value && !report.data.value" :rows="6" :columns="4" />
    <EmptyState v-else-if="!rows.length" icon="mdi-book-open-page-variant-outline" title="No movements" description="No account has movements or a balance in this period." />

    <section v-else class="wp-card">
      <div class="wp-table-scroll">
        <v-table class="wp-table ledger">
          <thead>
            <tr>
              <th scope="col">Account</th>
              <th scope="col">Debit</th>
              <th scope="col">Credit</th>
              <th scope="col">Balance</th>
            </tr>
          </thead>
          <tbody v-for="r in rows" :key="r.accountId">
            <tr class="account wp-clickable" @click="toggle(r.accountId)">
              <th scope="row">
                <button type="button" class="unfold" :aria-expanded="Boolean(unfolded[r.accountId])">
                  <v-icon :icon="unfolded[r.accountId] ? 'mdi-chevron-down' : 'mdi-chevron-right'" size="18" aria-hidden="true" />
                  {{ r.code }} {{ r.name }}
                </button>
              </th>
              <td class="wp-num">{{ formatIdr(r.periodDebit) }}</td>
              <td class="wp-num">{{ formatIdr(r.periodCredit) }}</td>
              <td class="wp-num wp-strong">{{ formatIdr(String(balanceOf(r))) }}</td>
            </tr>
            <template v-if="unfolded[r.accountId]">
              <tr class="item">
                <td class="indent wp-muted">Opening balance</td>
                <td></td>
                <td></td>
                <td class="wp-num">{{ formatIdr(unfolded[r.accountId]!.opening) }}</td>
              </tr>
              <tr
                v-for="l in unfolded[r.accountId]!.lines"
                :key="l.entryLineId"
                class="item"
                :class="{ 'wp-clickable': l.source.id && l.source.kind !== 'MANUAL' }"
                :tabindex="l.source.id && l.source.kind !== 'MANUAL' ? 0 : undefined"
                @click="openSource(l)"
                @keydown.enter="openSource(l)"
              >
                <td class="indent">
                  {{ formatDate(l.date) }} · <span class="wp-code">{{ l.entryNumber }}</span> · {{ l.label || l.reference }}<span v-if="l.partnerName" class="wp-muted">, {{ l.partnerName }}</span>
                </td>
                <td class="wp-num">{{ Number(l.debit) ? formatIdr(l.debit) : '' }}</td>
                <td class="wp-num">{{ Number(l.credit) ? formatIdr(l.credit) : '' }}</td>
                <td class="wp-num">{{ formatIdr(l.runningBalance) }}</td>
              </tr>
              <tr v-if="unfolded[r.accountId]!.loading || unfolded[r.accountId]!.error || unfolded[r.accountId]!.lines.length < unfolded[r.accountId]!.total" class="item">
                <td class="indent" colspan="4">
                  <span v-if="unfolded[r.accountId]!.loading" class="wp-muted">Loading…</span>
                  <span v-else-if="unfolded[r.accountId]!.error" class="text-error">{{ unfolded[r.accountId]!.error }}</span>
                  <v-btn v-else variant="text" size="small" class="text-none" @click="load(r.accountId, unfolded[r.accountId]!.page + 1)">
                    Load more ({{ unfolded[r.accountId]!.total - unfolded[r.accountId]!.lines.length }} left)
                  </v-btn>
                </td>
              </tr>
            </template>
          </tbody>
          <tfoot>
            <tr class="wp-total">
              <th scope="row">Total</th>
              <td class="wp-num">{{ formatIdr(String(total((r) => Number(r.periodDebit)))) }}</td>
              <td class="wp-num">{{ formatIdr(String(total((r) => Number(r.periodCredit)))) }}</td>
              <td class="wp-num">{{ formatIdr(String(total(balanceOf))) }}</td>
            </tr>
          </tfoot>
        </v-table>
      </div>
    </section>
  </div>
</template>

<style scoped>
.ledger th {
  text-align: left;
}
.unfold {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  font: inherit;
  font-weight: 600;
  text-align: left;
}
.item td {
  font-size: 12px;
}
.indent {
  padding-left: 40px !important;
}
</style>
