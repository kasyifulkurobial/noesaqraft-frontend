<script setup lang="ts">
import { computed, ref, watch } from 'vue';
import { useRoute, useRouter } from 'vue-router';
import type { InvoiceListItemDto } from '@nusa-erp/core-manifest';
import AppDatePicker from '@/components/common/AppDatePicker.vue';
import BulkSelectionBar from '@/components/common/BulkSelectionBar.vue';
import DataTable, { type DataTableColumn } from '@/components/common/DataTable.vue';
import KanbanBoard from '@/components/common/KanbanBoard.vue';
import PageHeader from '@/components/common/PageHeader.vue';
import ViewSwitcher, { type ViewMode } from '@/components/common/ViewSwitcher.vue';
import FilterToolbar, { type FilterOption } from '@/components/fragments/FilterToolbar.vue';
import PaginationControl from '@/components/fragments/PaginationControl.vue';
import SearchField from '@/components/fragments/SearchField.vue';
import { exportRowsToCsv, useListBulkActions } from '@/composables/useListBulkActions';
import { useMasterDataNavigation } from '@/composables/useMasterDataNavigation';
import { useRequest } from '@/composables/useRequest';
import BulkPayDialog from '@/features/invoicing/components/BulkPayDialog.vue';
import DueDate from '@/features/invoicing/components/DueDate.vue';
import InvoiceStateChips from '@/features/invoicing/components/InvoiceStateChips.vue';
import PayablesStrip from '@/features/invoicing/components/PayablesStrip.vue';
import { invoicingApi, type DueFilter, type InvoiceQuery } from '@/features/invoicing/api/invoicing.service';
import { useInvoicingNavigation } from '@/features/invoicing/composables/useInvoicingNavigation';
import { DOCUMENT_META, documentTitle, formatDate, formatIdr, isOverdue } from '@/features/invoicing/invoicing.meta';
import { DOCUMENT_ACCEPT, documentFileError, setPendingUpload } from '@/features/invoicing/pending-upload';
import { useAuthStore } from '@/stores/auth';

/** Vendor bills and vendor refunds: one page, the kind comes from the route */
const route = useRoute();
const router = useRouter();
const auth = useAuthStore();
const nav = useInvoicingNavigation();
const { openContact } = useMasterDataNavigation();

const documentType = computed(() => (route.meta.documentType === 'VENDOR_CREDIT_NOTE' ? 'VENDOR_CREDIT_NOTE' : 'VENDOR_BILL') as 'VENDOR_BILL' | 'VENDOR_CREDIT_NOTE');
const isRefund = computed(() => documentType.value === 'VENDOR_CREDIT_NOTE');
const noun = computed(() => (isRefund.value ? 'refund' : 'bill'));

type Filter = 'all' | 'DRAFT' | 'OPEN' | 'PAID' | 'REVIEW' | 'HOLD' | 'CANCELLED';
const viewMode = ref<ViewMode>('list');
const filter = ref<Filter>(route.query.status === 'DRAFT' ? 'DRAFT' : 'all');
const due = ref<DueFilter | null>(null);
const dateFrom = ref<string | null>(null);
const dateTo = ref<string | null>(null);
const search = ref('');
const page = ref(1);
const limit = ref(20);

const LINK_KEYS = ['partnerId', 'purchaseOrderId', 'originInvoiceId'] as const;
const link = computed(() => Object.fromEntries(LINK_KEYS.flatMap((k) => (route.query[k] ? [[k, String(route.query[k])]] : []))));
const hasLink = computed(() => Object.keys(link.value).length > 0);

const query = computed<InvoiceQuery>(() => ({
  documentType: documentType.value,
  ...(filter.value === 'DRAFT' || filter.value === 'CANCELLED' ? { status: filter.value } : {}),
  ...(filter.value === 'OPEN' ? { due: due.value ?? 'OPEN' } : {}),
  ...(filter.value === 'PAID' ? { paymentState: 'PAID' } : {}),
  ...(filter.value === 'REVIEW' ? { reviewed: 'false' } : {}),
  ...(filter.value === 'HOLD' ? { blocked: 'true' } : {}),
  ...link.value,
  dateFrom: dateFrom.value ?? undefined,
  dateTo: dateTo.value ?? undefined,
  search: search.value.trim() || undefined,
  page: page.value,
  limit: limit.value,
}));
const list = useRequest(() => invoicingApi.getInvoices(query.value));
const summary = useRequest(() => invoicingApi.getVendorSummary(documentType.value));
const rows = computed(() => list.data.value?.items ?? []);
const totals = computed(() => list.data.value?.totals);

const selected = ref<string[]>([]);
const selectedRows = computed(() => rows.value.filter((r) => selected.value.includes(r.id)));

watch([filter, due, search, link, dateFrom, dateTo, limit], () => (page.value = 1));
watch(
  query,
  () => {
    selected.value = [];
    void list.run();
  },
  { immediate: true, deep: true },
);
watch(documentType, () => summary.run(), { immediate: true });
function refresh() {
  selected.value = [];
  void list.run();
  void summary.run();
}

function pickFilter(value: string) {
  filter.value = value as Filter;
  due.value = null;
}
function pickDue(value: DueFilter) {
  const off = filter.value === 'OPEN' && due.value === value;
  filter.value = off ? 'all' : 'OPEN';
  due.value = off ? null : value;
}

const filters = computed<FilterOption[]>(() => [
  { id: 'all', label: 'All' },
  { id: 'DRAFT', label: 'Draft' },
  { id: 'OPEN', label: isRefund.value ? 'To receive' : 'To pay' },
  { id: 'PAID', label: isRefund.value ? 'Settled' : 'Paid' },
  { id: 'REVIEW', label: 'To review' },
  ...(isRefund.value ? [] : [{ id: 'HOLD', label: 'On hold' }]),
  { id: 'CANCELLED', label: 'Cancelled' },
]);
const columns = computed<DataTableColumn[]>(() => [
  { key: 'documentNumber', label: 'Number', width: '180px' },
  { key: 'partnerName', label: 'Vendor', minWidth: '180px' },
  { key: 'vendorReference', label: isRefund.value ? 'Refund reference' : 'Bill reference', width: '150px' },
  { key: 'invoiceDate', label: 'Date', width: '120px' },
  { key: 'dueDate', label: 'Due', width: '150px' },
  { key: 'totalAmount', label: 'Total', width: '140px' },
  { key: 'amountDue', label: 'Amount due', width: '140px' },
  { key: 'status', label: 'Status', width: '170px' },
]);
const kanbanColumns = [
  { key: 'DRAFT', label: 'Draft', tone: 'var(--erp-text-secondary)' },
  { key: 'NOT_PAID', label: 'Not paid', tone: 'var(--erp-status-warning)' },
  { key: 'PARTIAL', label: 'Partially paid', tone: 'var(--erp-status-info)' },
  { key: 'PAID', label: 'Paid', tone: 'var(--erp-status-success)' },
  { key: 'CANCELLED', label: 'Cancelled', tone: 'var(--erp-status-error)' },
];
const columnOf = (d: InvoiceListItemDto) => (d.status === 'POSTED' ? d.paymentState : d.status);
const overdue = (d: InvoiceListItemDto) => d.status === 'POSTED' && isOverdue(d.dueDate, d.amountDue);

const canCreate = computed(() => auth.hasPermission('invoicing.create'));
const canPay = computed(() => auth.hasPermission('invoicing.payments.register'));
const canPost = computed(() => auth.hasPermission('invoicing.post'));

// Bulk actions work on the part of the selection they apply to
const payable = computed(() => selectedRows.value.filter((d) => d.status === 'POSTED' && Number(d.amountDue) > 0 && !d.paymentBlocked));
const drafts = computed(() => selectedRows.value.filter((d) => d.status === 'DRAFT'));
const payOpen = ref(false);
const bulk = useListBulkActions();
async function postDrafts() {
  await bulk.run(drafts.value, 'Posted', (d) => `${d.partnerName} ${d.vendorReference ?? ''}`.trim(), async (d) => {
    const { version } = await invoicingApi.getInvoice(d.id);
    return invoicingApi.postInvoice(d.id, version);
  });
  refresh();
}
function exportCsv() {
  exportRowsToCsv(
    DOCUMENT_META[documentType.value].plural,
    [
      { label: 'Number', value: (d: InvoiceListItemDto) => d.documentNumber ?? 'Draft' },
      { label: 'Vendor', value: (d: InvoiceListItemDto) => d.partnerName },
      { label: 'Reference', value: (d: InvoiceListItemDto) => d.vendorReference },
      { label: 'Date', value: (d: InvoiceListItemDto) => d.invoiceDate.slice(0, 10) },
      { label: 'Due date', value: (d: InvoiceListItemDto) => d.dueDate?.slice(0, 10) },
      { label: 'Untaxed', value: (d: InvoiceListItemDto) => d.untaxedAmount },
      { label: 'Tax', value: (d: InvoiceListItemDto) => d.taxAmount },
      { label: 'Total', value: (d: InvoiceListItemDto) => d.totalAmount },
      { label: 'Amount due', value: (d: InvoiceListItemDto) => d.amountDue },
      { label: 'Status', value: (d: InvoiceListItemDto) => (d.status === 'POSTED' ? d.paymentState : d.status) },
    ],
    selectedRows.value,
  );
}

const fileInput = ref<HTMLInputElement | null>(null);
const dropping = ref(false);
const uploadError = ref<string | null>(null);
function useFile(file: File | null | undefined) {
  dropping.value = false;
  if (!file || !canCreate.value) return;
  uploadError.value = documentFileError(file);
  if (uploadError.value) return;
  setPendingUpload(file);
  nav.newInvoice(documentType.value, link.value.partnerId);
}
function onDragOver(e: DragEvent) {
  if (canCreate.value && e.dataTransfer?.types.includes('Files')) dropping.value = true;
}
</script>

<template>
  <div class="wp-page pa-4 pa-md-6" :class="{ dropping }" @dragover.prevent="onDragOver" @dragleave.self="dropping = false" @drop.prevent="useFile($event.dataTransfer?.files[0])">
    <PageHeader
      :title="DOCUMENT_META[documentType].plural"
      :subtitle="isRefund ? 'What vendors give back to you: returned goods, price corrections and cancelled services.' : 'What you owe your vendors. Drop a PDF or a photo anywhere on this page to start a bill from it.'"
    >
      <template v-if="canCreate" #actions>
        <input ref="fileInput" type="file" :accept="DOCUMENT_ACCEPT" class="d-none" @change="useFile(($event.target as HTMLInputElement).files?.[0]); ($event.target as HTMLInputElement).value = ''" />
        <v-btn variant="outlined" class="text-none" prepend-icon="mdi-file-upload-outline" @click="fileInput?.click()">Upload</v-btn>
        <v-btn color="primary" elevation="0" class="text-none" prepend-icon="mdi-plus" @click="nav.newInvoice(documentType, link.partnerId)">New {{ noun }}</v-btn>
      </template>
    </PageHeader>

    <PayablesStrip
      v-if="summary.data.value && !hasLink"
      :summary="summary.data.value"
      :title="isRefund ? 'To receive from vendors' : 'To pay to vendors'"
      :due="filter === 'OPEN' ? due : null"
      :status="filter"
      class="mb-4"
      @due="pickDue"
      @status="(s) => pickFilter(filter === s ? 'all' : s)"
    />

    <FilterToolbar :model-value="filter" :options="filters" class="mb-4" @update:model-value="pickFilter">
      <template #append>
        <v-menu :close-on-content-click="false" location="bottom end">
          <template #activator="{ props: menu }">
            <v-btn v-bind="menu" variant="outlined" class="text-none dates" prepend-icon="mdi-calendar-range" :color="dateFrom || dateTo ? 'primary' : undefined">
              {{ dateFrom || dateTo ? `${dateFrom ? formatDate(dateFrom) : '…'} – ${dateTo ? formatDate(dateTo) : '…'}` : 'Any date' }}
            </v-btn>
          </template>
          <v-card class="date-card" rounded="lg">
            <AppDatePicker v-model="dateFrom" label="From" density="compact" hide-details />
            <AppDatePicker v-model="dateTo" label="Until" density="compact" hide-details />
          </v-card>
        </v-menu>
        <SearchField v-model="search" :placeholder="`Search number, vendor or reference…`" />
        <ViewSwitcher v-model="viewMode" :available-views="['list', 'kanban']" />
      </template>
    </FilterToolbar>

    <div v-if="hasLink" class="link-filter mb-3">
      <v-icon icon="mdi-link-variant" size="16" />
      <span>Showing the {{ noun }}s linked to the record you came from</span>
      <v-btn variant="text" class="link-btn" @click="router.replace({ path: route.path })">Show all</v-btn>
    </div>

    <v-alert v-if="uploadError" type="error" variant="tonal" density="compact" class="mb-4" closable @click:close="uploadError = null">{{ uploadError }}</v-alert>
    <v-alert v-if="list.error.value" type="error" variant="tonal" density="compact" class="mb-4">{{ list.error.value }}</v-alert>

    <template v-if="viewMode === 'list'">
      <BulkSelectionBar :selected-count="selectedRows.length" :busy="bulk.busy.value" :result="bulk.result.value" @export="exportCsv" @clear="selected = []" @dismiss-result="bulk.dismiss">
        <template #actions>
          <v-btn v-if="canPay && payable.length" color="primary" variant="flat" size="small" class="text-none" prepend-icon="mdi-cash-fast" @click="payOpen = true">
            {{ isRefund ? 'Receive' : 'Pay' }} {{ formatIdr(payable.reduce((s, d) => s + Number(d.amountDue), 0)) }}
          </v-btn>
          <v-btn v-if="canPost && drafts.length" variant="text" size="small" class="text-none" prepend-icon="mdi-check-decagram-outline" :loading="bulk.busy.value" @click="postDrafts">Post {{ drafts.length }} draft{{ drafts.length === 1 ? '' : 's' }}</v-btn>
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
        :empty-icon="DOCUMENT_META[documentType].icon"
        :empty-title="filter === 'all' && !search ? `No ${noun}s yet` : `No ${noun}s match`"
        :empty-description="isRefund ? 'Enter a refund here, or create it from the bill it corrects.' : 'Enter a bill, upload its PDF, or bill a confirmed purchase order.'"
        :empty-action-label="canCreate && filter === 'all' && !search ? `New ${noun}` : undefined"
        @update:page="page = $event"
        @update:limit="limit = $event"
        @row-click="nav.openInvoice"
        @empty-action="nav.newInvoice(documentType)"
      >
        <template #cell:documentNumber="{ item }">
          <span class="wp-code">{{ item.documentNumber ?? 'Draft' }}</span>
          <v-tooltip v-if="item.autoPost !== 'no' && item.status === 'DRAFT'" text="Posts itself on its accounting date" location="top">
            <template #activator="{ props: tip }"><v-icon v-bind="tip" icon="mdi-calendar-sync-outline" size="16" class="ml-1" aria-label="Posts itself on its accounting date" /></template>
          </v-tooltip>
        </template>
        <template #cell:partnerName="{ item }">
          <v-btn variant="text" class="link-btn" @click.stop="openContact(item.partnerId, item.partnerName)">{{ item.partnerName }}</v-btn>
        </template>
        <template #cell:invoiceDate="{ item }">{{ formatDate(item.invoiceDate) }}</template>
        <template #cell:dueDate="{ item }"><DueDate :date="item.dueDate" :open="item.status === 'POSTED' && Number(item.amountDue) > 0" /></template>
        <template #cell:totalAmount="{ item }"><span class="wp-num">{{ formatIdr(item.totalAmount) }}</span></template>
        <template #cell:amountDue="{ item }"><span class="wp-num wp-strong">{{ item.status === 'POSTED' ? formatIdr(item.amountDue) : '—' }}</span></template>
        <template #cell:status="{ item }">
          <div class="chips">
            <InvoiceStateChips :status="item.status" :payment-state="item.paymentState" />
            <span v-if="item.paymentBlocked" class="mark"><v-icon icon="mdi-hand-back-right-outline" size="14" />On hold</span>
            <span v-if="item.status === 'POSTED' && !item.reviewed" class="mark"><v-icon icon="mdi-eye-check-outline" size="14" />To review</span>
          </div>
        </template>
      </DataTable>

      <dl v-if="totals && (list.data.value?.total ?? 0) > 0" class="sums" :aria-label="`Totals of ${list.data.value!.total} ${noun}s`">
        <div><dt>Untaxed</dt><dd>{{ formatIdr(totals.untaxedAmount) }}</dd></div>
        <div><dt>Tax</dt><dd>{{ formatIdr(totals.taxAmount) }}</dd></div>
        <div><dt>Total</dt><dd>{{ formatIdr(totals.totalAmount) }}</dd></div>
        <div><dt>Amount due</dt><dd class="wp-strong">{{ formatIdr(totals.amountDue) }}</dd></div>
      </dl>
    </template>

    <template v-else>
      <KanbanBoard :columns="kanbanColumns" :items="rows" :column-of="columnOf" disabled @open="nav.openInvoice">
        <template #card="{ item }">
          <div class="kcard" @click="nav.openInvoice(item)">
            <div class="kcard-row"><span class="wp-code">{{ item.partnerName }}</span></div>
            <div class="kcard-row"><span class="wp-muted">{{ documentTitle(item) }}</span><span class="wp-num wp-strong">{{ formatIdr(item.totalAmount) }}</span></div>
            <div class="kcard-row">
              <span class="wp-muted">{{ item.vendorReference }}</span>
              <span v-if="overdue(item)" class="wp-negative text-caption">Overdue</span>
              <span v-else-if="item.paymentBlocked" class="wp-muted">On hold</span>
            </div>
          </div>
        </template>
      </KanbanBoard>
      <PaginationControl v-if="(list.data.value?.total ?? 0) > 0" class="mt-2" :total="list.data.value?.total ?? 0" :page="page" :limit="limit" :disabled="list.loading.value" @update:page="page = $event" @update:limit="limit = $event" />
    </template>

    <BulkPayDialog v-model="payOpen" :documents="payable" @paid="refresh" />

    <div v-if="dropping" class="drop" aria-hidden="true"><v-icon icon="mdi-file-upload-outline" size="32" />Drop to start a {{ noun }} from this file</div>
  </div>
</template>

<style scoped>
.dates {
  height: 40px;
  font-weight: 500;
}

.date-card {
  display: flex;
  gap: 8px;
  width: 380px;
  max-width: 90vw;
  margin-top: 4px;
  padding: 12px;
  border: 1px solid var(--erp-border);
}

.link-filter {
  display: flex;
  align-items: center;
  gap: 8px;
  font-size: 13px;
  color: var(--erp-text-secondary);
}

.chips {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 4px 8px;
}

.mark {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  font-size: 12px;
  color: var(--erp-text-secondary);
  white-space: nowrap;
}

.sums {
  display: flex;
  flex-wrap: wrap;
  gap: 4px 24px;
  margin: 12px 4px 0;
  font-size: 13px;
}

.sums div {
  display: flex;
  gap: 8px;
}

.sums dt {
  color: var(--erp-text-secondary);
}

.sums dd {
  margin: 0;
  font-variant-numeric: tabular-nums;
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

.drop {
  position: fixed;
  inset: 96px 12px 12px;
  z-index: 10;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 8px;
  border: 2px dashed var(--erp-action);
  border-radius: var(--erp-radius-lg);
  background-color: color-mix(in srgb, var(--erp-primary-soft) 92%, transparent);
  font-size: 15px;
  font-weight: 600;
  color: var(--erp-text-primary);
  pointer-events: none;
}
</style>
