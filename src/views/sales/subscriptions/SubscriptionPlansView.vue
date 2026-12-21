<script setup lang="ts">
import { computed, onMounted, ref } from 'vue';
import type { SubscriptionPlanDto } from '@nusa-erp/core-manifest';
import { salesApiService } from '@/features/sales/api/sales.service';
import { useAuthStore } from '@/stores/auth';
import { useRequest } from '@/composables/useRequest';
import { useClientPage } from '@/composables/useClientPage';
import { useRouteTab } from '@/composables/useRouteTab';
import PageHeader from '@/components/common/PageHeader.vue';
import DataTable, { type DataTableColumn } from '@/components/common/DataTable.vue';
import SearchField from '@/components/fragments/SearchField.vue';
import FilterToolbar, { type FilterOption } from '@/components/fragments/FilterToolbar.vue';
import ErpStatusChip from '@/components/erp/ErpStatusChip.vue';

const auth = useAuthStore();
const openRoute = useRouteTab();
const canManage = computed(() => auth.hasPermission('sales.manage'));

const list = useRequest(() => salesApiService.getSubscriptionPlans());
onMounted(() => list.run());

const preset = ref('active');
const filterOptions: FilterOption[] = [
  { id: 'active', label: 'Active' },
  { id: 'archived', label: 'Archived' },
  { id: 'all', label: 'All' },
];
const search = ref('');

const filtered = computed(() => {
  const q = search.value.trim().toLowerCase();
  return (list.data.value ?? []).filter((p) => {
    if (preset.value === 'active' && !p.isActive) return false;
    if (preset.value === 'archived' && p.isActive) return false;
    return !q || p.name.toLowerCase().includes(q);
  });
});
const { page, limit, rows, total } = useClientPage(filtered);

const columns: DataTableColumn[] = [
  { key: 'name', label: 'Plan' },
  { key: 'frequency', label: 'Billing period', width: '200px' },
  { key: 'autoCloseLimit', label: 'Auto-close limit', width: '170px' },
  { key: 'subscriptionsCount', label: 'Subscriptions', width: '140px' },
  { key: 'isActive', label: 'Status', width: '110px' },
];

const unitLabel: Record<string, string> = { WEEK: 'week', MONTH: 'month', YEAR: 'year' };
const formatFrequency = (value: number, unit: string) => `Every ${value} ${unitLabel[unit] ?? unit}${value > 1 ? 's' : ''}`;
const openPlan = (plan: SubscriptionPlanDto) => openRoute(`/sales/subscription-plans/${plan.id}`, plan.name);
</script>

<template>
  <div class="wp-page wp-list-page pa-4 pa-md-6">
    <PageHeader title="Subscription Plans" subtitle="Recurring billing periods and auto-close limits for subscription contracts.">
      <template #actions>
        <v-btn v-if="canManage" color="primary" variant="flat" class="text-none" prepend-icon="mdi-plus" @click="openRoute('/sales/subscription-plans/new')">New plan</v-btn>
      </template>
    </PageHeader>

    <FilterToolbar v-model="preset" :options="filterOptions" class="mb-4">
      <template #append>
        <SearchField v-model="search" placeholder="Search plans…" :loading="list.loading.value" />
      </template>
    </FilterToolbar>

    <v-alert v-if="list.error.value" type="error" variant="tonal" density="compact" class="mb-4">{{ list.error.value }}</v-alert>

    <DataTable
      v-model:page="page"
      v-model:limit="limit"
      :columns="columns"
      :rows="rows"
      :loading="list.loading.value"
      :total="total"
      empty-icon="mdi-calendar-sync-outline"
      empty-title="No subscription plans"
      :empty-description="search || preset !== 'all' ? 'No plan matches the filter or search.' : 'Create a plan to bill subscription contracts on a schedule.'"
      @row-click="openPlan"
    >
      <template #cell:name="{ item }">
        <a :href="`/sales/subscription-plans/${item.id}`" class="link" @click.prevent.stop="openPlan(item)">{{ item.name }}</a>
      </template>
      <template #cell:frequency="{ item }"><span class="wp-num">{{ formatFrequency(item.billingPeriodValue, item.billingPeriodUnit) }}</span></template>
      <template #cell:autoCloseLimit="{ item }">
        <span class="wp-num">{{ item.autoCloseLimit > 0 ? `${item.autoCloseLimit} cycles` : 'No limit' }}</span>
      </template>
      <template #cell:subscriptionsCount="{ item }"><span class="wp-num">{{ item.subscriptionsCount || 0 }}</span></template>
      <template #cell:isActive="{ item }"><ErpStatusChip :status="item.isActive ? 'ACTIVE' : 'ARCHIVED'" /></template>
    </DataTable>
  </div>
</template>
