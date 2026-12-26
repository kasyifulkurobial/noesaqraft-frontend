<script setup lang="ts">
import { computed, ref, watch } from 'vue';
import { useRoute, useRouter } from 'vue-router';
import type { PaymentGraphGroup, PaymentListItemDto } from '@nusa-erp/core-manifest';
import ActivityGrid from '@/components/common/ActivityGrid.vue';
import BulkSelectionBar from '@/components/common/BulkSelectionBar.vue';
import DataTable, { type DataTableColumn } from '@/components/common/DataTable.vue';
import KanbanBoard from '@/components/common/KanbanBoard.vue';
import PageHeader from '@/components/common/PageHeader.vue';
import ViewSwitcher, { type ViewMode } from '@/components/common/ViewSwitcher.vue';
import PaginationControl from '@/components/fragments/PaginationControl.vue';
import ToneChip from '@/components/common/ToneChip.vue';
import SearchField from '@/components/fragments/SearchField.vue';
import FilterToolbar, { type FilterOption } from '@/components/fragments/FilterToolbar.vue';
import { exportRowsToCsv, useListBulkActions } from '@/composables/useListBulkActions';
import { useRequest } from '@/composables/useRequest';
import { useRouteTab } from '@/composables/useRouteTab';
import { useAuthStore } from '@/stores/auth';
import { invoicingApi, type PaymentQuery } from '@/features/invoicing/api/invoicing.service';
import GraphPanel, { type GraphMeasure } from '@/features/invoicing/components/GraphPanel.vue';
import { useInvoicingNavigation } from '@/features/invoicing/composables/useInvoicingNavigation';
import { useMasterDataNavigation } from '@/composables/useMasterDataNavigation';
import { METHOD_LABELS, PAYMENT_TONE, formatDate, formatIdr } from '@/features/invoicing/invoicing.meta';

const route = useRoute();
const router = useRouter();
const auth = useAuthStore();
const nav = useInvoicingNavigation();
const openRoute = useRouteTab();
const { openContact } = useMasterDataNavigation();

/** Set on the Customers and Vendors menus: only the payments of that side */
const side = route.meta.partnerType as 'CUSTOMER' | 'VENDOR' | undefined;
const TEXT = {
  CUSTOMER: { title: 'Customer Payments', subtitle: 'Money received from customers, from draft until the bank has carried it out.', empty: 'Register a payment on an invoice, tick several invoices to receive them at once, or enter an advance here.' },
  VENDOR: { title: 'Vendor Payments', subtitle: 'Money paid to vendors, from draft until the bank has carried it out.', empty: 'Pay a bill, tick several bills to pay them at once, or enter an advance here.' },
  ALL: { title: 'Payments', subtitle: 'Money received and paid, from draft until the bank has carried it out.', empty: 'Register a payment from a posted invoice or bill.' },
};
const text = TEXT[side ?? 'ALL'];
const viewMode = ref<ViewMode>('list');
/** Activity view: leave out the payments nothing is planned for */
const onlyPlanned = ref(true);

const FILTER_QUERY: Record<string, PaymentQuery> = {
  all: {},
  INBOUND: { direction: 'INBOUND' },
  OUTBOUND: { direction: 'OUTBOUND' },
  DRAFT: { status: 'DRAFT' },
  IN_PROCESS: { state: 'IN_PROCESS' },
  PAID: { state: 'PAID' },
  CREDITS: { unallocated: 'true' },
  CANCELLED: { status: 'CANCELLED' },
};
const initialDirection = route.query.direction;
const filter = ref<string>(initialDirection === 'INBOUND' || initialDirection === 'OUTBOUND' ? initialDirection : 'all');
const search = ref('');
const page = ref(1);
const limit = ref(20);
const link = computed(() => ({
  partnerId: (route.query.partnerId as string) || undefined,
  invoiceId: (route.query.invoiceId as string) || undefined,
  journalId: (route.query.journalId as string) || undefined,
}));
const hasLink = computed(() => Boolean(link.value.partnerId || link.value.invoiceId || link.value.journalId));

const query = computed<PaymentQuery>(() => ({
  ...FILTER_QUERY[filter.value],
  partnerType: side,
  ...link.value,
  ...(viewMode.value === 'activity' && onlyPlanned.value ? { activity: 'true' as const } : {}),
  search: search.value.trim() || undefined,
  page: page.value,
  limit: limit.value,
}));
const list = useRequest(() => invoicingApi.getPayments(query.value));
const rows = computed(() => list.data.value?.items ?? []);
const selected = ref<string[]>([]);
const selectedRows = computed(() => rows.value.filter((r) => selected.value.includes(r.id)));
watch([filter, search, link, viewMode, onlyPlanned], () => (page.value = 1));
watch(query, refresh, { immediate: true });
function refresh() {
  selected.value = [];
  void list.run();
}

const filters: FilterOption[] = [
  { id: 'all', label: 'All' },
  ...(side === 'VENDOR'
    ? []
    : [
        { id: 'INBOUND', label: 'Incoming', icon: 'mdi-arrow-down' },
        { id: 'OUTBOUND', label: 'Outgoing', icon: 'mdi-arrow-up' },
      ]),
  { id: 'DRAFT', label: 'Draft' },
  { id: 'IN_PROCESS', label: 'In process' },
  { id: 'PAID', label: 'Paid' },
  { id: 'CREDITS', label: 'Open credit' },
  { id: 'CANCELLED', label: 'Cancelled' },
];
const graphGroups = [
  { value: 'month', title: 'Month' },
  { value: 'partner', title: side === 'VENDOR' ? 'Vendor' : side ? 'Customer' : 'Partner' },
  { value: 'journal', title: 'Journal' },
  { value: 'method', title: 'Payment method' },
  { value: 'status', title: 'Status' },
];
const graphMeasures: GraphMeasure[] = [
  { value: 'amount', title: 'Amount', series: [{ field: 'received', name: 'Received' }, { field: 'paid', name: 'Paid out' }] },
  { value: 'count', title: 'Number of payments' },
];
const STATE_NAMES = Object.fromEntries(Object.entries(PAYMENT_TONE).map(([key, tone]) => [key, tone.label]));
const graphFilters = computed(() => ({ ...query.value, page: undefined, limit: undefined }));
const loadGraph = (groupBy: string) => invoicingApi.getPaymentGraph({ ...graphFilters.value, groupBy: groupBy as PaymentGraphGroup });
const columns: DataTableColumn[] = [
  { key: 'paymentNumber', label: 'Number', width: '170px' },
  { key: 'paymentDate', label: 'Date', width: '120px' },
  { key: 'partnerName', label: side === 'VENDOR' ? 'Vendor' : side ? 'Customer' : 'Partner', minWidth: '170px' },
  { key: 'journalCode', label: 'Journal', width: '170px' },
  { key: 'reference', label: 'Memo', width: '170px' },
  { key: 'batchName', label: 'Batch', width: '150px' },
  { key: 'amount', label: 'Amount', width: '170px' },
  { key: 'state', label: 'Status', width: '140px' },
];
const kanbanColumns = (['DRAFT', 'IN_PROCESS', 'PAID', 'CANCELLED', 'REJECTED'] as const).map((key) => ({ key, label: PAYMENT_TONE[key].label, tone: PAYMENT_TONE[key].color }));

const canRegister = computed(() => auth.hasPermission('invoicing.payments.register'));
const drafts = computed(() => selectedRows.value.filter((p) => p.status === 'DRAFT'));
/** Confirmed bank payments the bank does not have yet */
const unsent = computed(() => selectedRows.value.filter((p) => p.status === 'POSTED' && p.journalType === 'BANK' && !p.sentAt && !p.batchId));
const sameBank = computed(() => new Set(unsent.value.map((p) => `${p.journalId}|${p.methodLine}|${p.direction}`)).size === 1);

const bulk = useListBulkActions();
async function confirmDrafts() {
  await bulk.run(drafts.value, 'Confirmed', (p) => `${p.partnerName} ${formatIdr(p.amount)}`, async (p) => {
    const { version } = await invoicingApi.getPayment(p.id);
    return invoicingApi.confirmPayment(p.id, version);
  });
  refresh();
}
async function markSent() {
  await bulk.run(unsent.value, 'Marked as sent', (p) => p.paymentNumber, (p) => invoicingApi.markPaymentSent(p.id, true));
  refresh();
}
function createBatch() {
  const [first] = unsent.value;
  if (!first) return;
  const params = new URLSearchParams({ payments: unsent.value.map((p) => p.id).join(','), journalId: first.journalId, methodLine: first.methodLine ?? '', direction: first.direction });
  void openRoute(`/invoicing/batch-payments/new?${params}`, 'New batch payment');
}
function exportCsv() {
  exportRowsToCsv(
    text.title,
    [
      { label: 'Number', value: (p: PaymentListItemDto) => p.paymentNumber },
      { label: 'Date', value: (p: PaymentListItemDto) => p.paymentDate.slice(0, 10) },
      { label: 'Partner', value: (p: PaymentListItemDto) => p.partnerName },
      { label: 'Journal', value: (p: PaymentListItemDto) => p.journalCode },
      { label: 'Method', value: (p: PaymentListItemDto) => p.methodLine ?? METHOD_LABELS[p.method] },
      { label: 'Memo', value: (p: PaymentListItemDto) => p.reference },
      { label: 'Batch', value: (p: PaymentListItemDto) => p.batchName },
      { label: 'Direction', value: (p: PaymentListItemDto) => (p.direction === 'INBOUND' ? 'In' : 'Out') },
      { label: 'Amount', value: (p: PaymentListItemDto) => p.amount },
      { label: 'Status', value: (p: PaymentListItemDto) => PAYMENT_TONE[p.state].label },
    ],
    selectedRows.value,
  );
}
const newPayment = () => nav.open(`/invoicing/payments/new${side ? `?side=${side}` : ''}`, 'New payment', 'mdi-cash-plus', 'payment-new');
</script>

<template>
  <div class="wp-page pa-4 pa-md-6">
    <PageHeader :title="text.title" :subtitle="text.subtitle">
      <template v-if="canRegister" #actions>
        <v-btn color="primary" elevation="0" class="text-none" prepend-icon="mdi-plus" @click="newPayment">New payment</v-btn>
      </template>
    </PageHeader>

    <FilterToolbar v-model="filter" :options="filters" class="mb-4">
      <template #append>
        <SearchField v-model="search" placeholder="Search number, partner or memo…" />
        <ViewSwitcher v-model="viewMode" :available-views="['list', 'kanban', 'graph', 'activity']" />
      </template>
    </FilterToolbar>
    <div v-if="hasLink" class="link-filter mb-3">
      <v-icon icon="mdi-link-variant" size="16" />
      <span>Showing linked payments</span>
      <v-btn variant="text" class="link-btn link-clear" @click="router.replace({ path: route.path })">Clear filter</v-btn>
    </div>
    <v-alert v-if="list.error.value" type="error" variant="tonal" density="compact" class="mb-4">{{ list.error.value }}</v-alert>

    <template v-if="viewMode === 'list'">
    <BulkSelectionBar :selected-count="selectedRows.length" :busy="bulk.busy.value" :result="bulk.result.value" @export="exportCsv" @clear="selected = []" @dismiss-result="bulk.dismiss">
      <template v-if="canRegister" #actions>
        <v-btn v-if="drafts.length" color="primary" variant="flat" size="small" class="text-none" prepend-icon="mdi-check" :loading="bulk.busy.value" @click="confirmDrafts">Confirm {{ drafts.length }} draft{{ drafts.length === 1 ? '' : 's' }}</v-btn>
        <template v-if="unsent.length">
          <v-btn v-if="sameBank" variant="text" size="small" class="text-none" prepend-icon="mdi-bank-transfer-out" @click="createBatch">Create batch</v-btn>
          <span v-else class="wp-muted">A batch needs one bank and payment method</span>
          <v-btn variant="text" size="small" class="text-none" prepend-icon="mdi-send-outline" :loading="bulk.busy.value" @click="markSent">Mark as sent</v-btn>
        </template>
      </template>
    </BulkSelectionBar>

    <DataTable
      v-model:selected="selected"
      :columns="columns"
      :rows="rows"
      :loading="list.loading.value"
      :total="list.data.value?.total ?? 0"
      :page="page"
      :limit="limit"
      selectable
      empty-icon="mdi-cash-multiple"
      :empty-title="filter === 'all' && !search ? 'No payments yet' : 'No payments match'"
      :empty-description="text.empty"
      @update:page="page = $event"
      @update:limit="limit = $event"
      @row-click="(p: PaymentListItemDto) => nav.openPayment(p)"
    >
      <template #cell:paymentNumber="{ item }"><span class="wp-code">{{ item.paymentNumber }}</span></template>
      <template #cell:paymentDate="{ item }">{{ formatDate(item.paymentDate) }}</template>
      <template #cell:partnerName="{ item }">
        <v-btn v-if="item.partnerId" variant="text" class="link-btn" @click.stop="openContact(item.partnerId, item.partnerName)">{{ item.partnerName }}</v-btn>
        <span v-else>{{ item.partnerName }}</span>
      </template>
      <template #cell:journalCode="{ item }">{{ item.journalCode }}<span class="sub">{{ item.methodLine ?? METHOD_LABELS[item.method as keyof typeof METHOD_LABELS] }}</span></template>
      <template #cell:reference="{ item }"><span class="wp-muted">{{ item.reference || '—' }}</span></template>
      <template #cell:batchName="{ item }">
        <v-btn v-if="item.batchId" variant="text" class="link-btn" @click.stop="nav.openBatch({ id: item.batchId, name: item.batchName })">{{ item.batchName }}</v-btn>
        <span v-else class="wp-muted">—</span>
      </template>
      <template #cell:amount="{ item }">
        <span class="wp-num wp-strong" :class="{ in: item.direction === 'INBOUND' }">{{ item.direction === 'INBOUND' ? '+' : '−' }} {{ formatIdr(item.amount) }}</span>
        <span v-if="Number(item.unallocatedAmount) > 0" class="sub">{{ formatIdr(item.unallocatedAmount) }} open credit</span>
      </template>
      <template #cell:state="{ item }">
        <ToneChip :tone="PAYMENT_TONE[item.state as keyof typeof PAYMENT_TONE]" />
        <span v-if="!item.batchId && item.sentAt && item.state === 'IN_PROCESS'" class="sub">Sent {{ formatDate(item.sentAt) }}</span>
      </template>
    </DataTable>
    <dl v-if="rows.length" class="wp-sums" :aria-label="`Total of ${list.data.value!.total} payments`">
      <div><dt>{{ side ? 'Total' : 'Received minus paid' }}</dt><dd class="wp-strong">{{ formatIdr(list.data.value!.totalAmount) }}</dd></div>
    </dl>
    </template>

    <GraphPanel v-else-if="viewMode === 'graph'" :load="loadGraph" :filters="graphFilters" :groups="graphGroups" :measures="graphMeasures" :names="STATE_NAMES" noun="payment" />

    <template v-else>
      <ActivityGrid
        v-if="viewMode === 'activity'"
        v-model:only-planned="onlyPlanned"
        document-type="PAYMENT_RECEIPT"
        :items="rows"
        :loading="list.loading.value"
        :title-of="(p) => p.paymentNumber"
        noun="payment"
        @open="nav.openPayment"
        @changed="list.run"
      >
        <template #record="{ item }">{{ item.partnerName }} · {{ formatIdr(item.amount) }}</template>
      </ActivityGrid>
      <KanbanBoard v-else :columns="kanbanColumns" :items="rows" :column-of="(p) => p.state" disabled @open="nav.openPayment">
        <template #card="{ item }">
          <div class="kcard" @click="nav.openPayment(item)">
            <div class="kcard-row"><span class="wp-code">{{ item.partnerName }}</span></div>
            <div class="kcard-row"><span class="wp-muted">{{ item.paymentNumber }}</span><span class="wp-num wp-strong" :class="{ in: item.direction === 'INBOUND' }">{{ item.direction === 'INBOUND' ? '+' : '−' }} {{ formatIdr(item.amount) }}</span></div>
            <div class="kcard-row"><span class="wp-muted">{{ formatDate(item.paymentDate) }}</span><span class="wp-muted">{{ item.journalCode }}</span></div>
          </div>
        </template>
      </KanbanBoard>
      <PaginationControl v-if="(list.data.value?.total ?? 0) > 0" class="mt-2" :total="list.data.value?.total ?? 0" :page="page" :limit="limit" :disabled="list.loading.value" @update:page="page = $event" @update:limit="limit = $event" />
    </template>
  </div>
</template>

<style scoped>
.sub {
  display: block;
  margin-top: 2px;
  font-size: 12px;
  color: var(--erp-text-secondary);
}

.kcard {
  display: flex;
  flex-direction: column;
  gap: 4px;
  cursor: pointer;
}

.kcard-row {
  display: flex;
  flex-wrap: wrap;
  justify-content: space-between;
  gap: 4px 8px;
  font-size: 13px;
}

.in {
  color: var(--erp-status-success);
}

.link-filter {
  display: flex;
  align-items: center;
  gap: 8px;
  font-size: 13px;
  color: var(--erp-text-secondary);
}

.v-btn.link-clear {
  font-size: 13px;
}
</style>
