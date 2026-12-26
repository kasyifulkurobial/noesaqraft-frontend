<script setup lang="ts">
import { computed, ref, watch } from 'vue';
import { useRoute, useRouter } from 'vue-router';
import type { DocumentGraphGroup, InvoiceDocumentType, InvoiceListItemDto } from '@nusa-erp/core-manifest';
import ActivityGrid from '@/components/common/ActivityGrid.vue';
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
import GraphPanel, { type GraphMeasure } from '@/features/invoicing/components/GraphPanel.vue';
import InvoiceStateChips from '@/features/invoicing/components/InvoiceStateChips.vue';
import OpenAmountsStrip from '@/features/invoicing/components/OpenAmountsStrip.vue';
import { invoicingApi, type DueFilter, type InvoiceQuery } from '@/features/invoicing/api/invoicing.service';
import DocumentPreview from '@/features/invoicing/components/DocumentPreview.vue';
import { useBillDocument } from '@/features/invoicing/composables/useBillDocument';
import { useInvoicingNavigation } from '@/features/invoicing/composables/useInvoicingNavigation';
import { DOCUMENT_META, documentTitle, formatDate, formatIdr, isOverdue } from '@/features/invoicing/invoicing.meta';
import { DOCUMENT_ACCEPT, documentFileError, setPendingUpload } from '@/features/invoicing/pending-upload';
import { useAuthStore } from '@/stores/auth';

/** Invoices, credit notes, bills and refunds: one page, the kind comes from the route */
const route = useRoute();
const router = useRouter();
const auth = useAuthStore();
const nav = useInvoicingNavigation();
const { openContact } = useMasterDataNavigation();

const documentType = route.meta.documentType as InvoiceDocumentType;
const TEXT: Record<InvoiceDocumentType, { noun: string; subtitle: string; open: string; toSettle: string; empty: string }> = {
  CUSTOMER_INVOICE: {
    noun: 'invoice',
    subtitle: 'What your customers owe you. Drafts have no journal impact until they are posted.',
    open: 'To receive from customers',
    toSettle: 'To receive',
    empty: 'Enter an invoice, upload a document to start from, or invoice a confirmed sales order.',
  },
  CUSTOMER_CREDIT_NOTE: {
    noun: 'credit note',
    subtitle: 'What you give back to customers: returned goods, price corrections and cancelled services.',
    open: 'To give back to customers',
    toSettle: 'To give back',
    empty: 'Enter a credit note here, or create it from the invoice it corrects.',
  },
  VENDOR_BILL: {
    noun: 'bill',
    subtitle: 'What you owe your vendors. Drop a PDF or a photo anywhere on this page to start a bill from it.',
    open: 'To pay to vendors',
    toSettle: 'To pay',
    empty: 'Enter a bill, upload its PDF, or bill a confirmed purchase order.',
  },
  VENDOR_CREDIT_NOTE: {
    noun: 'refund',
    subtitle: 'What vendors give back to you: returned goods, price corrections and cancelled services.',
    open: 'To receive from vendors',
    toSettle: 'To receive',
    empty: 'Enter a refund here, or create it from the bill it corrects.',
  },
};
const text = TEXT[documentType];
const isCustomer = DOCUMENT_META[documentType].side === 'CUSTOMER';
const isCredit = documentType.endsWith('CREDIT_NOTE');
const isBill = documentType === 'VENDOR_BILL';
const partnerLabel = isCustomer ? 'Customer' : 'Vendor';
/** Money leaves when a bill is paid or a customer gets money back */
const outbound = isBill || documentType === 'CUSTOMER_CREDIT_NOTE';
/** A credit note takes from what was invoiced */
const signed = (amount: string) => formatIdr(documentType === 'CUSTOMER_CREDIT_NOTE' ? 0 - Number(amount) : amount);

type Filter = 'all' | 'MINE' | 'RECEIPT' | 'DRAFT' | 'OPEN' | 'PAID' | 'REVIEW' | 'HOLD' | 'DP' | 'CANCELLED';
const viewMode = ref<ViewMode>('list');
/** Activity view: leave out the documents nothing is planned for */
const onlyPlanned = ref(true);
const filter = ref<Filter>('all');
const due = ref<DueFilter | null>(null);
const dateFrom = ref<string | null>(null);
const dateTo = ref<string | null>(null);
const search = ref('');
const page = ref(1);
const limit = ref(20);

watch(
  () => [route.query.status, route.query.reviewed, route.query.due] as const,
  ([qStatus, qReviewed, qDue]) => {
    const parsedDue = ['OPEN', 'OVERDUE', 'WEEK', 'LATER'].includes(String(qDue)) ? (qDue as DueFilter) : null;
    if (qStatus === 'DRAFT' || qStatus === 'CANCELLED') {
      filter.value = qStatus;
      due.value = null;
    } else if (qReviewed === 'false') {
      filter.value = 'REVIEW';
      due.value = null;
    } else if (parsedDue) {
      filter.value = 'OPEN';
      due.value = parsedDue;
    } else {
      filter.value = 'all';
      due.value = null;
    }
  },
  { immediate: true },
);

const LINK_KEYS = ['partnerId', 'salesOrderId', 'purchaseOrderId', 'originInvoiceId', 'downPayment', 'journalId'] as const;
const link = computed(() => Object.fromEntries(LINK_KEYS.flatMap((k) => (route.query[k] ? [[k, String(route.query[k])]] : []))));
const hasLink = computed(() => Object.keys(link.value).length > 0);

const query = computed<InvoiceQuery>(() => ({
  documentType,
  ...(filter.value === 'DRAFT' || filter.value === 'CANCELLED' ? { status: filter.value } : {}),
  ...(filter.value === 'OPEN' ? { due: due.value ?? 'OPEN' } : {}),
  ...(filter.value === 'PAID' ? { paymentState: 'PAID' } : {}),
  ...(filter.value === 'REVIEW' ? { reviewed: 'false' } : {}),
  ...(filter.value === 'HOLD' ? { blocked: 'true' } : {}),
  ...(filter.value === 'RECEIPT' ? { receipt: 'true' } : {}),
  ...(filter.value === 'DP' ? { downPayment: true } : {}),
  ...(filter.value === 'MINE' ? { salespersonId: auth.user?.id } : {}),
  ...(viewMode.value === 'activity' && onlyPlanned.value ? { activity: 'true' as const } : {}),
  ...link.value,
  dateFrom: dateFrom.value ?? undefined,
  dateTo: dateTo.value ?? undefined,
  search: search.value.trim() || undefined,
  page: page.value,
  limit: limit.value,
}));
const list = useRequest(() => invoicingApi.getInvoices(query.value));
const summary = useRequest(() => invoicingApi.getDocumentsSummary(documentType));
const rows = computed(() => list.data.value?.items ?? []);
const totals = computed(() => list.data.value?.totals);

const selected = ref<string[]>([]);
const selectedRows = computed(() => rows.value.filter((r) => selected.value.includes(r.id)));

watch([filter, due, search, link, dateFrom, dateTo, limit, viewMode, onlyPlanned], () => (page.value = 1));
watch(
  query,
  () => {
    selected.value = [];
    void list.run();
  },
  { immediate: true, deep: true },
);
void summary.run();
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

const filters: FilterOption[] = [
  { id: 'all', label: 'All' },
  ...(isCustomer ? [{ id: 'MINE', label: `My ${text.noun}s` }] : []),
  { id: 'DRAFT', label: 'Draft' },
  { id: 'OPEN', label: text.toSettle },
  { id: 'PAID', label: isCredit ? 'Settled' : 'Paid' },
  { id: 'REVIEW', label: 'To review' },
  ...(isBill ? [{ id: 'HOLD', label: 'On hold' }, { id: 'RECEIPT', label: 'Receipts' }] : []),
  ...(documentType === 'CUSTOMER_INVOICE' ? [{ id: 'DP', label: 'Down payment' }] : []),
  { id: 'CANCELLED', label: 'Cancelled' },
];
const STATE_NAMES = { DRAFT: 'Draft', NOT_PAID: 'Not paid', PARTIAL: 'Partially paid', PAID: isCredit ? 'Settled' : 'Paid', CANCELLED: 'Cancelled' };
const graphGroups = [
  { value: 'month', title: 'Month' },
  { value: 'partner', title: partnerLabel },
  ...(isCustomer ? [{ value: 'salesperson', title: 'Salesperson' }] : []),
  { value: 'status', title: 'Status' },
];
const graphMeasures: GraphMeasure[] = [
  { value: 'total', title: 'Total', series: [{ field: 'totalAmount', name: 'Total' }] },
  { value: 'untaxed', title: 'Tax excluded', series: [{ field: 'untaxedAmount', name: 'Tax excluded' }] },
  { value: 'due', title: 'Amount due', series: [{ field: 'amountDue', name: 'Amount due' }] },
  { value: 'count', title: `Number of ${text.noun}s` },
];
const graphFilters = computed(() => ({ ...query.value, page: undefined, limit: undefined }));
const loadGraph = (groupBy: string) => invoicingApi.getInvoiceGraph({ ...graphFilters.value, groupBy: groupBy as DocumentGraphGroup });
const columns: DataTableColumn[] = [
  { key: 'documentNumber', label: 'Number', width: '215px' },
  ...(isBill ? [{ key: 'kind', label: 'Type', width: '100px' }] : []),
  { key: 'partnerName', label: partnerLabel, minWidth: '180px' },
  ...(isCustomer ? [] : [{ key: 'vendorReference', label: 'Bill reference', width: '150px' }]),
  { key: 'invoiceDate', label: 'Date', width: '110px' },
  { key: 'dueDate', label: 'Due', width: '130px' },
  ...(isCustomer ? [{ key: 'salespersonName', label: 'Salesperson', width: '140px' }] : []),
  ...(isCustomer ? [{ key: 'untaxedAmount', label: 'Tax excluded', width: '130px' }] : []),
  { key: 'totalAmount', label: 'Total', width: '130px' },
  { key: 'amountDue', label: 'Amount due', width: '130px' },
  { key: 'status', label: 'Status', width: '160px' },
];
const kanbanColumns = [
  { key: 'DRAFT', label: 'Draft', tone: 'var(--erp-text-secondary)' },
  { key: 'NOT_PAID', label: 'Not paid', tone: 'var(--erp-status-warning)' },
  { key: 'PARTIAL', label: 'Partially paid', tone: 'var(--erp-status-info)' },
  { key: 'PAID', label: 'Paid', tone: 'var(--erp-status-success)' },
  { key: 'CANCELLED', label: 'Cancelled', tone: 'var(--erp-status-error)' },
];
const columnOf = (d: InvoiceListItemDto) => (d.status === 'POSTED' ? d.paymentState : d.status);
const kindOf = (d: InvoiceListItemDto) => (d.isDownPayment ? 'Down payment' : d.isReceipt ? 'Receipt' : text.noun[0]!.toUpperCase() + text.noun.slice(1));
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
    DOCUMENT_META[documentType].plural,
    [
      { label: 'Number', value: (d: InvoiceListItemDto) => d.documentNumber ?? 'Draft' },
      { label: 'Type', value: kindOf },
      { label: partnerLabel, value: (d: InvoiceListItemDto) => d.partnerName },
      { label: 'Reference', value: (d: InvoiceListItemDto) => d.vendorReference },
      ...(isCustomer ? [{ label: 'Salesperson', value: (d: InvoiceListItemDto) => d.salespersonName }] : []),
      { label: 'Source', value: (d: InvoiceListItemDto) => d.originDocumentNumber },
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

// The document of a row, beside the list
const original = useBillDocument(() => isCustomer);
const shownId = ref<string | null>(null);
function preview(d: InvoiceListItemDto) {
  if (shownId.value === d.id) return closePreview();
  shownId.value = d.id;
  void original.load(d.id, true);
}
function closePreview() {
  shownId.value = null;
  original.clear();
}
watch(rows, (now) => shownId.value && !now.some((d) => d.id === shownId.value) && closePreview());

const fileInput = ref<HTMLInputElement | null>(null);
const dropping = ref(false);
const uploadError = ref<string | null>(null);
function useFile(file: File | null | undefined) {
  dropping.value = false;
  if (!file || !canCreate.value) return;
  uploadError.value = documentFileError(file);
  if (uploadError.value) return;
  setPendingUpload(file);
  nav.newInvoice(documentType, link.value.partnerId);
}
function onDragOver(e: DragEvent) {
  if (canCreate.value && e.dataTransfer?.types.includes('Files')) dropping.value = true;
}
</script>

<template>
  <div class="wp-page pa-4 pa-md-6" :class="{ dropping }" @dragover.prevent="onDragOver" @dragleave.self="dropping = false" @drop.prevent="useFile($event.dataTransfer?.files[0])">
    <PageHeader
      :title="DOCUMENT_META[documentType].plural"
      :subtitle="text.subtitle"
    >
      <template v-if="canCreate" #actions>
        <input ref="fileInput" type="file" :accept="DOCUMENT_ACCEPT" class="d-none" @change="useFile(($event.target as HTMLInputElement).files?.[0]); ($event.target as HTMLInputElement).value = ''" />
        <v-btn variant="outlined" class="text-none" prepend-icon="mdi-file-upload-outline" @click="fileInput?.click()">Upload</v-btn>
        <v-btn color="primary" elevation="0" class="text-none" prepend-icon="mdi-plus" @click="nav.newInvoice(documentType, link.partnerId)">New {{ text.noun }}</v-btn>
      </template>
    </PageHeader>

    <OpenAmountsStrip
      v-if="summary.data.value && !hasLink"
      :summary="summary.data.value"
      :title="text.open"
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
        <SearchField v-model="search" :placeholder="`Search number, ${partnerLabel.toLowerCase()} or reference…`" />
        <ViewSwitcher v-model="viewMode" :available-views="['list', 'kanban', 'graph', 'activity']" />
      </template>
    </FilterToolbar>

    <div v-if="hasLink" class="link-filter mb-3">
      <v-icon icon="mdi-link-variant" size="16" />
      <span>Showing the {{ text.noun }}s linked to the record you came from</span>
      <v-btn variant="text" class="link-btn" @click="router.replace({ path: route.path })">Show all</v-btn>
    </div>

    <v-alert v-if="uploadError" type="error" variant="tonal" density="compact" class="mb-4" closable @click:close="uploadError = null">{{ uploadError }}</v-alert>
    <v-alert v-if="list.error.value" type="error" variant="tonal" density="compact" class="mb-4">{{ list.error.value }}</v-alert>

    <template v-if="viewMode === 'list'">
      <BulkSelectionBar :selected-count="selectedRows.length" :busy="bulk.busy.value" :result="bulk.result.value" @export="exportCsv" @clear="selected = []" @dismiss-result="bulk.dismiss">
        <template #actions>
          <v-btn v-if="canPay && payable.length" color="primary" variant="flat" size="small" class="text-none" prepend-icon="mdi-cash-fast" @click="payOpen = true">
            {{ outbound ? 'Pay' : 'Receive' }} {{ formatIdr(payable.reduce((s, d) => s + Number(d.amountDue), 0)) }}
          </v-btn>
          <v-btn v-if="canPost && drafts.length" variant="text" size="small" class="text-none" prepend-icon="mdi-check-decagram-outline" :loading="bulk.busy.value" @click="postDrafts">Post {{ drafts.length }} draft{{ drafts.length === 1 ? '' : 's' }}</v-btn>
        </template>
      </BulkSelectionBar>

      <div :class="{ split: shownId }">
      <div class="table">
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
        :empty-title="filter === 'all' && !search ? `No ${text.noun}s yet` : `No ${text.noun}s match`"
        :empty-description="text.empty"
        :empty-action-label="canCreate && filter === 'all' && !search ? `New ${text.noun}` : undefined"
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
          <v-tooltip :text="shownId === item.id ? 'Close the preview' : 'Preview the document'" location="top">
            <template #activator="{ props: tip }"><v-btn v-bind="tip" :icon="shownId === item.id ? 'mdi-file-eye' : 'mdi-file-eye-outline'" size="x-small" variant="text" color="primary" :aria-label="`Preview the document of ${documentTitle(item)}`" :aria-pressed="shownId === item.id" @click.stop="preview(item)" /></template>
          </v-tooltip>
          <span v-if="isCustomer && (item.isDownPayment || item.originDocumentNumber)" class="source">{{ [item.isDownPayment ? 'Down payment' : null, item.originDocumentNumber].filter(Boolean).join(' · ') }}</span>
        </template>
        <template #cell:kind="{ item }">{{ kindOf(item) }}</template>
        <template #cell:partnerName="{ item }">
          <v-btn variant="text" class="link-btn" @click.stop="openContact(item.partnerId, item.partnerName)">{{ item.partnerName }}</v-btn>
        </template>
        <template #cell:salespersonName="{ item }">{{ item.salespersonName ?? '—' }}</template>
        <template #cell:invoiceDate="{ item }">{{ formatDate(item.invoiceDate) }}</template>
        <template #cell:dueDate="{ item }"><DueDate :date="item.dueDate" :open="item.status === 'POSTED' && Number(item.amountDue) > 0" /></template>
        <template #cell:untaxedAmount="{ item }"><span class="wp-num">{{ signed(item.untaxedAmount) }}</span></template>
        <template #cell:totalAmount="{ item }"><span class="wp-num">{{ signed(item.totalAmount) }}</span></template>
        <template #cell:amountDue="{ item }"><span class="wp-num wp-strong">{{ item.status === 'POSTED' ? signed(item.amountDue) : '—' }}</span></template>
        <template #cell:status="{ item }">
          <div class="chips">
            <InvoiceStateChips :status="item.status" :payment-state="item.paymentState" />
            <span v-if="item.paymentBlocked" class="mark"><v-icon icon="mdi-hand-back-right-outline" size="14" />On hold</span>
            <span v-if="item.status === 'POSTED' && !item.reviewed" class="mark"><v-icon icon="mdi-eye-check-outline" size="14" />To review</span>
          </div>
        </template>
      </DataTable>

      <dl v-if="totals && (list.data.value?.total ?? 0) > 0" class="wp-sums" :aria-label="`Totals of ${list.data.value!.total} ${text.noun}s`">
        <div><dt>Untaxed</dt><dd>{{ signed(totals.untaxedAmount) }}</dd></div>
        <div><dt>Tax</dt><dd>{{ signed(totals.taxAmount) }}</dd></div>
        <div><dt>Total</dt><dd>{{ signed(totals.totalAmount) }}</dd></div>
        <div><dt>Amount due</dt><dd class="wp-strong">{{ signed(totals.amountDue) }}</dd></div>
      </dl>
      </div>
      <DocumentPreview v-if="shownId" :view="original.view.value" :loading="original.loading.value" class="original" @hide="closePreview" />
      </div>
    </template>

    <GraphPanel v-else-if="viewMode === 'graph'" :load="loadGraph" :filters="graphFilters" :groups="graphGroups" :measures="graphMeasures" :names="STATE_NAMES" :noun="text.noun" />

    <template v-else>
      <ActivityGrid
        v-if="viewMode === 'activity'"
        v-model:only-planned="onlyPlanned"
        :document-type="isCustomer ? 'INVOICE' : 'VENDOR_BILL'"
        :items="rows"
        :loading="list.loading.value"
        :title-of="documentTitle"
        :noun="text.noun"
        @open="nav.openInvoice"
        @changed="list.run"
      >
        <template #record="{ item }">{{ item.partnerName }} · {{ signed(item.totalAmount) }}</template>
      </ActivityGrid>
      <KanbanBoard v-else :columns="kanbanColumns" :items="rows" :column-of="columnOf" disabled @open="nav.openInvoice">
        <template #card="{ item }">
          <div class="kcard" @click="nav.openInvoice(item)">
            <div class="kcard-row"><span class="wp-code">{{ item.partnerName }}</span></div>
            <div class="kcard-row"><span class="wp-muted">{{ documentTitle(item) }}</span><span class="wp-num wp-strong">{{ signed(item.totalAmount) }}</span></div>
            <div class="kcard-row">
              <span class="wp-muted">{{ item.vendorReference ?? item.originDocumentNumber }}</span>
              <span v-if="overdue(item)" class="wp-negative text-caption">Overdue</span>
              <span v-else-if="item.paymentBlocked" class="wp-muted">On hold</span>
            </div>
          </div>
        </template>
      </KanbanBoard>
      <PaginationControl v-if="(list.data.value?.total ?? 0) > 0" class="mt-2" :total="list.data.value?.total ?? 0" :page="page" :limit="limit" :disabled="list.loading.value" @update:page="page = $event" @update:limit="limit = $event" />
    </template>

    <BulkPayDialog v-model="payOpen" :documents="payable" @paid="refresh" />

    <div v-if="dropping" class="drop" aria-hidden="true"><v-icon icon="mdi-file-upload-outline" size="32" />Drop to start {{ text.noun === 'invoice' ? 'an' : 'a' }} {{ text.noun }} from this file</div>
  </div>
</template>

<style scoped>
.table {
  min-width: 0;
}

.original {
  margin-top: 16px;
}

@media (min-width: 1200px) {
  .split {
    display: grid;
    grid-template-columns: minmax(0, 1fr) minmax(360px, 36%);
    align-items: start;
    gap: 16px;
  }

  .original {
    position: sticky;
    top: 12px;
    margin-top: 0;
  }
}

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

.source {
  display: block;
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
