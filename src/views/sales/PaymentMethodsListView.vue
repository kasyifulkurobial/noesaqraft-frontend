<script setup lang="ts">
import { computed, onMounted, ref } from 'vue';
import type { PaymentMethodDto } from '@nusa-erp/core-manifest';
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
// Payment methods are shared by every company of the tenant
const canManage = computed(() => auth.isSystemAdmin);

const list = useRequest(() => salesApiService.getPaymentMethods());
onMounted(() => list.run());

const preset = ref('active');
const filterOptions: FilterOption[] = [
  { id: 'active', label: 'Active' },
  { id: 'archived', label: 'Archived' },
  { id: 'all', label: 'All' },
];
const search = ref('');
const selected = ref<string[]>([]);
const bulk = useListBulkActions();

const filtered = computed(() => {
  const q = search.value.trim().toLowerCase();
  return (list.data.value ?? []).filter((m) => {
    if (preset.value === 'active' && !m.isActive) return false;
    if (preset.value === 'archived' && m.isActive) return false;
    return (
      !q ||
      m.name.toLowerCase().includes(q) ||
      m.code.toLowerCase().includes(q) ||
      (m.primaryMethodName ?? '').toLowerCase().includes(q)
    );
  });
});
const { page, limit, rows, total } = useClientPage(filtered);
const selectedRows = computed(() => (list.data.value ?? []).filter((m) => selected.value.includes(m.id)));

const columns: DataTableColumn[] = [
  { key: 'name', label: 'Name' },
  { key: 'code', label: 'Code', width: '150px' },
  { key: 'primaryMethodName', label: 'Primary method', width: '180px' },
  { key: 'providers', label: 'Providers', width: '260px' },
  { key: 'sequence', label: 'Sequence', width: '100px' },
  { key: 'isActive', label: 'Status', width: '110px' },
];

const openMethod = (method: PaymentMethodDto) =>
  openRoute(`/sales/payment-methods/${method.id}`, method.name);

function exportSelected() {
  exportRowsToCsv(
    'payment-methods.csv',
    [
      { label: 'Name', value: (m) => m.name },
      { label: 'Code', value: (m) => m.code },
      { label: 'Primary Method', value: (m) => m.primaryMethodName || '' },
      { label: 'Status', value: (m) => (m.isActive ? 'Active' : 'Archived') },
    ],
    selectedRows.value,
  );
}

async function bulkArchive(isActive: boolean) {
  await bulk.run(
    selectedRows.value,
    isActive ? 'Unarchived' : 'Archived',
    (m) => m.name,
    (m) => salesApiService.updatePaymentMethod(m.id, { isActive }),
  );
  selected.value = [];
  await list.run();
}

async function bulkDelete() {
  await bulk.run(
    selectedRows.value,
    'Deleted',
    (m) => m.name,
    (m) => salesApiService.deletePaymentMethod(m.id),
  );
  bulk.deleteDialogOpen.value = false;
  selected.value = [];
  await list.run();
}
</script>

<template>
  <div class="wp-page wp-list-page pa-4 pa-md-6">
    <PageHeader
      title="Payment Methods"
      subtitle="Supported payment methods, card brands, tokenization capabilities and provider mappings."
    >
      <template #actions>
        <v-btn
          v-if="canManage"
          color="primary"
          variant="flat"
          class="text-none"
          prepend-icon="mdi-plus"
          @click="openRoute('/sales/payment-methods/new')"
        >
          New payment method
        </v-btn>
      </template>
    </PageHeader>

    <FilterToolbar v-model="preset" :options="filterOptions" class="mb-4">
      <template #append>
        <SearchField v-model="search" placeholder="Search method name or code…" :loading="list.loading.value" />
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
      :can-archive="canManage && selectedRows.some((m) => m.isActive)"
      :can-unarchive="canManage && selectedRows.some((m) => !m.isActive)"
      :can-delete="canManage"
      @export="exportSelected"
      @archive="bulkArchive(false)"
      @unarchive="bulkArchive(true)"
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
      empty-icon="mdi-credit-card-multiple-outline"
      empty-title="No payment methods"
      :empty-description="search || preset !== 'all' ? 'No payment method matches the filter or search.' : 'Create payment methods like QRIS, Virtual Account, Card, or Bank Transfer.'"
      @row-click="openMethod"
    >
      <template #cell:name="{ item }">
        <a :href="`/sales/payment-methods/${item.id}`" class="link" @click.prevent.stop="openMethod(item)">{{ item.name }}</a>
      </template>
      <template #cell:code="{ item }">
        <code class="text-caption">{{ item.code }}</code>
      </template>
      <template #cell:primaryMethodName="{ item }">
        {{ item.primaryMethodName || '—' }}
      </template>
      <template #cell:providers="{ item }">
        <div v-if="item.providers?.length" class="d-flex flex-wrap ga-1">
          <v-chip v-for="p in item.providers.slice(0, 3)" :key="p.id" size="x-small" variant="tonal">
            {{ p.name }}
          </v-chip>
          <span v-if="item.providers.length > 3" class="text-caption text-medium-emphasis align-self-center">
            +{{ item.providers.length - 3 }}
          </span>
        </div>
        <span v-else class="text-medium-emphasis">—</span>
      </template>
      <template #cell:isActive="{ item }">
        <ErpStatusChip :status="item.isActive ? 'ACTIVE' : 'ARCHIVED'" />
      </template>
    </DataTable>
  </div>
</template>
