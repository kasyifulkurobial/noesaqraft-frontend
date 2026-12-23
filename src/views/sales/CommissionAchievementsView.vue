<script setup lang="ts">
import { computed, onMounted, ref } from 'vue';
import type { CommissionPlanDto } from '@nusa-erp/core-manifest';
import { salesApiService } from '@/features/sales/api/sales.service';
import { useRequest } from '@/composables/useRequest';
import { useClientPage } from '@/composables/useClientPage';
import { exportRowsToCsv, useListBulkActions } from '@/composables/useListBulkActions';
import PageHeader from '@/components/common/PageHeader.vue';
import DataTable, { type DataTableColumn } from '@/components/common/DataTable.vue';
import BulkSelectionBar from '@/components/common/BulkSelectionBar.vue';
import SearchField from '@/components/fragments/SearchField.vue';
import FilterToolbar, { type FilterOption } from '@/components/fragments/FilterToolbar.vue';

const list = useRequest(() => salesApiService.getCommissionAchievements());
const plans = ref<CommissionPlanDto[]>([]);
const bulk = useListBulkActions();

onMounted(async () => {
  await list.run();
  plans.value = await salesApiService.getCommissionPlans().catch(() => []);
});

const preset = ref('all');
const filterOptions: FilterOption[] = [
  { id: 'all', label: 'All' },
  { id: 'SALES_ORDER', label: 'Sales Orders' },
  { id: 'INVOICE', label: 'Invoices' },
  { id: 'ADJUSTMENT', label: 'Adjustments' },
];
const planFilter = ref('');
const search = ref('');
const selected = ref<string[]>([]);

const planItems = computed(() => [{ id: '', name: 'All plans' }, ...plans.value]);

const filtered = computed(() => {
  const q = search.value.trim().toLowerCase();
  return (list.data.value ?? []).filter((r) => {
    if (preset.value !== 'all' && r.sourceType !== preset.value) return false;
    if (planFilter.value && r.planId !== planFilter.value) return false;
    return (
      !q ||
      r.userName.toLowerCase().includes(q) ||
      (r.teamName ?? '').toLowerCase().includes(q) ||
      r.planName.toLowerCase().includes(q) ||
      (r.documentNumber ?? '').toLowerCase().includes(q) ||
      (r.customerName ?? '').toLowerCase().includes(q)
    );
  });
});

const { page, limit, rows, total } = useClientPage(filtered);
const selectedRows = computed(() => (list.data.value ?? []).filter((r) => selected.value.includes(r.id)));

// Odoo 19 sale_commission.achievement.report columns with sticky Sales Person on the left
const columns: DataTableColumn[] = [
  { key: 'userName', label: 'Sales Person', minWidth: '180px', sticky: true },
  { key: 'teamName', label: 'Sales Team', minWidth: '170px' },
  { key: 'planName', label: 'Commission Plan', minWidth: '210px' },
  { key: 'date', label: 'Date', minWidth: '120px' },
  { key: 'commissionTargetAmount', label: 'Commission Target', minWidth: '160px' },
  { key: 'achievedRate', label: 'Achieved Rate', minWidth: '130px' },
  { key: 'targetAmount', label: 'Target', minWidth: '150px' },
  { key: 'commissionRate', label: 'Commission Rate', minWidth: '140px' },
  { key: 'targetName', label: 'Period', minWidth: '120px' },
  { key: 'documentNumber', label: 'Source', minWidth: '170px' },
  { key: 'customerName', label: 'Customer', minWidth: '190px' },
  { key: 'currencyCode', label: 'Currency', minWidth: '100px' },
  { key: 'achieved', label: 'Achieved', minWidth: '160px' },
];

const formatIdr = (v: number) =>
  new Intl.NumberFormat('id-ID', { style: 'currency', currency: 'IDR', maximumFractionDigits: 0 }).format(v || 0);

function exportSelected() {
  exportRowsToCsv(
    'commission-achievements.csv',
    [
      { label: 'Sales Person', value: (r) => r.userName },
      { label: 'Sales Team', value: (r) => r.teamName || '' },
      { label: 'Commission Plan', value: (r) => r.planName },
      { label: 'Date', value: (r) => r.date.slice(0, 10) },
      { label: 'Commission Target', value: (r) => r.commissionTargetAmount },
      { label: 'Achieved Rate %', value: (r) => r.achievedRate },
      { label: 'Target', value: (r) => r.targetAmount },
      { label: 'Commission Rate %', value: (r) => r.commissionRate },
      { label: 'Period', value: (r) => r.targetName || '' },
      { label: 'Source', value: (r) => r.documentNumber || '' },
      { label: 'Customer', value: (r) => r.customerName || '' },
      { label: 'Currency', value: (r) => r.currencyCode },
      { label: 'Achieved', value: (r) => r.achieved },
    ],
    selectedRows.value,
  );
}
</script>

<template>
  <div class="wp-page wp-list-page pa-4 pa-md-6">
    <PageHeader
      title="Achievements"
      subtitle="Detailed ledger of sales orders, invoices and manual adjustments contributing to commissions."
    />

    <v-alert v-if="list.error.value" type="error" variant="tonal" density="compact" class="mb-4" closable @click:close="list.error.value = null">
      {{ list.error.value }}
    </v-alert>

    <FilterToolbar v-model="preset" :options="filterOptions" class="mb-4">
      <template #append>
        <v-autocomplete
          v-model="planFilter"
          :items="planItems"
          item-title="name"
          item-value="id"
          label="Commission plan"
          aria-label="Filter by commission plan"
          density="compact"
          variant="outlined"
          hide-details
          style="min-width: 200px"
        />
        <SearchField v-model="search" placeholder="Search salesperson, customer or source..." :loading="list.loading.value" />
      </template>
    </FilterToolbar>

    <BulkSelectionBar
      v-model:delete-open="bulk.deleteDialogOpen.value"
      :selected-count="selected.length"
      :busy="bulk.busy.value"
      :result="bulk.result.value"
      @export="exportSelected"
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
      empty-icon="mdi-trophy-outline"
      empty-title="No commission achievements recorded"
      empty-description="Approve a commission plan with salespeople and confirmed orders or posted invoices to see achievements."
    >
      <template #cell:userName="{ item }">
        <span class="font-weight-medium">{{ item.userName }}</span>
      </template>
      <template #cell:teamName="{ item }">{{ item.teamName || '—' }}</template>
      <template #cell:date="{ item }">{{ item.date.slice(0, 10) }}</template>
      <template #cell:commissionTargetAmount="{ item }">{{ formatIdr(item.commissionTargetAmount) }}</template>
      <template #cell:achievedRate="{ item }">{{ (item.achievedRate ?? 0).toFixed(1) }}%</template>
      <template #cell:targetAmount="{ item }">{{ formatIdr(item.targetAmount) }}</template>
      <template #cell:commissionRate="{ item }">{{ (item.commissionRate ?? 0).toFixed(1) }}%</template>
      <template #cell:targetName="{ item }">{{ item.targetName || '—' }}</template>
      <template #cell:customerName="{ item }">{{ item.customerName || '—' }}</template>
      <template #cell:achieved="{ item }">
        <span :class="item.achieved >= 0 ? 'font-weight-medium' : 'text-error font-weight-medium'">
          {{ formatIdr(item.achieved) }}
        </span>
      </template>
    </DataTable>
  </div>
</template>
