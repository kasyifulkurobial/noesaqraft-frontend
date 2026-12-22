<script setup lang="ts">
import { computed, onMounted, ref } from 'vue';
import type { GiftCardProgramDto } from '@nusa-erp/core-manifest';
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

const list = useRequest(() => salesApiService.getGiftCardPrograms());
onMounted(() => list.run());

const preset = ref('all');
const filterOptions: FilterOption[] = [
  { id: 'all', label: 'All' },
  { id: 'GIFT_CARD', label: 'Gift Cards' },
  { id: 'EWALLET', label: 'eWallet' },
];
const search = ref('');
const selected = ref<string[]>([]);
const bulk = useListBulkActions();

const filtered = computed(() => {
  const q = search.value.trim().toLowerCase();
  return (list.data.value ?? []).filter((p) => {
    if (preset.value !== 'all' && p.programType !== preset.value) return false;
    return !q || p.name.toLowerCase().includes(q) || (p.companyName ?? '').toLowerCase().includes(q);
  });
});

const { page, limit, rows, total } = useClientPage(filtered);
const selectedRows = computed(() => (list.data.value ?? []).filter((p) => selected.value.includes(p.id)));

const columns: DataTableColumn[] = [
  { key: 'name', label: 'Program Name' },
  { key: 'programType', label: 'Program Type', width: '160px' },
  { key: 'cardCount', label: 'Items', width: '150px' },
  { key: 'totalBalance', label: 'Total Balance', width: '180px' },
  { key: 'companyName', label: 'Company', width: '200px' },
  { key: 'isActive', label: 'Status', width: '120px' },
];

const openProgram = (p: GiftCardProgramDto) => openRoute(`/sales/gift-cards-ewallet/${p.id}`, p.name);

const formatIdr = (v: number) =>
  new Intl.NumberFormat('id-ID', { style: 'currency', currency: 'IDR', maximumFractionDigits: 0 }).format(v || 0);

function itemsLabel(p: GiftCardProgramDto) {
  return `${p.cardCount} ${p.programType === 'EWALLET' ? 'eWallets' : 'Gift Cards'}`;
}

function exportSelected() {
  exportRowsToCsv(
    'gift-cards-ewallet.csv',
    [
      { label: 'Program Name', value: (p) => p.name },
      { label: 'Program Type', value: (p) => (p.programType === 'EWALLET' ? 'eWallet' : 'Gift Card') },
      { label: 'Items', value: (p) => p.cardCount },
      { label: 'Total Balance', value: (p) => p.totalBalance },
      { label: 'Company', value: (p) => p.companyName || '' },
      { label: 'Status', value: (p) => (p.isActive ? 'Active' : 'Archived') },
    ],
    selectedRows.value,
  );
}

async function bulkArchive(isActive: boolean) {
  await bulk.run(
    selectedRows.value,
    isActive ? 'Activated' : 'Archived',
    (p) => p.name,
    (p) => salesApiService.updateGiftCardProgram(p.id, { isActive }),
  );
  selected.value = [];
  await list.run();
}

async function bulkDelete() {
  await bulk.run(
    selectedRows.value,
    'Deleted',
    (p) => p.name,
    (p) => salesApiService.deleteGiftCardProgram(p.id),
  );
  bulk.deleteDialogOpen.value = false;
  selected.value = [];
  await list.run();
}
</script>

<template>
  <div class="wp-page wp-list-page pa-4 pa-md-6">
    <PageHeader
      title="Gift cards & eWallet"
      subtitle="Issue digital or printed gift cards and customer eWallets for sales orders."
    >
      <template #actions>
        <v-btn
          v-if="canManage"
          color="primary"
          variant="flat"
          class="text-none"
          prepend-icon="mdi-plus"
          @click="openRoute('/sales/gift-cards-ewallet/new', 'New Gift Card / eWallet')"
        >
          New
        </v-btn>
      </template>
    </PageHeader>

    <FilterToolbar v-model="preset" :options="filterOptions" class="mb-4">
      <template #append>
        <SearchField v-model="search" placeholder="Search programs..." :loading="list.loading.value" />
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
      :can-archive="canManage && selectedRows.some((p) => p.isActive)"
      :can-unarchive="canManage && selectedRows.some((p) => !p.isActive)"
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
      empty-icon="mdi-wallet-giftcard"
      empty-title="No Gift Card or eWallet programs yet"
      :empty-description="search || preset !== 'all' ? 'No program matches the filter or search.' : 'Create a Gift Card or eWallet program to start issuing vouchers and customer balances.'"
      @row-click="openProgram"
    >
      <template #cell:name="{ item }">
        <a :href="`/sales/gift-cards-ewallet/${item.id}`" class="link" @click.prevent.stop="openProgram(item)">{{ item.name }}</a>
      </template>
      <template #cell:programType="{ item }">
        <ErpStatusChip :status="item.programType === 'EWALLET' ? 'eWallet' : 'Gift Card'" />
      </template>
      <template #cell:cardCount="{ item }">
        <span class="text-body-2">{{ itemsLabel(item) }}</span>
      </template>
      <template #cell:totalBalance="{ item }">
        <span class="text-body-2">{{ formatIdr(item.totalBalance) }}</span>
      </template>
      <template #cell:isActive="{ item }">
        <ErpStatusChip :status="item.isActive ? 'ACTIVE' : 'ARCHIVED'" />
      </template>
    </DataTable>
  </div>
</template>
