<script setup lang="ts">
import { ref, computed, onMounted, watch } from 'vue';
import { useRoute, useRouter } from 'vue-router';
import type { SalesOrderListItemDto } from '@nusa-erp/core-manifest';
import { useSalesStore } from '@/stores/sales';
import { useWorkspaceStore } from '@/stores/workspace';
import { useAuthStore } from '@/stores/auth';
import { useMasterDataNavigation } from '@/composables/useMasterDataNavigation';
import PageHeader from '@/components/common/PageHeader.vue';
import DataTable, { type DataTableColumn } from '@/components/common/DataTable.vue';
import KanbanBoard from '@/components/common/KanbanBoard.vue';
import ViewSwitcher, { type ViewMode } from '@/components/common/ViewSwitcher.vue';
import PaginationControl from '@/components/fragments/PaginationControl.vue';
import ErpStatusChip from '@/components/erp/ErpStatusChip.vue';
import SearchField from '@/components/fragments/SearchField.vue';
import FilterToolbar, { type FilterOption } from '@/components/fragments/FilterToolbar.vue';
import FilterFacets from '@/components/fragments/FilterFacets.vue';
import ToggleFilter from '@/components/fragments/ToggleFilter.vue';
import CancelOrderModal from './CancelOrderModal.vue';
import { salesApiService, type SalesQueryParams, type SalesStatusCountsDto } from '@/features/sales/api/sales.service';
import { useSalesListFilters } from '@/features/sales/composables/useSalesListFilters';
import { useBulkAction } from '@/features/sales/composables/useBulkAction';

const route = useRoute();

const router = useRouter();
const salesStore = useSalesStore();
const workspaceStore = useWorkspaceStore();
const authStore = useAuthStore();
const { openContact } = useMasterDataNavigation();

const currentViewMode = ref<ViewMode>('list');

const invoiceColumns: Array<{ key: NonNullable<SalesQueryParams['invoiceStatus']>; label: string; tone: string }> = [
  { key: 'TO_INVOICE', label: 'To invoice', tone: 'var(--erp-status-warning)' },
  { key: 'UPSELLING', label: 'Upselling', tone: 'var(--erp-status-info)' },
  { key: 'NOTHING', label: 'Nothing to invoice', tone: 'var(--erp-text-secondary)' },
  { key: 'INVOICED', label: 'Invoiced', tone: 'var(--erp-status-success)' },
];
const cancelledColumn = { key: 'CANCELLED', label: 'Cancelled', tone: 'var(--erp-status-error)' };
const columnOf = (o: SalesOrderListItemDto) => (o.status === 'CANCELLED' ? 'CANCELLED' : (o.invoiceStatus || 'NOTHING'));

type FilterPreset = 'all' | 'CONFIRMED' | 'CANCELLED';
// Like Odoo's Sales Orders, the list opens on confirmed orders; a report row can open it on another status
const presetFromRoute = (): FilterPreset => (route.query.status === 'CANCELLED' || route.query.status === 'all' ? (route.query.status as FilterPreset) : 'CONFIRMED');
const activePreset = ref<FilterPreset>(presetFromRoute());
// Orders per status over every page (the list itself only holds one page)
const statusCounts = ref<SalesStatusCountsDto | null>(null);
const invoiceCounts = ref<Record<string, number>>({});
const filterOptions = computed<FilterOption[]>(() => {
  const c = statusCounts.value?.counts;
  return [
    { id: 'CONFIRMED', label: 'Confirmed', badge: c?.CONFIRMED },
    { id: 'CANCELLED', label: 'Cancelled', badge: c?.CANCELLED },
    { id: 'all', label: 'All', badge: c ? c.CONFIRMED + c.CANCELLED : undefined },
  ];
});
const kanbanColumns = computed(() => {
  if (activePreset.value === 'CONFIRMED') return invoiceColumns;
  if (activePreset.value === 'CANCELLED') return [cancelledColumn];
  return [...invoiceColumns, cancelledColumn];
});
const kanbanCounts = computed(() => (statusCounts.value ? { ...invoiceCounts.value, CANCELLED: statusCounts.value.counts.CANCELLED } : undefined));

const filters = useSalesListFilters(() => salesStore.orders.find((o) => o.opportunityId === route.query.opportunityId)?.opportunityTitle);
const facets = computed(() => filters.facets.value.filter((f) => !(f.key === 'salespersonId' && filters.mine.value)));
const bulk = useBulkAction();
const selected = ref<string[]>([]);
const cancellable = computed(() => (canCancel.value ? salesStore.orders.filter((o) => selected.value.includes(o.id) && o.status === 'CONFIRMED') : []));
const isBulkCancelOpen = ref(false);

const searchQuery = ref('');
const sortBy = ref<string>('createdAt');
const sortOrder = ref<'asc' | 'desc'>('desc');
const currentPage = ref(1);
const pageSize = ref(20);

const isCancelModalOpen = ref(false);
const selectedOrder = ref<SalesOrderListItemDto | null>(null);

const canCreate = computed(() => authStore.hasPermission('sales.create'));
const canCancel = computed(() => authStore.hasPermission('sales.cancel'));

const columns: DataTableColumn[] = [
  { key: 'documentNumber', label: 'Number', sortable: true, width: '160px' },
  { key: 'customerName', label: 'Customer', sortable: true },
  { key: 'quotationDate', label: 'Quotation date', width: '130px', sortable: true },
  { key: 'confirmedAt', label: 'Confirmed', width: '140px' },
  { key: 'totalAmount', label: 'Total', sortable: true, width: '160px' },
  { key: 'invoiceStatus', label: 'Invoice Status', width: '140px' },
  { key: 'status', label: 'Status', width: '130px' },
];

function buildQueryParams() {
  const params: SalesQueryParams = {
    search: searchQuery.value.trim() || undefined,
    sortBy: sortBy.value,
    sortOrder: sortOrder.value,
    page: currentPage.value,
    limit: pageSize.value,
    // Opened from a related record (customer, opportunity, report row): only its documents
    ...filters.params(),
  };
  if (activePreset.value !== 'all') params.status = activePreset.value;
  return params;
}

async function loadData() {
  selected.value = [];
  const { page: _page, limit: _limit, sortBy: _sortBy, sortOrder: _sortOrder, status: _status, ...scope } = buildQueryParams();
  const tasks: Promise<unknown>[] = [salesStore.fetchOrders(buildQueryParams()), salesApiService.getOrderStatusCounts(scope).then((c) => (statusCounts.value = c))];
  if (currentViewMode.value === 'kanban') {
    tasks.push(
      ...invoiceColumns.map((col) =>
        salesApiService.getOrderStatusCounts({ ...scope, invoiceStatus: col.key }).then((c) => (invoiceCounts.value = { ...invoiceCounts.value, [col.key]: c.counts.CONFIRMED })),
      ),
    );
  }
  await Promise.allSettled(tasks);
}

onMounted(loadData);

// The same tab can be re-opened with another filter (e.g. from a report row)
watch(
  () => route.fullPath,
  () => {
    if (route.path !== '/sales/orders') return;
    activePreset.value = presetFromRoute();
    currentPage.value = 1;
    loadData();
  },
);

watch(currentViewMode, (mode) => {
  if (mode === 'kanban') loadData();
});

function handlePresetChange() {
  currentPage.value = 1;
  loadData();
}

function handleSearch() {
  currentPage.value = 1;
  loadData();
}

function handleSort(colKey: string) {
  if (sortBy.value === colKey) {
    sortOrder.value = sortOrder.value === 'asc' ? 'desc' : 'asc';
  } else {
    sortBy.value = colKey;
    sortOrder.value = 'asc';
  }
  loadData();
}

function handlePageChange(page: number) {
  currentPage.value = page;
  loadData();
}

function handleLimitChange(limit: number) {
  pageSize.value = limit;
  currentPage.value = 1;
  loadData();
}

function formatIdr(amount: string | number | undefined | null): string {
  const num = typeof amount === 'string' ? parseFloat(amount) : Number(amount || 0);
  return new Intl.NumberFormat('id-ID', { style: 'currency', currency: 'IDR', maximumFractionDigits: 0 }).format(num);
}

function formatDate(dateStr: string | undefined | null): string {
  if (!dateStr) return '—';
  return new Date(dateStr).toLocaleDateString('en-GB', { year: 'numeric', month: 'short', day: 'numeric' });
}

function openOrderDetail(item: SalesOrderListItemDto) {
  workspaceStore.openTab({
    moduleId: 'sales',
    viewId: 'order-detail',
    recordId: item.id,
    title: item.documentNumber,
    icon: 'mdi-clipboard-list-outline',
    path: `/sales/orders/${item.id}`,
    closable: true,
  });
  router.push(`/sales/orders/${item.id}`);
}

function navigateToNew() {
  workspaceStore.openTab({
    moduleId: 'sales',
    viewId: 'quotation-new',
    title: 'New quotation',
    icon: 'mdi-plus-circle-outline',
    path: '/sales/quotations/new',
    closable: true,
  });
  router.push('/sales/quotations/new');
}

function promptCancel(item: SalesOrderListItemDto) {
  selectedOrder.value = item;
  isCancelModalOpen.value = true;
}

async function executeCancelOrder(reason: string) {
  if (!selectedOrder.value) return;
  try {
    await salesStore.cancelOrder(selectedOrder.value.id, reason);
    isCancelModalOpen.value = false;
    selectedOrder.value = null;
    await loadData();
  } catch {
    // The store keeps the message, shown above the list
    isCancelModalOpen.value = false;
  }
}

async function bulkCancel(reason: string) {
  await bulk.run(cancellable.value, 'Cancelled', (id) => salesApiService.cancelOrder(id, { reason }));
  isBulkCancelOpen.value = false;
  await loadData();
}
</script>

<template>
  <div class="wp-page pa-4 pa-md-6">
    <PageHeader title="Sales Order" subtitle="Quotations the customer has confirmed. Orders are the basis for deliveries and invoices.">
      <template #actions>
        <v-btn v-if="canCreate" color="primary" elevation="0" class="text-none" prepend-icon="mdi-plus" @click="navigateToNew">New quotation</v-btn>
      </template>
    </PageHeader>

    <FilterToolbar v-model="activePreset" :options="filterOptions" class="mb-4" @change="handlePresetChange">
      <template #append>
        <ToggleFilter v-model="filters.mine.value" label="My orders" icon="mdi-account-outline" />
        <SearchField v-model="searchQuery" placeholder="Search number or customer…" @search="handleSearch" />
        <ViewSwitcher v-model="currentViewMode" :available-views="['list', 'kanban']" />
      </template>
    </FilterToolbar>

    <FilterFacets :facets="facets" @remove="filters.removeFacet" />

    <v-alert v-if="salesStore.error" type="error" variant="tonal" density="compact" class="mb-4">{{ salesStore.error }}</v-alert>

    <v-alert
      v-if="bulk.result.value"
      :type="bulk.result.value.ok ? 'success' : 'warning'"
      variant="tonal"
      density="compact"
      closable
      class="mb-4"
      @click:close="bulk.dismiss"
    >
      <div>{{ bulk.result.value.summary }}</div>
      <ul v-if="bulk.result.value.failures.length" class="bulk-failures">
        <li v-for="line in bulk.result.value.failures" :key="line">{{ line }}</li>
      </ul>
    </v-alert>

    <div v-if="currentViewMode === 'list' && selected.length" class="bulk-bar" role="toolbar" aria-label="Actions on selected orders">
      <span class="bulk-count">{{ selected.length }} selected</span>
      <v-btn v-if="cancellable.length" variant="text" size="small" color="error" class="text-none" prepend-icon="mdi-cancel" :disabled="bulk.busy.value" @click="isBulkCancelOpen = true">
        Cancel ({{ cancellable.length }})
      </v-btn>
      <v-btn variant="text" size="small" class="text-none ml-auto" @click="selected = []">Clear selection</v-btn>
    </div>

    <DataTable
      v-if="currentViewMode === 'list'"
      v-model:selected="selected"
      selectable
      :columns="columns"
      :rows="salesStore.orders"
      :loading="salesStore.isLoading"
      :total="salesStore.ordersMeta.total"
      :page="salesStore.ordersMeta.page"
      :limit="salesStore.ordersMeta.limit"
      :sort-by="sortBy"
      :sort-order="sortOrder"
      empty-icon="mdi-clipboard-list-outline"
      :empty-title="searchQuery || activePreset !== 'all' ? 'No matching sales orders' : 'No sales orders yet'"
      :empty-description="searchQuery || activePreset !== 'all' ? 'Change the filter or search term.' : 'Orders appear here once a quotation is confirmed.'"
      @update:page="handlePageChange"
      @update:limit="handleLimitChange"
      @sort="handleSort"
      @row-click="openOrderDetail"
    >
      <template #cell:documentNumber="{ item, value }">
        <div class="d-flex align-center gap-1">
          <span class="wp-code">{{ value }}</span>
          <v-icon v-if="item.isLocked" icon="mdi-lock" size="14" color="grey" title="Locked order" />
        </div>
      </template>

      <template #cell:customerName="{ item, value }">
        <div>
          <button
            v-if="item.customerId"
            type="button"
            class="link-btn"
            @click.stop="openContact(item.customerId, value)"
          >
            {{ value }}
          </button>
          <span v-else>{{ value }}</span>
        </div>
        <div v-if="item.opportunityTitle" class="wp-muted">Opportunity: {{ item.opportunityTitle }}</div>
      </template>

      <template #cell:quotationDate="{ value }">{{ formatDate(value) }}</template>
      <template #cell:confirmedAt="{ value }">{{ formatDate(value) }}</template>

      <template #cell:totalAmount="{ value }">
        <span class="wp-num wp-strong">{{ formatIdr(value) }}</span>
      </template>

      <template #cell:invoiceStatus="{ item }">
        <v-chip v-if="item.invoiceStatus === 'TO_INVOICE'" size="small" color="warning" variant="flat" prepend-icon="mdi-receipt-text-outline">
          To Invoice
        </v-chip>
        <v-chip v-else-if="item.invoiceStatus === 'INVOICED'" size="small" color="success" variant="flat" prepend-icon="mdi-check-circle-outline">
          Invoiced
        </v-chip>
        <v-chip v-else-if="item.invoiceStatus === 'UPSELLING'" size="small" color="info" variant="flat">
          Upselling
        </v-chip>
        <span v-else class="text-caption text-muted">Nothing</span>
      </template>

      <template #cell:status="{ value }">
        <ErpStatusChip :status="value" />
      </template>

      <template #actions="{ item }">
        <v-tooltip v-if="canCancel && item.status === 'CONFIRMED'" text="Cancel order" location="top">
          <template #activator="{ props: tip }">
            <v-btn v-bind="tip" icon="mdi-cancel" variant="text" size="small" color="error" aria-label="Cancel order" @click.stop="promptCancel(item)" />
          </template>
        </v-tooltip>
      </template>
    </DataTable>

    <template v-else>
      <KanbanBoard :columns="kanbanColumns" :counts="kanbanCounts" :items="salesStore.orders" :column-of="columnOf" disabled @open="openOrderDetail">
        <template #card="{ item }">
          <div class="kcard" @click="openOrderDetail(item)">
            <div class="kcard-row">
              <div class="d-flex align-center gap-1">
                <span class="wp-code">{{ item.documentNumber }}</span>
                <v-icon v-if="item.isLocked" icon="mdi-lock" size="13" color="grey" title="Locked order" />
              </div>
              <span class="wp-muted">{{ formatDate(item.quotationDate) }}</span>
            </div>
            <div class="kcard-customer">{{ item.customerName }}</div>
            <div v-if="item.opportunityTitle" class="kcard-sub">
              <v-icon icon="mdi-lightbulb-outline" size="13" class="mr-1 text-muted" />
              <span>{{ item.opportunityTitle }}</span>
            </div>
            <div class="kcard-row mt-1">
              <v-chip v-if="item.invoiceStatus === 'TO_INVOICE'" size="x-small" color="warning" variant="flat">To Invoice</v-chip>
              <v-chip v-else-if="item.invoiceStatus === 'INVOICED'" size="x-small" color="success" variant="flat">Invoiced</v-chip>
              <v-chip v-else-if="item.invoiceStatus === 'UPSELLING'" size="x-small" color="info" variant="flat">Upselling</v-chip>
              <span v-else class="wp-muted text-caption">No invoice</span>
              <span class="wp-num wp-strong">{{ formatIdr(item.totalAmount) }}</span>
            </div>
          </div>
        </template>
      </KanbanBoard>
      <PaginationControl
        v-if="salesStore.ordersMeta.total > 0"
        class="mt-2"
        :total="salesStore.ordersMeta.total"
        :page="salesStore.ordersMeta.page"
        :limit="salesStore.ordersMeta.limit"
        :disabled="salesStore.isLoading"
        @update:page="handlePageChange"
        @update:limit="handleLimitChange"
      />
    </template>

    <CancelOrderModal
      v-model="isBulkCancelOpen"
      :document-number="`${cancellable.length} order${cancellable.length === 1 ? '' : 's'}`"
      :loading="bulk.busy.value"
      @confirm="bulkCancel"
    />

    <CancelOrderModal
      v-model="isCancelModalOpen"
      :document-number="selectedOrder?.documentNumber"
      :loading="salesStore.isLoading"
      @confirm="executeCancelOrder"
    />
  </div>
</template>

<style scoped>
.bulk-bar {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 4px 8px;
  margin-bottom: 12px;
  padding: 6px 12px;
  border: 1px solid var(--erp-border-control);
  border-radius: var(--erp-radius-md, 8px);
  background-color: var(--erp-primary-soft);
}

.bulk-count {
  font-size: 13px;
  font-weight: 600;
  color: var(--erp-text-primary);
}

.bulk-failures {
  margin: 4px 0 0;
  padding-left: 18px;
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
  align-items: center;
  gap: 4px 8px;
}

.kcard-customer {
  font-size: 13px;
  font-weight: 600;
  color: var(--erp-text-primary);
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.kcard-sub {
  font-size: 11px;
  color: var(--erp-text-secondary);
  display: flex;
  align-items: center;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
</style>
