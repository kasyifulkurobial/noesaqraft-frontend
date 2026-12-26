<script setup lang="ts">
import { computed, ref, watch } from 'vue';
import { useRoute } from 'vue-router';
import PageHeader from '@/components/common/PageHeader.vue';
import FilterToolbar, { type FilterOption } from '@/components/fragments/FilterToolbar.vue';
import { useRouteTab } from '@/composables/useRouteTab';
import { useAccountingNavigation } from '@/features/accounting/composables/useAccountingNavigation';
import AgedBalancesPanel from './AgedBalancesPanel.vue';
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
    subtitle: 'Open customer receivables and vendor payables grouped by aging intervals (At Date, 1–30, 31–60, 61–90, 91–120 and Older).',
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
    ? `Open ${agedSide.value === 'CUSTOMER' ? 'customer receivables' : 'vendor payables'} grouped by aging intervals (At Date, 1–30, 31–60, 61–90, 91–120 and Older).`
    : REPORTS[report.value].subtitle,
);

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
    <AgedBalancesPanel
      v-else
      :key="agedSide"
      :initial-side="agedSide"
      @change-side="(s) => (agedSide = s)"
      @drill-partner-ledger="drillPartnerLedger"
    />
  </div>
</template>
