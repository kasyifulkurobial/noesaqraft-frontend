<script setup lang="ts">
import { computed, onMounted, ref } from 'vue';
import type { ProductComboDto } from '@nusa-erp/core-manifest';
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

const list = useRequest(() => salesApiService.getComboChoices());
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
  return (list.data.value ?? []).filter((c) => {
    if (preset.value === 'active' && !c.isActive) return false;
    if (preset.value === 'archived' && c.isActive) return false;
    return !q || c.name.toLowerCase().includes(q);
  });
});
const { page, limit, rows, total } = useClientPage(filtered);
const selectedRows = computed(() => (list.data.value ?? []).filter((c) => selected.value.includes(c.id)));

const columns: DataTableColumn[] = [
  { key: 'name', label: 'Combo choice' },
  { key: 'companyName', label: 'Company', width: '220px' },
  { key: 'basePrice', label: 'Combo price', width: '160px' },
  { key: 'comboItemCount', label: 'Products count', width: '140px' },
  { key: 'isActive', label: 'Status', width: '110px' },
];

const openCombo = (combo: ProductComboDto) => openRoute(`/sales/combo-choices/${combo.id}`, combo.name);
const formatMoney = (val: string | number) => `Rp ${(Number(val) || 0).toLocaleString('id-ID')}`;

function exportSelected() {
  exportRowsToCsv(
    'combo-choices.csv',
    [
      { label: 'Combo Choice', value: (c) => c.name },
      { label: 'Company', value: (c) => c.companyName || 'Visible to all' },
      { label: 'Combo Price', value: (c) => c.basePrice },
      { label: 'Products Count', value: (c) => c.comboItemCount },
      { label: 'Status', value: (c) => (c.isActive ? 'Active' : 'Archived') },
    ],
    selectedRows.value,
  );
}

async function bulkDuplicate() {
  await bulk.run(
    selectedRows.value,
    'Duplicated',
    (c) => c.name,
    async (c) => {
      const full = await salesApiService.getComboChoiceById(c.id);
      await salesApiService.createComboChoice({
        name: `${full.name} (Copy)`,
        companyId: full.companyId,
        sequence: full.sequence,
        isActive: full.isActive,
        items: (full.items ?? []).map((it, idx) => ({
          sequence: (idx + 1) * 10,
          productId: it.productId,
          extraPrice: Number(it.extraPrice),
        })),
      });
    },
  );
  selected.value = [];
  await list.run();
}

async function bulkArchive(isActive: boolean) {
  await bulk.run(
    selectedRows.value,
    isActive ? 'Unarchived' : 'Archived',
    (c) => c.name,
    (c) => salesApiService.updateComboChoice(c.id, { isActive }),
  );
  selected.value = [];
  await list.run();
}

async function bulkDelete() {
  await bulk.run(
    selectedRows.value,
    'Deleted',
    (c) => c.name,
    (c) => salesApiService.deleteComboChoice(c.id),
  );
  bulk.deleteDialogOpen.value = false;
  selected.value = [];
  await list.run();
}
</script>

<template>
  <div class="wp-page wp-list-page pa-4 pa-md-6">
    <PageHeader title="Combo Choices" subtitle="Configurable product choice groups with base pricing and optional extra surcharges.">
      <template #actions>
        <v-btn
          v-if="canManage"
          color="primary"
          variant="flat"
          class="text-none"
          prepend-icon="mdi-plus"
          @click="openRoute('/sales/combo-choices/new')"
        >
          New combo choice
        </v-btn>
      </template>
    </PageHeader>

    <FilterToolbar v-model="preset" :options="filterOptions" class="mb-4">
      <template #append>
        <SearchField v-model="search" placeholder="Search combo choices…" :loading="list.loading.value" />
      </template>
    </FilterToolbar>

    <v-alert v-if="list.error.value" type="error" variant="tonal" density="compact" class="mb-4">{{ list.error.value }}</v-alert>

    <BulkSelectionBar
      v-model:delete-open="bulk.deleteDialogOpen.value"
      :selected-count="selected.length"
      :busy="bulk.busy.value"
      :result="bulk.result.value"
      :can-duplicate="canManage"
      :can-archive="canManage && selectedRows.some((r) => r.isActive)"
      :can-unarchive="canManage && selectedRows.some((r) => !r.isActive)"
      :can-delete="canManage"
      @export="exportSelected"
      @duplicate="bulkDuplicate"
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
      empty-icon="mdi-layers-triple-outline"
      empty-title="No combo choices"
      empty-description="Create combo choices so customers can pick between selectable product options in a bundle."
      @row-click="openCombo"
    >
      <template #cell:name="{ item }">
        <a :href="`/sales/combo-choices/${item.id}`" class="link" @click.prevent.stop="openCombo(item)">{{ item.name }}</a>
      </template>
      <template #cell:companyName="{ item }">{{ item.companyName || 'Visible to all' }}</template>
      <template #cell:basePrice="{ item }"><span class="wp-num">{{ formatMoney(item.basePrice) }}</span></template>
      <template #cell:comboItemCount="{ item }"><span class="wp-num">{{ item.comboItemCount }}</span></template>
      <template #cell:isActive="{ item }"><ErpStatusChip :status="item.isActive ? 'ACTIVE' : 'ARCHIVED'" /></template>
    </DataTable>
  </div>
</template>
