<script setup lang="ts">
import { computed, onMounted, ref } from 'vue';
import { useRoute } from 'vue-router';
import type { PriceListDto } from '@nusa-erp/core-manifest';
import DataTable, { type DataTableColumn } from '@/components/common/DataTable.vue';
import PageHeader from '@/components/common/PageHeader.vue';
import SearchField from '@/components/fragments/SearchField.vue';
import FilterToolbar, { type FilterOption } from '@/components/fragments/FilterToolbar.vue';
import ViewSwitcher, { type ViewMode } from '@/components/common/ViewSwitcher.vue';
import EmptyState from '@/components/common/EmptyState.vue';
import PaginationControl from '@/components/fragments/PaginationControl.vue';
import ErpStatusChip from '@/components/erp/ErpStatusChip.vue';
import { useRequest } from '@/composables/useRequest';
import { useClientPage } from '@/composables/useClientPage';
import { useTabNavigation } from '@/composables/useTabNavigation';
import { useAuthStore } from '@/stores/auth';
import { useModuleRegistryStore } from '@/stores/moduleRegistry';
import { priceListsApi } from '@/features/products/price-lists.service';
import { formatDate } from '@/features/invoicing/invoicing.meta';

const route = useRoute();
const auth = useAuthStore();
// Registers belong to Point of Sale; without it a price list simply applies to every quotation and order
const posInstalled = computed(() => useModuleRegistryStore().isModuleInstalled('pos'));
const hostModule = computed(() => (route.path.startsWith('/sales') ? 'sales' : 'retail'));
const basePath = computed(() => (hostModule.value === 'sales' ? '/sales/price-lists' : '/retail/price-lists'));
const canManage = computed(
  () =>
    auth.hasPermission('products.pricelists.manage') ||
    auth.hasPermission('sales.manage') ||
    auth.hasPermission('retail.pricelists.manage'),
);
const openSales = useTabNavigation('sales');
const openRetail = useTabNavigation('retail');
const openTab = (path: string, title: string, icon: string, viewId: string, recordId?: string) =>
  (hostModule.value === 'sales' ? openSales : openRetail)(path, title, icon, viewId, recordId);
const list = useRequest(() => priceListsApi.getPriceLists());
onMounted(() => list.run());

const currentViewMode = ref<ViewMode>('list');

type FilterPreset = 'all' | 'active' | 'inactive';
const activePreset = ref<FilterPreset>('all');
const filterOptions: FilterOption[] = [
  { id: 'all', label: 'All' },
  { id: 'active', label: 'Active' },
  { id: 'inactive', label: 'Inactive' },
];

const ALL_REGISTERS = '';
const NO_REGISTER = '__all__';
const selectedRegister = ref(ALL_REGISTERS);
const registerItems = computed(() => {
  const names = [...new Set((list.data.value ?? []).map((l) => l.registerName).filter((n): n is string => !!n))].sort();
  return [
    { id: ALL_REGISTERS, title: 'All applies to' },
    { id: NO_REGISTER, title: 'All registers' },
    ...names.map((n) => ({ id: n, title: n })),
  ];
});

const search = ref('');
const filtered = computed(() => {
  const q = search.value.trim().toLowerCase();
  return (list.data.value ?? []).filter((l) => {
    if (activePreset.value === 'active' && !l.isActive) return false;
    if (activePreset.value === 'inactive' && l.isActive) return false;
    if (selectedRegister.value === NO_REGISTER && l.registerName) return false;
    if (selectedRegister.value && selectedRegister.value !== NO_REGISTER && l.registerName !== selectedRegister.value) return false;
    return !q || l.name.toLowerCase().includes(q);
  });
});
const { page, limit, rows: pageRows, total } = useClientPage(filtered);

const columns = computed<DataTableColumn[]>(() => [
  { key: 'name', label: 'Price list' },
  ...(posInstalled.value ? [{ key: 'registerName', label: 'Applies to', width: '200px' }] : []),
  { key: 'priority', label: 'Priority', width: '100px' },
  { key: 'period', label: 'Period', width: '240px' },
  { key: 'itemCount', label: 'Lines', width: '90px' },
  { key: 'isActive', label: 'Status', width: '100px' },
]);
const periodText = (l: PriceListDto) =>
  l.startDate || l.endDate ? `${formatDate(l.startDate)} – ${formatDate(l.endDate)}` : 'No time limit';
const openList = (l: PriceListDto) => openTab(`${basePath.value}/${l.id}`, l.name, 'mdi-tag-multiple-outline', `${hostModule.value === 'sales' ? 'sales-' : ''}price-list`, l.id);
</script>

<template>
  <div class="wp-page wp-list-page">
    <PageHeader title="Price Lists" :subtitle="posInstalled ? 'Applied automatically by quotations, sales orders and Point of Sale. Order: register-specific lists first, then the highest priority; within a list, product lines win over template lines. Without a match, the master price applies.' : 'Applied automatically to quotations and sales orders. The highest priority wins; within a list, product lines win over template lines. Without a match, the master price applies.'">
      <template #actions>
        <v-btn v-if="canManage" color="primary" variant="flat" class="text-none" prepend-icon="mdi-plus" @click="openTab(`${basePath}/new`, 'New price list', 'mdi-plus-box-outline', `${hostModule === 'sales' ? 'sales-' : ''}price-list-new`)">New price list</v-btn>
      </template>
    </PageHeader>

    <FilterToolbar v-model="activePreset" :options="filterOptions" class="mb-4">
      <template #append>
        <v-autocomplete
          v-if="posInstalled"
          v-model="selectedRegister"
          :items="registerItems"
          item-title="title"
          item-value="id"
          density="compact"
          hide-details
          aria-label="Applies to filter"
          class="list-select-filter"
        />
        <SearchField v-model="search" placeholder="Search price list…" :loading="list.loading.value" />
        <ViewSwitcher v-model="currentViewMode" :available-views="['list', 'grid']" />
      </template>
    </FilterToolbar>

    <v-alert v-if="list.error.value" type="error" variant="tonal" density="compact" class="mb-4">{{ list.error.value }}</v-alert>
    <DataTable
      v-if="currentViewMode === 'list'"
      v-model:page="page"
      v-model:limit="limit"
      :columns="columns"
      :rows="pageRows"
      :loading="list.loading.value"
      :total="total"
      empty-icon="mdi-tag-multiple-outline"
      empty-title="No price lists"
      :empty-description="search || activePreset !== 'all' || selectedRegister ? 'No price list matches the filter or search.' : 'Without a price list, the product\'s master sales price is charged.'"
      @row-click="openList"
    >
      <template #cell:name="{ item }"><span class="wp-strong">{{ item.name }}</span></template>
      <template #cell:registerName="{ item }"><span class="wp-muted">{{ item.registerName ?? 'All registers' }}</span></template>
      <template #cell:priority="{ item }"><span class="wp-num">{{ item.priority }}</span></template>
      <template #cell:period="{ item }"><span class="wp-muted">{{ periodText(item) }}</span></template>
      <template #cell:itemCount="{ item }"><span class="wp-num">{{ item.itemCount }}</span></template>
      <template #cell:isActive="{ item }"><ErpStatusChip :status="item.isActive ? 'active' : 'inactive'" /></template>
    </DataTable>

    <template v-else>
      <EmptyState
        v-if="!list.loading.value && !total"
        icon="mdi-tag-multiple-outline"
        title="No price lists"
        description="No price list matches the filter or search."
      />
      <div v-else class="wp-card-grid">
        <div v-for="l in pageRows" :key="l.id" class="wp-record is-clickable" @click="openList(l)">
          <div class="wp-record-top">
            <v-icon icon="mdi-tag-multiple-outline" size="24" />
            <span class="wp-muted text-caption">Priority {{ l.priority }}</span>
            <v-spacer />
            <ErpStatusChip :status="l.isActive ? 'active' : 'inactive'" />
          </div>
          <div class="wp-record-title" :title="l.name">{{ l.name }}</div>
          <div class="wp-record-meta">
            <template v-if="posInstalled">{{ l.registerName ?? 'All registers' }}</template>
            <span class="d-block mt-1">{{ periodText(l) }}</span>
          </div>
          <div class="wp-record-foot">
            <span class="wp-muted text-caption">Lines</span>
            <span class="wp-num wp-strong">{{ l.itemCount }}</span>
          </div>
        </div>
      </div>
      <PaginationControl v-if="total > 0" class="mt-4" :total="total" :page="page" :limit="limit" @update:page="page = $event" @update:limit="limit = $event" />
    </template>
  </div>
</template>

<style scoped>
.list-select-filter {
  flex: 0 1 200px;
  min-width: 160px;
}
</style>
