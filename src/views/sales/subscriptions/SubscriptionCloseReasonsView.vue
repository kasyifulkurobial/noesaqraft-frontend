<script setup lang="ts">
import { computed, onMounted, ref } from 'vue';
import type { SubscriptionCloseReasonDto } from '@nusa-erp/core-manifest';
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

const list = useRequest(() => salesApiService.getSubscriptionCloseReasons());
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
  return (list.data.value ?? []).filter((r) => {
    if (preset.value === 'active' && !r.isActive) return false;
    if (preset.value === 'archived' && r.isActive) return false;
    return !q || r.name.toLowerCase().includes(q);
  });
});
const { page, limit, rows, total } = useClientPage(filtered);

const columns: DataTableColumn[] = [
  { key: 'name', label: 'Close reason' },
  { key: 'sequence', label: 'Sequence', width: '130px' },
  { key: 'isActive', label: 'Status', width: '110px' },
];

const openReason = (reason: SubscriptionCloseReasonDto) => openRoute(`/sales/subscription-close-reasons/${reason.id}`, reason.name);
</script>

<template>
  <div class="wp-page wp-list-page pa-4 pa-md-6">
    <PageHeader title="Close Reasons" subtitle="Why subscription contracts end (price, competitor, budget); used to track churn.">
      <template #actions>
        <v-btn v-if="canManage" color="primary" variant="flat" class="text-none" prepend-icon="mdi-plus" @click="openRoute('/sales/subscription-close-reasons/new')">New close reason</v-btn>
      </template>
    </PageHeader>

    <FilterToolbar v-model="preset" :options="filterOptions" class="mb-4">
      <template #append>
        <SearchField v-model="search" placeholder="Search close reasons…" :loading="list.loading.value" />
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
      empty-icon="mdi-close-octagon-outline"
      empty-title="No close reasons"
      :empty-description="search || preset !== 'all' ? 'No close reason matches the filter or search.' : 'Create the reasons users pick when they close a subscription.'"
      @row-click="openReason"
    >
      <template #cell:name="{ item }">
        <a :href="`/sales/subscription-close-reasons/${item.id}`" class="link" @click.prevent.stop="openReason(item)">{{ item.name }}</a>
      </template>
      <template #cell:sequence="{ item }"><span class="wp-num">{{ item.sequence }}</span></template>
      <template #cell:isActive="{ item }"><ErpStatusChip :status="item.isActive ? 'ACTIVE' : 'ARCHIVED'" /></template>
    </DataTable>
  </div>
</template>
