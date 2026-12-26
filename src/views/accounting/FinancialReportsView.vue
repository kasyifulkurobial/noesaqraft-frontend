<script setup lang="ts">
import { computed, ref, watch } from 'vue';
import { useRoute } from 'vue-router';
import type { AgedPartnerBalanceDto } from '@nusa-erp/core-manifest';
import LoadingState from '@/components/common/LoadingState.vue';
import PageHeader from '@/components/common/PageHeader.vue';
import FilterToolbar, { type FilterOption } from '@/components/fragments/FilterToolbar.vue';
import { useRequest } from '@/composables/useRequest';
import { useRouteTab } from '@/composables/useRouteTab';
import { downloadCsv, type CsvCell } from '@/lib/csv';
import { accountingApi } from '@/features/accounting/api/accounting.service';
import { useAccountingNavigation } from '@/features/accounting/composables/useAccountingNavigation';
import { formatDate, formatIdr, todayIso } from '@/features/accounting/accounting.meta';
import BalanceSheetPanel from './BalanceSheetPanel.vue';
import CashFlowPanel from './CashFlowPanel.vue';
import PartnerLedgerPanel from './PartnerLedgerPanel.vue';
import ProfitLossPanel from './ProfitLossPanel.vue';
import TrialBalancePanel from './TrialBalancePanel.vue';

type Report = 'trial-balance' | 'profit-loss' | 'balance-sheet' | 'cash-flow' | 'aged-balances' | 'partner-ledger';
const route = useRoute();
const nav = useAccountingNavigation();
const report = computed(() => (route.meta.report as Report) ?? 'trial-balance');
// Also shown under Invoicing > Reporting, where the menu picks the report (and the aged side) instead of a switcher
const inInvoicing = computed(() => route.path.startsWith('/invoicing'));
const openRoute = useRouteTab();

const REPORTS: Record<Report, { title: string; subtitle: string; icon: string }> = {
  'trial-balance': {
    title: 'Trial Balance',
    subtitle: 'Initial balance, period movements and closing balance of every active account.',
    icon: 'mdi-scale-balance',
  },
  'profit-loss': {
    title: 'Profit and Loss',
    subtitle: 'Operating revenue, cost of sales, gross margin and net income for the selected period.',
    icon: 'mdi-chart-line',
  },
  'balance-sheet': {
    title: 'Balance Sheet',
    subtitle: 'Assets, liabilities and equity as of a date. Current earnings not yet closed are shown under equity.',
    icon: 'mdi-bank-outline',
  },
  'cash-flow': {
    title: 'Cash Flow Statement',
    subtitle: 'Cash received and paid by operating, investing and financing activity, with monthly liquidity trend.',
    icon: 'mdi-cash-multiple',
  },
  'aged-balances': {
    title: 'Aged Receivable & Payable',
    subtitle: 'Open customer receivables and vendor payables grouped by overdue aging buckets (Not Due, 1–30, 31–60, 61–90, > 90 days).',
    icon: 'mdi-clock-alert-outline',
  },
  'partner-ledger': {
    title: 'Partner Ledger',
    subtitle: 'Foldable partner control-account ledger with invoice dates, due dates and payment matching codes.',
    icon: 'mdi-account-details-outline',
  },
};

const switcher: FilterOption[] = (Object.keys(REPORTS) as Report[]).map((r) => ({
  id: r,
  label: REPORTS[r].title,
  icon: REPORTS[r].icon,
}));

function switchReport(r: string) {
  if (r === report.value) return;
  const target = r as Report;
  nav.open(`/accounting/reports/${target}`, REPORTS[target].title, REPORTS[target].icon, `report-${target}`);
}

const dateTo = ref((route.query.dateTo as string) || todayIso());
const agedSide = ref<'CUSTOMER' | 'VENDOR'>('CUSTOMER');
watch(
  () => route.meta.side as 'CUSTOMER' | 'VENDOR' | undefined,
  (side) => side && (agedSide.value = side),
  { immediate: true },
);

const ledgerSide = ref<'ALL' | 'CUSTOMER' | 'VENDOR'>((route.query.side as 'CUSTOMER' | 'VENDOR') || 'ALL');
const ledgerPartnerId = ref<string | null>((route.query.partnerId as string) || null);

const title = computed(() =>
  inInvoicing.value && report.value === 'aged-balances'
    ? agedSide.value === 'CUSTOMER'
      ? 'Aged Receivable'
      : 'Aged Payable'
    : REPORTS[report.value].title,
);
const subtitle = computed(() =>
  inInvoicing.value && report.value === 'aged-balances'
    ? `Open ${agedSide.value === 'CUSTOMER' ? 'customer receivables' : 'vendor payables'} grouped by overdue aging buckets (Not Due, 1–30, 31–60, 61–90, > 90 days).`
    : REPORTS[report.value].subtitle,
);

const aged = useRequest(() => accountingApi.getAgedBalances(agedSide.value, dateTo.value || undefined));
watch(
  [report, dateTo, agedSide],
  () => {
    if (report.value === 'aged-balances') void aged.run();
  },
  { immediate: true },
);
const agedData = computed(() => aged.data.value as AgedPartnerBalanceDto | null);

function exportAgedCsv() {
  const d = agedData.value;
  if (!d) return;
  const rows: CsvCell[][] = [
    ['Partner', 'Open documents', 'Not due', '1-30 days', '31-60 days', '61-90 days', '> 90 days', 'Total overdue', 'Total balance'],
  ];
  for (const r of d.rows) {
    rows.push([r.partnerName, r.documentCount, r.current, r.days1To30, r.days31To60, r.days61To90, r.daysOver90, r.overdueAmount, r.amountDue]);
  }
  const t = d.totals;
  rows.push(['Total', '', t.current, t.days1To30, t.days31To60, t.days61To90, t.daysOver90, t.overdueAmount, t.amountDue]);
  downloadCsv(`aged-balances-${dateTo.value}`, rows);
}

function drillPartnerLedger(partnerId: string, partnerName: string, side: 'CUSTOMER' | 'VENDOR') {
  if (inInvoicing.value) {
    void openRoute(`/invoicing/reports/partner-ledger?${new URLSearchParams({ partnerId, partnerName, side })}`, `Partner Ledger ${partnerName}`);
    return;
  }
  ledgerPartnerId.value = partnerId;
  ledgerSide.value = side;
  switchReport('partner-ledger');
}
</script>

<template>
  <div class="wp-page pa-4 pa-md-6">
    <PageHeader :title="title" :subtitle="subtitle" />

    <FilterToolbar
      v-if="!inInvoicing"
      :model-value="report"
      :options="switcher"
      class="mb-4"
      @update:model-value="switchReport"
    />

    <TrialBalancePanel v-if="report === 'trial-balance'" />
    <ProfitLossPanel v-else-if="report === 'profit-loss'" />
    <BalanceSheetPanel v-else-if="report === 'balance-sheet'" />
    <CashFlowPanel v-else-if="report === 'cash-flow'" />
    <PartnerLedgerPanel
      v-else-if="report === 'partner-ledger'"
      :key="`${ledgerSide}-${ledgerPartnerId ?? 'all'}`"
      :initial-side="ledgerSide"
      :initial-partner-id="ledgerPartnerId"
    />

    <!-- AGED RECEIVABLE & PAYABLE -->
    <template v-else>
      <section class="wp-card mb-4" aria-label="Report period">
        <div class="wp-toolbar">
          <v-select
            v-if="!inInvoicing"
            v-model="agedSide"
            :items="[
              { value: 'CUSTOMER', title: 'Customer Receivables (AR)' },
              { value: 'VENDOR', title: 'Vendor Payables (AP)' },
            ]"
            label="Side"
            density="compact"
            variant="outlined"
            hide-details
            style="max-width: 250px"
          />
          <v-text-field
            v-model="dateTo"
            type="date"
            label="As of"
            density="compact"
            variant="outlined"
            hide-details
          />
          <v-spacer />
          <v-btn
            variant="tonal"
            class="text-none"
            prepend-icon="mdi-download-outline"
            :disabled="!agedData"
            @click="exportAgedCsv"
          >
            Export CSV
          </v-btn>
        </div>
        <p class="wp-hint mt-3">
          Calculated from posted journal items and open invoices/bills. Click a partner row to inspect their Partner Ledger.
        </p>
      </section>

      <v-alert v-if="aged.error.value" type="error" variant="tonal" density="compact" class="mb-4">
        {{ aged.error.value }}
      </v-alert>
      <LoadingState v-if="aged.loading.value && !agedData" :rows="6" :columns="4" />

      <div v-else-if="agedData" class="wp-table-scroll">
        <v-table class="wp-table tb">
          <thead>
            <tr>
              <th>Partner</th>
              <th class="wp-num">Open Docs</th>
              <th class="wp-num">Not Due</th>
              <th class="wp-num">1–30 Days</th>
              <th class="wp-num">31–60 Days</th>
              <th class="wp-num">61–90 Days</th>
              <th class="wp-num">&gt; 90 Days</th>
              <th class="wp-num">Total Overdue</th>
              <th class="wp-num">Total Balance</th>
            </tr>
          </thead>
          <tbody>
            <tr
              v-for="r in agedData.rows"
              :key="r.partnerId"
              class="wp-clickable"
              tabindex="0"
              @click="drillPartnerLedger(r.partnerId, r.partnerName, r.side)"
              @keydown.enter="drillPartnerLedger(r.partnerId, r.partnerName, r.side)"
            >
              <td class="wp-strong">{{ r.partnerName }}</td>
              <td class="wp-num">{{ r.documentCount }}</td>
              <td class="wp-num">{{ formatIdr(r.current ?? 0) }}</td>
              <td class="wp-num">{{ formatIdr(r.days1To30 ?? 0) }}</td>
              <td class="wp-num">{{ formatIdr(r.days31To60 ?? 0) }}</td>
              <td class="wp-num" :class="{ 'wp-negative': Number(r.days61To90 ?? 0) > 0 }">{{ formatIdr(r.days61To90 ?? 0) }}</td>
              <td class="wp-num" :class="{ 'wp-negative': Number(r.daysOver90 ?? 0) > 0 }">{{ formatIdr(r.daysOver90 ?? 0) }}</td>
              <td class="wp-num" :class="{ 'wp-negative': Number(r.overdueAmount) > 0 }">{{ formatIdr(r.overdueAmount) }}</td>
              <td class="wp-num wp-strong">{{ formatIdr(r.amountDue) }}</td>
            </tr>
            <tr v-if="agedData.rows.length === 0">
              <td colspan="9" class="wp-muted">No open documents as of {{ formatDate(agedData.asOf) }}.</td>
            </tr>
          </tbody>
          <tfoot>
            <tr>
              <td>Total ({{ agedData.side === 'CUSTOMER' ? 'Receivables' : 'Payables' }})</td>
              <td />
              <td class="wp-num">{{ formatIdr(agedData.totals.current) }}</td>
              <td class="wp-num">{{ formatIdr(agedData.totals.days1To30) }}</td>
              <td class="wp-num">{{ formatIdr(agedData.totals.days31To60) }}</td>
              <td class="wp-num">{{ formatIdr(agedData.totals.days61To90) }}</td>
              <td class="wp-num">{{ formatIdr(agedData.totals.daysOver90) }}</td>
              <td class="wp-num">{{ formatIdr(agedData.totals.overdueAmount) }}</td>
              <td class="wp-num">{{ formatIdr(agedData.totals.amountDue) }}</td>
            </tr>
          </tfoot>
        </v-table>
      </div>
    </template>
  </div>
</template>

<style scoped>
.tb {
  --wp-min-width: 900px;
}
</style>
