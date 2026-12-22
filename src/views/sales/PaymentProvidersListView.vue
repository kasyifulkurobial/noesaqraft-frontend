<script setup lang="ts">
import { computed, onMounted, ref } from 'vue';
import type { PaymentProviderDto } from '@nusa-erp/core-manifest';
import { salesApiService } from '@/features/sales/api/sales.service';
import { useAuthStore } from '@/stores/auth';
import { useRequest } from '@/composables/useRequest';
import { useClientPage } from '@/composables/useClientPage';
import { useRouteTab } from '@/composables/useRouteTab';
import { exportRowsToCsv, useListBulkActions } from '@/composables/useListBulkActions';
import PageHeader from '@/components/common/PageHeader.vue';
import DataTable, { type DataTableColumn } from '@/components/common/DataTable.vue';
import BulkSelectionBar from '@/components/common/BulkSelectionBar.vue';
import SearchField from '@/components/fragments/SearchField.vue';
import FilterToolbar, { type FilterOption } from '@/components/fragments/FilterToolbar.vue';
import ErpStatusChip from '@/components/erp/ErpStatusChip.vue';

const auth = useAuthStore();
const openRoute = useRouteTab();
const canManage = computed(() => auth.hasPermission('sales.manage'));

const list = useRequest(() => salesApiService.getPaymentProviders());
onMounted(() => list.run());

const preset = ref('all');
const filterOptions: FilterOption[] = [
  { id: 'all', label: 'All' },
  { id: 'ENABLED', label: 'Enabled' },
  { id: 'TEST', label: 'Test Mode' },
  { id: 'DISABLED', label: 'Disabled' },
];
const search = ref('');
const selected = ref<string[]>([]);
const bulk = useListBulkActions();

const filtered = computed(() => {
  const q = search.value.trim().toLowerCase();
  return (list.data.value ?? []).filter((p) => {
    if (preset.value !== 'all' && p.state !== preset.value) return false;
    return (
      !q ||
      p.name.toLowerCase().includes(q) ||
      p.code.toLowerCase().includes(q) ||
      (p.companyName ?? '').toLowerCase().includes(q)
    );
  });
});
const { page, limit, rows, total } = useClientPage(filtered);
const selectedRows = computed(() => (list.data.value ?? []).filter((p) => selected.value.includes(p.id)));

const columns: DataTableColumn[] = [
  { key: 'name', label: 'Provider' },
  { key: 'code', label: 'Code', width: '130px' },
  { key: 'state', label: 'State', width: '130px' },
  { key: 'isPublished', label: 'Published', width: '110px' },
  { key: 'paymentMethods', label: 'Payment methods', width: '260px' },
  { key: 'companyName', label: 'Company', width: '200px' },
  { key: 'sequence', label: 'Sequence', width: '100px' },
];

const openProvider = (provider: PaymentProviderDto) =>
  openRoute(`/sales/payment-providers/${provider.id}`, provider.name);

function exportSelected() {
  exportRowsToCsv(
    'payment-providers.csv',
    [
      { label: 'Provider', value: (p) => p.name },
      { label: 'Code', value: (p) => p.code },
      { label: 'State', value: (p) => p.state },
      { label: 'Published', value: (p) => (p.isPublished ? 'Yes' : 'No') },
      { label: 'Company', value: (p) => p.companyName || 'All companies' },
    ],
    selectedRows.value,
  );
}

async function bulkDuplicate() {
  await bulk.run(
    selectedRows.value,
    'Duplicated',
    (p) => p.name,
    (p) =>
      salesApiService.createPaymentProvider({
        name: `${p.name} (Copy)`,
        code: p.code,
        state: 'DISABLED',
        isPublished: false,
        companyId: p.companyId,
        sequence: p.sequence,
        allowTokenization: p.allowTokenization,
        captureManually: p.captureManually,
        allowExpressCheckout: p.allowExpressCheckout,
        maximumAmount: p.maximumAmount,
        countryCodes: p.countryCodes,
        currencyCodes: p.currencyCodes,
        credentials: p.credentials,
        preMsg: p.preMsg,
        pendingMsg: p.pendingMsg,
        authMsg: p.authMsg,
        doneMsg: p.doneMsg,
        cancelMsg: p.cancelMsg,
        paymentMethodIds: p.paymentMethodIds,
      }),
  );
  selected.value = [];
  await list.run();
}

async function bulkDisable() {
  await bulk.run(
    selectedRows.value,
    'Disabled',
    (p) => p.name,
    (p) => salesApiService.updatePaymentProvider(p.id, { state: 'DISABLED' }),
  );
  selected.value = [];
  await list.run();
}

async function bulkEnable() {
  await bulk.run(
    selectedRows.value,
    'Enabled',
    (p) => p.name,
    (p) => salesApiService.updatePaymentProvider(p.id, { state: 'ENABLED' }),
  );
  selected.value = [];
  await list.run();
}

async function bulkDelete() {
  await bulk.run(
    selectedRows.value,
    'Deleted',
    (p) => p.name,
    (p) => salesApiService.deletePaymentProvider(p.id),
  );
  bulk.deleteDialogOpen.value = false;
  selected.value = [];
  await list.run();
}
</script>

<template>
  <div class="wp-page wp-list-page pa-4 pa-md-6">
    <PageHeader
      title="Payment Providers"
      subtitle="Online payment gateways, manual bank transfer instructions and portal checkout availability."
    >
      <template #actions>
        <v-btn
          v-if="canManage"
          color="primary"
          variant="flat"
          class="text-none"
          prepend-icon="mdi-plus"
          @click="openRoute('/sales/payment-providers/new')"
        >
          New payment provider
        </v-btn>
      </template>
    </PageHeader>

    <FilterToolbar v-model="preset" :options="filterOptions" class="mb-4">
      <template #append>
        <SearchField v-model="search" placeholder="Search provider name or code…" :loading="list.loading.value" />
      </template>
    </FilterToolbar>

    <v-alert v-if="list.error.value" type="error" variant="tonal" density="compact" class="mb-4">
      {{ list.error.value }}
    </v-alert>

    <BulkSelectionBar
      v-model:delete-open="bulk.deleteDialogOpen.value"
      :selected-count="selected.length"
      :busy="bulk.busy.value"
      :result="bulk.result.value"
      :can-duplicate="canManage"
      :can-archive="canManage && selectedRows.some((p) => p.state !== 'DISABLED')"
      :can-unarchive="canManage && selectedRows.some((p) => p.state === 'DISABLED')"
      :can-delete="canManage"
      @export="exportSelected"
      @duplicate="bulkDuplicate"
      @archive="bulkDisable"
      @unarchive="bulkEnable"
      @delete="bulkDelete"
      @clear="selected = []"
      @dismiss-result="bulk.dismiss"
    />

    <DataTable
      v-model:page="page"
      v-model:limit="limit"
      v-model:selected="selected"
      selectable
      :columns="columns"
      :rows="rows"
      :loading="list.loading.value"
      :total="total"
      empty-icon="mdi-credit-card-settings-outline"
      empty-title="No payment providers"
      :empty-description="search || preset !== 'all' ? 'No payment provider matches the filter or search.' : 'Configure an online payment gateway or manual bank transfer provider.'"
      @row-click="openProvider"
    >
      <template #cell:name="{ item }">
        <a :href="`/sales/payment-providers/${item.id}`" class="link" @click.prevent.stop="openProvider(item)">{{ item.name }}</a>
      </template>
      <template #cell:code="{ item }">
        <code class="text-caption">{{ item.code }}</code>
      </template>
      <template #cell:state="{ item }">
        <ErpStatusChip
          :status="item.state === 'ENABLED' ? 'ACTIVE' : item.state === 'TEST' ? 'WAITING' : 'INACTIVE'"
          :label="item.state === 'ENABLED' ? 'Enabled' : item.state === 'TEST' ? 'Test Mode' : 'Disabled'"
        />
      </template>
      <template #cell:isPublished="{ item }">
        <span :class="item.isPublished ? 'text-primary font-weight-medium' : 'text-medium-emphasis'">
          {{ item.isPublished ? 'Published' : 'Unpublished' }}
        </span>
      </template>
      <template #cell:paymentMethods="{ item }">
        <div v-if="item.paymentMethods?.length" class="d-flex flex-wrap ga-1">
          <v-chip v-for="m in item.paymentMethods.slice(0, 3)" :key="m.id" size="x-small" variant="tonal">
            {{ m.name }}
          </v-chip>
          <span v-if="item.paymentMethods.length > 3" class="text-caption text-medium-emphasis align-self-center">
            +{{ item.paymentMethods.length - 3 }}
          </span>
        </div>
        <span v-else class="text-medium-emphasis">—</span>
      </template>
      <template #cell:companyName="{ item }">
        {{ item.companyName || 'All companies' }}
      </template>
    </DataTable>
  </div>
</template>
