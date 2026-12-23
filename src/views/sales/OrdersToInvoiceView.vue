<script setup lang="ts">
import { ref, onMounted, computed, watch } from 'vue';
import { useRouter, useRoute } from 'vue-router';
import { salesApiService, type SalesQueryParams } from '@/features/sales/api/sales.service';
import { invoicingApi } from '@/features/invoicing/api/invoicing.service';
import { newKey } from '@/features/invoicing/invoicing.meta';
import type { SalesOrderListItemDto } from '@nusa-erp/core-manifest';
import PageHeader from '@/components/common/PageHeader.vue';
import SearchField from '@/components/fragments/SearchField.vue';
import DataTable, { type DataTableColumn } from '@/components/common/DataTable.vue';
import { useMasterDataNavigation } from '@/composables/useMasterDataNavigation';
import { useModuleRegistryStore } from '@/stores/moduleRegistry';
import { useWorkspaceStore } from '@/stores/workspace';
import { useInvoicingNavigation } from '@/features/invoicing/composables/useInvoicingNavigation';

function formatCurrency(amount: string | number | undefined | null): string {
  const num = typeof amount === 'string' ? parseFloat(amount) : Number(amount || 0);
  return new Intl.NumberFormat('id-ID', { style: 'currency', currency: 'IDR', maximumFractionDigits: 0 }).format(num);
}

function formatDate(dateStr: string | undefined | null): string {
  if (!dateStr) return '—';
  return new Date(dateStr).toLocaleDateString('en-GB', { year: 'numeric', month: 'short', day: 'numeric' });
}

const router = useRouter();
const route = useRoute();
const registry = useModuleRegistryStore();
const workspaceStore = useWorkspaceStore();
const invoicingNav = useInvoicingNavigation();
const { openContact } = useMasterDataNavigation();

const isUpsellMode = computed(() => route.path.includes('upsell'));

const pageTitle = computed(() => (isUpsellMode.value ? 'Orders to Upsell' : 'Orders to Invoice'));
const pageSubtitle = computed(() =>
  isUpsellMode.value
    ? 'Sales orders where delivered or service quantities exceed the originally ordered amount, requiring customer approval or an invoice update'
    : 'Confirmed sales orders that have delivered or ordered quantities ready for customer invoice generation',
);

const loading = ref(false);
const loadError = ref<string | null>(null);
const orders = ref<SalesOrderListItemDto[]>([]);
const search = ref('');
const currentPage = ref(1);
const totalPages = ref(1);
const totalRecords = ref(0);
const pageSize = ref(20);

// Multi-selection state
const selectedIds = ref<string[]>([]);
const batchInvoiceDialogOpen = ref(false);
const batchCreating = ref(false);
const batchError = ref<string | null>(null);
const batchBasis = ref<'ORDERED' | 'DELIVERED'>('ORDERED');
const inventoryInstalled = computed(() => registry.isModuleInstalled('inventory'));

type CreatedInvoice = Parameters<typeof invoicingNav.openInvoice>[0];
/** What the last batch did: the drafts it created and the orders it could not invoice, with the reason */
const batchResult = ref<{ created: CreatedInvoice[]; failed: Array<{ order: string; message: string }> } | null>(null);

const isAllSelected = computed(
  () => orders.value.length > 0 && orders.value.every((o) => selectedIds.value.includes(o.id)),
);
const isSomeSelected = computed(
  () => selectedIds.value.length > 0 && !isAllSelected.value,
);

const selectedOrders = computed(() =>
  orders.value.filter((o) => selectedIds.value.includes(o.id)),
);

const selectedTotalAmount = computed(() =>
  // No exchange rates: the Rupiah total leaves out other currencies
  selectedOrders.value.reduce((sum, o) => sum + (o.currencyCode === 'IDR' ? parseFloat(o.totalAmount || '0') : 0), 0),
);

function toggleSelectAll() {
  if (isAllSelected.value) {
    selectedIds.value = [];
  } else {
    selectedIds.value = orders.value.map((o) => o.id);
  }
}

function toggleSelect(id: string) {
  const idx = selectedIds.value.indexOf(id);
  if (idx === -1) {
    selectedIds.value.push(id);
  } else {
    selectedIds.value.splice(idx, 1);
  }
}

const columns: DataTableColumn[] = [
  { key: 'select', label: '', width: '48px' },
  { key: 'documentNumber', label: 'Order Number', sortable: true },
  { key: 'customerName', label: 'Customer', sortable: true },
  { key: 'quotationDate', label: 'Order Date', sortable: true },
  { key: 'salespersonName', label: 'Salesperson' },
  { key: 'totalAmount', label: 'Total Amount', sortable: true },
  { key: 'invoiceStatus', label: 'Invoice Status' },
  { key: 'actions', label: 'Actions' },
];

async function loadData() {
  loading.value = true;
  loadError.value = null;
  try {
    const params: SalesQueryParams = {
      page: currentPage.value,
      limit: pageSize.value,
      search: search.value || undefined,
    };
    const res = isUpsellMode.value
      ? await salesApiService.getOrdersToUpsell(params)
      : await salesApiService.getOrdersToInvoice(params);

    orders.value = res.data;
    totalRecords.value = res.meta.total;
    totalPages.value = res.meta.totalPages;
    // Remove IDs from selected that are no longer in orders
    selectedIds.value = selectedIds.value.filter((id) => orders.value.some((o) => o.id === id));
  } catch (err: any) {
    loadError.value = err?.message || 'Orders could not be loaded.';
  } finally {
    loading.value = false;
  }
}

function handleSearch(val: string) {
  search.value = val;
  currentPage.value = 1;
  loadData();
}

function handlePageChange(page: number) {
  currentPage.value = page;
  loadData();
}

function handleLimitChange(nextLimit: number) {
  pageSize.value = nextLimit;
  currentPage.value = 1;
  loadData();
}

function viewDetail(row: SalesOrderListItemDto | string) {
  const id = typeof row === 'string' ? row : row.id;
  const title = typeof row === 'string' ? 'Order Detail' : row.documentNumber;
  workspaceStore.openTab({
    moduleId: 'sales',
    viewId: 'order-detail',
    recordId: id,
    title,
    icon: 'mdi-file-document-outline',
    path: `/sales/orders/${id}`,
    closable: true,
  });
  router.push(`/sales/orders/${id}`);
}

async function executeBatchInvoice() {
  if (selectedIds.value.length === 0) return;
  batchCreating.value = true;
  batchError.value = null;

  const created: CreatedInvoice[] = [];
  const failed: Array<{ order: string; message: string }> = [];

  for (const order of selectedOrders.value) {
    try {
      const res = await invoicingApi.invoiceSalesOrder(order.id, {
        kind: 'REGULAR',
        basis: batchBasis.value,
        requestKey: newKey(),
      });
      created.push(res.invoice);
    } catch (err: any) {
      failed.push({ order: order.documentNumber, message: err instanceof Error ? err.message : String(err) });
    }
  }

  batchCreating.value = false;
  batchResult.value = { created, failed };
  batchInvoiceDialogOpen.value = false;
  selectedIds.value = [];
  await loadData();
}

/** Like Odoo, the created drafts open: the invoice itself when there is one, otherwise the draft customer invoices */
function openCreatedInvoices() {
  const created = batchResult.value?.created ?? [];
  if (created.length === 1) invoicingNav.openInvoice(created[0]!);
  else invoicingNav.open('/invoicing/customer-invoices?status=DRAFT', 'Customer Invoices', 'mdi-receipt-text-outline', 'customer-invoices');
}

watch(() => route.path, () => {
  currentPage.value = 1;
  selectedIds.value = [];
  loadData();
});

onMounted(loadData);
</script>

<template>
  <div class="wp-page">
    <PageHeader
      :title="pageTitle"
      :subtitle="pageSubtitle"
    />

    <v-alert v-if="loadError" type="error" variant="tonal" density="compact" class="mb-3" closable @click:close="loadError = null">
      {{ loadError }}
    </v-alert>

    <v-alert
      v-if="batchResult"
      :type="batchResult.created.length ? (batchResult.failed.length ? 'warning' : 'success') : 'error'"
      variant="tonal"
      density="compact"
      closable
      class="mb-3"
      @click:close="batchResult = null"
    >
      <div class="d-flex align-center justify-space-between flex-wrap gap-2">
        <span>
          {{ batchResult.created.length ? `Created ${batchResult.created.length} draft customer invoice${batchResult.created.length === 1 ? '' : 's'}.` : 'No invoice was created.' }}
          {{ batchResult.failed.length ? `${batchResult.failed.length} order${batchResult.failed.length === 1 ? '' : 's'} could not be invoiced.` : '' }}
        </span>
        <v-btn v-if="batchResult.created.length" size="small" variant="text" class="text-none" prepend-icon="mdi-arrow-right" @click="openCreatedInvoices">
          {{ batchResult.created.length === 1 ? 'Open invoice' : 'View invoices' }}
        </v-btn>
      </div>
      <ul v-if="batchResult.failed.length" class="batch-failures">
        <li v-for="f in batchResult.failed" :key="f.order"><strong>{{ f.order }}</strong>: {{ f.message }}</li>
      </ul>
    </v-alert>

    <!-- Batch Selection Bar -->
    <v-card
      v-if="selectedIds.length > 0"
      variant="flat"
      color="primary-lighten-5"
      class="mb-3 pa-3 d-flex align-center justify-space-between flex-wrap gap-2 border border-primary rounded-lg"
    >
      <div class="d-flex align-center gap-3">
        <v-chip color="primary" variant="flat" size="small" class="font-weight-bold">
          {{ selectedIds.length }} orders selected
        </v-chip>
        <span class="text-caption text-primary font-weight-medium">
          Total: {{ formatCurrency(selectedTotalAmount) }}
        </span>
      </div>
      <div class="d-flex align-center gap-2">
        <v-btn
          color="primary"
          variant="flat"
          size="small"
          prepend-icon="mdi-receipt-text-plus-outline"
          :loading="batchCreating"
          @click="batchInvoiceDialogOpen = true"
        >
          Create Invoices ({{ selectedIds.length }})
        </v-btn>
        <v-btn variant="text" size="small" color="secondary" @click="selectedIds = []">
          Deselect All
        </v-btn>
      </div>
    </v-card>

    <div class="wp-toolbar">
      <SearchField
        :model-value="search"
        placeholder="Search number or customer…"
        @search="handleSearch"
      />
    </div>

    <DataTable
      :columns="columns"
      :rows="orders"
      :loading="loading"
      :total="totalRecords"
      :page="currentPage"
      :limit="pageSize"
      :empty-icon="isUpsellMode ? 'mdi-trending-up' : 'mdi-check-all'"
      :empty-title="isUpsellMode ? 'No Upsell Orders' : 'All caught up!'"
      :empty-description="isUpsellMode ? 'There are currently no orders with upselling quantities.' : 'There are currently no confirmed sales orders waiting to be invoiced.'"
      clickable-rows
      @update:page="handlePageChange"
      @update:limit="handleLimitChange"
      @row-click="viewDetail"
    >
      <template #header:select>
        <v-checkbox-btn
          aria-label="Select all orders"
          :model-value="isAllSelected"
          :indeterminate="isSomeSelected"
          density="compact"
          hide-details
          @click.stop="toggleSelectAll"
        />
      </template>

      <template #cell:select="{ item }">
        <v-checkbox-btn
          :aria-label="`Select order ${item.documentNumber}`"
          :model-value="selectedIds.includes(item.id)"
          density="compact"
          hide-details
          @click.stop="toggleSelect(item.id)"
        />
      </template>

      <template #cell:documentNumber="{ item }">
        <div class="d-flex align-center gap-2">
          <span class="font-weight-bold text-primary">{{ item.documentNumber }}</span>
          <v-icon v-if="item.isLocked" icon="mdi-lock" size="14" color="grey" title="Locked order" />
        </div>
      </template>

      <template #cell:customerName="{ item }">
        <div>
          <button
            v-if="item.customerId"
            type="button"
            class="link-btn font-weight-medium"
            @click.stop="openContact(item.customerId, item.customerName)"
          >
            {{ item.customerName }}
          </button>
          <div v-else class="font-weight-medium">{{ item.customerName }}</div>
        </div>
        <div v-if="item.customerReference" class="text-caption text-muted">
          Ref: {{ item.customerReference }}
        </div>
      </template>

      <template #cell:quotationDate="{ item }">
        {{ formatDate(item.quotationDate) }}
      </template>

      <template #cell:salespersonName="{ item }">
        <span>{{ item.salespersonName || '—' }}</span>
      </template>

      <template #cell:totalAmount="{ item }">
        <span class="font-weight-bold">{{ formatCurrency(item.totalAmount) }}</span>
      </template>

      <template #cell:invoiceStatus="{ item }">
        <v-chip
          size="small"
          :color="isUpsellMode ? 'info' : 'warning'"
          variant="flat"
          :prepend-icon="isUpsellMode ? 'mdi-trending-up' : 'mdi-receipt-text-outline'"
        >
          {{ isUpsellMode ? 'Upselling' : 'To Invoice' }}
        </v-chip>
      </template>

      <template #cell:actions="{ item }">
        <v-btn
          color="primary"
          variant="flat"
          size="small"
          prepend-icon="mdi-arrow-right"
          @click.stop="viewDetail(item.id)"
        >
          {{ isUpsellMode ? 'Review Upsell' : 'View & Invoice' }}
        </v-btn>
      </template>
    </DataTable>

    <!-- Batch Invoice Confirmation Dialog -->
    <v-dialog v-model="batchInvoiceDialogOpen" max-width="520" persistent>
      <v-card rounded="lg" class="pa-4">
        <v-card-title class="pa-0 mb-2 font-weight-bold d-flex align-center gap-2">
          <v-icon icon="mdi-receipt-text-plus-outline" color="primary" />
          Create Invoices ({{ selectedIds.length }} Orders)
        </v-card-title>
        <v-divider class="mb-3" />
        <v-card-text class="pa-0 py-2">
          <v-alert v-if="batchError" type="error" variant="tonal" density="compact" class="mb-3">
            {{ batchError }}
          </v-alert>

          <p class="text-body-2 mb-3 text-medium-emphasis">
            This will create draft customer invoices for each of the selected sales orders without having to open them individually.
          </p>

          <div class="bg-grey-lighten-4 pa-3 rounded-lg mb-3">
            <div class="d-flex justify-space-between mb-1">
              <span class="text-caption font-weight-medium">Selected Orders:</span>
              <span class="text-caption font-weight-bold">{{ selectedIds.length }} orders</span>
            </div>
            <div class="d-flex justify-space-between">
              <span class="text-caption font-weight-medium">Total Amount:</span>
              <span class="text-caption font-weight-bold text-success">{{ formatCurrency(selectedTotalAmount) }}</span>
            </div>
          </div>

          <v-radio-group v-model="batchBasis" density="compact" label="Invoicing Basis" hide-details class="mb-2">
            <v-radio value="ORDERED" :label="inventoryInstalled ? 'As set on each product (delivered or ordered quantity)' : 'Ordered quantities'" />
            <v-radio v-if="inventoryInstalled" value="DELIVERED" label="Delivered quantity of all goods" />
          </v-radio-group>
          <p v-if="inventoryInstalled" class="text-caption text-medium-emphasis mb-0">
            Goods whose product policy is delivered quantities are billed as delivered, all other lines as ordered. An order with nothing to invoice is skipped and reported.
          </p>
        </v-card-text>
        <v-divider class="my-3" />
        <v-card-actions class="pa-0 justify-end gap-2">
          <v-btn variant="text" :disabled="batchCreating" @click="batchInvoiceDialogOpen = false">
            Cancel
          </v-btn>
          <v-btn
            color="primary"
            variant="flat"
            :loading="batchCreating"
            prepend-icon="mdi-check"
            @click="executeBatchInvoice"
          >
            Generate Invoices
          </v-btn>
        </v-card-actions>
      </v-card>
    </v-dialog>
  </div>
</template>

<style scoped>
.wp-page {
  padding: 16px 24px;
  width: 100%;
}
.wp-toolbar {
  margin-bottom: 16px;
  display: flex;
  align-items: center;
}
.batch-failures {
  margin: 8px 0 0;
  padding-left: 18px;
  font-size: 13px;
}
.gap-2 {
  gap: 8px;
}
.gap-3 {
  gap: 12px;
}
.wp-page :deep(button:focus-visible),
.wp-page :deep(a:focus-visible) {
  outline: 2px solid var(--erp-focus-ring, #3D8BE0);
  outline-offset: 2px;
}
</style>
