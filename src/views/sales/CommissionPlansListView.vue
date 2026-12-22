<script setup lang="ts">
import { computed, onMounted, ref } from 'vue';
import type { CommissionPlanDto } from '@nusa-erp/core-manifest';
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

const list = useRequest(() => salesApiService.getCommissionPlans());
onMounted(() => list.run());

const preset = ref('all');
const filterOptions: FilterOption[] = [
  { id: 'all', label: 'All' },
  { id: 'DRAFT', label: 'Draft' },
  { id: 'APPROVED', label: 'Approved' },
  { id: 'DONE', label: 'Done' },
  { id: 'CANCEL', label: 'Cancelled' },
];
const search = ref('');
const selected = ref<string[]>([]);
const bulk = useListBulkActions();

const filtered = computed(() => {
  const q = search.value.trim().toLowerCase();
  return (list.data.value ?? []).filter((p) => {
    if (preset.value !== 'all' && p.state !== preset.value) return false;
    return !q || p.name.toLowerCase().includes(q) || (p.teamName ?? '').toLowerCase().includes(q);
  });
});
const { page, limit, rows, total } = useClientPage(filtered);
const selectedRows = computed(() => (list.data.value ?? []).filter((p) => selected.value.includes(p.id)));

const columns: DataTableColumn[] = [
  { key: 'name', label: 'Plan Name' },
  { key: 'planType', label: 'Based On', width: '130px' },
  { key: 'userType', label: 'Per', width: '170px' },
  { key: 'period', label: 'Effective Period', width: '210px' },
  { key: 'state', label: 'State', width: '120px' },
];

const openPlan = (p: CommissionPlanDto) => openRoute(`/sales/commissions/plans/${p.id}`, p.name);

function exportSelected() {
  exportRowsToCsv(
    'commission-plans.csv',
    [
      { label: 'Plan Name', value: (p) => p.name },
      { label: 'Based On', value: (p) => p.planType },
      { label: 'Per', value: (p) => p.userType },
      { label: 'From', value: (p) => p.dateFrom.slice(0, 10) },
      { label: 'To', value: (p) => p.dateTo.slice(0, 10) },
      { label: 'State', value: (p) => p.state },
    ],
    selectedRows.value,
  );
}

async function bulkDelete() {
  await bulk.run(
    selectedRows.value,
    'Deleted',
    (p) => p.name,
    (p) => salesApiService.deleteCommissionPlan(p.id),
  );
  bulk.deleteDialogOpen.value = false;
  selected.value = [];
  await list.run();
}
</script>

<template>
  <div class="wp-page wp-list-page pa-4 pa-md-6">
    <PageHeader
      title="Commission Plans"
      subtitle="Define sales commission tiers, targets, achievement rules and salesperson assignments."
    >
      <template #actions>
        <v-btn
          v-if="canManage"
          color="primary"
          variant="flat"
          class="text-none"
          prepend-icon="mdi-plus"
          @click="openRoute('/sales/commissions/plans/new', 'New Commission Plan')"
        >
          New
        </v-btn>
      </template>
    </PageHeader>

    <FilterToolbar v-model="preset" :options="filterOptions" class="mb-4">
      <template #append>
        <SearchField v-model="search" placeholder="Search commission plans..." :loading="list.loading.value" />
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
      :can-delete="canManage"
      @export="exportSelected"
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
      empty-icon="mdi-clipboard-text-outline"
      empty-title="No commission plans yet"
      :empty-description="search || preset !== 'all' ? 'No plan matches the filter or search.' : 'Create a commission plan to track targets, achievements, and salesperson payouts.'"
      @row-click="openPlan"
    >
      <template #cell:name="{ item }">
        <a :href="`/sales/commissions/plans/${item.id}`" class="link" @click.prevent.stop="openPlan(item)">{{ item.name }}</a>
      </template>
      <template #cell:planType="{ item }">
        <span>{{ item.planType === 'TARGET' ? 'Targets' : 'Achievements' }}</span>
      </template>
      <template #cell:userType="{ item }">
        <span>{{ item.userType === 'TEAM' ? `Team (${item.teamName || 'Sales Team'})` : 'Salesperson' }}</span>
      </template>
      <template #cell:period="{ item }">
        <span>{{ item.dateFrom.slice(0, 10) }} → {{ item.dateTo.slice(0, 10) }}</span>
      </template>
      <template #cell:state="{ item }">
        <ErpStatusChip :status="item.state" />
      </template>
    </DataTable>
  </div>
</template>
