<script setup lang="ts">
import { computed, onMounted, ref, watch } from 'vue';
import { useRoute } from 'vue-router';
import type { CommissionPlanDto } from '@nusa-erp/core-manifest';
import { salesApiService } from '@/features/sales/api/sales.service';
import { useRequest } from '@/composables/useRequest';
import { useClientPage } from '@/composables/useClientPage';
import { exportRowsToCsv, useListBulkActions } from '@/composables/useListBulkActions';
import PageHeader from '@/components/common/PageHeader.vue';
import DataTable, { type DataTableColumn } from '@/components/common/DataTable.vue';
import BulkSelectionBar from '@/components/common/BulkSelectionBar.vue';
import SearchField from '@/components/fragments/SearchField.vue';

const route = useRoute();
const isMyView = computed(() => route.path.endsWith('/my'));
const planFilter = ref('');
const search = ref('');
const selected = ref<string[]>([]);
const plans = ref<CommissionPlanDto[]>([]);
const bulk = useListBulkActions();

const list = useRequest(() =>
  salesApiService.getCommissionReport({
    my: isMyView.value,
    planId: planFilter.value || undefined,
  }),
);

watch(
  () => route.path,
  () => {
    list.run();
  },
);

watch(planFilter, () => {
  list.run();
});

onMounted(async () => {
  await list.run();
  plans.value = await salesApiService.getCommissionPlans().catch(() => []);
});

const planItems = computed(() => [{ id: '', name: 'All plans' }, ...plans.value]);

const filtered = computed(() => {
  const q = search.value.trim().toLowerCase();
  return (list.data.value ?? []).filter(
    (r) =>
      !q ||
      r.userName.toLowerCase().includes(q) ||
      r.planName.toLowerCase().includes(q) ||
      r.targetName.toLowerCase().includes(q),
  );
});

const { page, limit, rows, total } = useClientPage(filtered);
const selectedRows = computed(() => (list.data.value ?? []).filter((r) => selected.value.includes(r.id)));

const kpis = computed(() => {
  const items = filtered.value;
  const totalTarget = items.reduce((s, r) => s + r.targetAmount, 0);
  const totalAchieved = items.reduce((s, r) => s + r.achieved, 0);
  const totalCommission = items.reduce((s, r) => s + r.commission, 0);
  return { totalTarget, totalAchieved, totalCommission };
});

const columns: DataTableColumn[] = [
  { key: 'userName', label: 'Salesperson', width: '190px' },
  { key: 'planName', label: 'Commission Plan', width: '210px' },
  { key: 'targetName', label: 'Period', width: '130px' },
  { key: 'paymentDate', label: 'Payment Date', width: '130px' },
  { key: 'targetAmount', label: 'Target Amount', width: '160px' },
  { key: 'achieved', label: 'Achieved', width: '160px' },
  { key: 'achievedRate', label: 'Achieved Rate', width: '130px' },
  { key: 'commission', label: 'Commission', width: '160px' },
];

const formatIdr = (v: number) =>
  new Intl.NumberFormat('id-ID', { style: 'currency', currency: 'IDR', maximumFractionDigits: 0 }).format(v || 0);

function exportSelected() {
  exportRowsToCsv(
    'commissions-report.csv',
    [
      { label: 'Salesperson', value: (r) => r.userName },
      { label: 'Commission Plan', value: (r) => r.planName },
      { label: 'Period', value: (r) => r.targetName },
      { label: 'Payment Date', value: (r) => r.paymentDate.slice(0, 10) },
      { label: 'Target', value: (r) => r.targetAmount },
      { label: 'Achieved', value: (r) => r.achieved },
      { label: 'Achievement %', value: (r) => r.achievedRate },
      { label: 'Commission', value: (r) => r.commission },
    ],
    selectedRows.value,
  );
}
</script>

<template>
  <div class="wp-page wp-list-page pa-4 pa-md-6">
    <PageHeader
      :title="isMyView ? 'My Commissions' : 'Commissions'"
      subtitle="Period-by-period sales target completion and earned commission payouts."
    />

    <v-alert v-if="list.error.value" type="error" variant="tonal" density="compact" class="mb-4" closable @click:close="list.error.value = null">
      {{ list.error.value }}
    </v-alert>

    <v-row class="mb-4">
      <v-col cols="12" sm="4">
        <v-card variant="outlined" class="pa-4">
          <div class="text-caption text-medium-emphasis">Total Target</div>
          <div class="text-h6 font-weight-bold mt-1">{{ formatIdr(kpis.totalTarget) }}</div>
        </v-card>
      </v-col>
      <v-col cols="12" sm="4">
        <v-card variant="outlined" class="pa-4">
          <div class="text-caption text-medium-emphasis">Total Achieved</div>
          <div class="text-h6 font-weight-bold mt-1">{{ formatIdr(kpis.totalAchieved) }}</div>
        </v-card>
      </v-col>
      <v-col cols="12" sm="4">
        <v-card variant="outlined" class="pa-4">
          <div class="text-caption text-medium-emphasis">Total Commission</div>
          <div class="text-h6 font-weight-bold text-primary mt-1">{{ formatIdr(kpis.totalCommission) }}</div>
        </v-card>
      </v-col>
    </v-row>

    <div class="d-flex flex-wrap align-center justify-end gap-3 mb-4">
      <v-autocomplete
        v-model="planFilter"
        :items="planItems"
        item-title="name"
        item-value="id"
        label="Commission plan"
        aria-label="Filter by commission plan"
        density="compact"
        variant="outlined"
        bg-color="surface"
        hide-details
        style="max-width: 240px"
      />
      <SearchField v-model="search" placeholder="Search period or salesperson..." :loading="list.loading.value" />
    </div>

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
      empty-icon="mdi-cash-check"
      empty-title="No commission calculations yet"
      empty-description="Ensure you are assigned to an approved commission plan and have qualifying sales."
    >
      <template #cell:targetAmount="{ item }">{{ formatIdr(item.targetAmount) }}</template>
      <template #cell:achieved="{ item }">{{ formatIdr(item.achieved) }}</template>
      <template #cell:achievedRate="{ item }">
        <span :class="item.achievedRate >= 100 ? 'text-success font-weight-medium' : ''">
          {{ item.achievedRate.toFixed(1) }}%
        </span>
      </template>
      <template #cell:commission="{ item }">
        <span class="font-weight-bold text-primary">{{ formatIdr(item.commission) }}</span>
      </template>
      <template #cell:paymentDate="{ item }">{{ item.paymentDate.slice(0, 10) }}</template>
    </DataTable>
  </div>
</template>
