<script setup lang="ts">
import { computed, ref, watch } from 'vue';
import type { WarehouseDto } from '@nusa-erp/core-manifest';
import DataTable, { type DataTableColumn } from '@/components/common/DataTable.vue';
import SearchField from '@/components/fragments/SearchField.vue';
import FilterToolbar, { type FilterOption } from '@/components/fragments/FilterToolbar.vue';
import { useAuthStore } from '@/stores/auth';
import PageHeader from '@/components/common/PageHeader.vue';
import { inventoryApi } from '@/features/inventory/api/inventory.service';
import { useRequest } from '@/composables/useRequest';
import { useInventoryNavigation } from '@/features/inventory/composables/useInventoryNavigation';

const auth = useAuthStore();
const nav = useInventoryNavigation();
const filter = ref<'active' | 'all'>('active');
const search = ref('');
const page = ref(1);
const limit = ref(20);

const list = useRequest(() =>
  inventoryApi.getWarehousesPage({ includeInactive: filter.value === 'all', search: search.value.trim() || undefined, page: page.value, limit: limit.value }),
);
watch([filter, search], () => {
  // A new filter starts at page 1; the page watcher below then loads it
  if (page.value !== 1) page.value = 1;
  else list.run();
}, { immediate: true });
watch([page, limit], () => list.run());

const options: FilterOption[] = [
  { id: 'active', label: 'Active' },
  { id: 'all', label: 'Including archived' },
];

const pageRows = computed(() => list.data.value?.items ?? []);

const columns: DataTableColumn[] = [
  { key: 'code', label: 'Code', width: '120px' },
  { key: 'name', label: 'Warehouse name' },
  { key: 'stockLocationCode', label: 'Main stock location', width: '200px' },
  { key: 'locationCount', label: 'Locations', width: '100px' },
  { key: 'isActive', label: 'Status', width: '110px' },
];

const canManage = computed(() => auth.hasPermission('inventory.warehouses.manage'));
const openNew = () => nav.open('/inventory/warehouses/new', 'New warehouse', 'mdi-plus-box-outline', 'warehouse-new');
</script>

<template>
  <div class="inv-page pa-4 pa-md-6">
    <PageHeader title="Warehouses" subtitle="Each warehouse has a main stock location for automatic receipts and deliveries.">
      <template #actions>
        <v-btn v-if="canManage" color="primary" elevation="0" class="text-none" prepend-icon="mdi-plus" @click="openNew">New warehouse</v-btn>
      </template>
    </PageHeader>

    <FilterToolbar v-model="filter" :options="options" class="mb-4">
      <template #append>
        <SearchField v-model="search" placeholder="Search warehouse code or name…" />
      </template>
    </FilterToolbar>

    <v-alert v-if="list.error.value" type="error" variant="tonal" density="compact" class="mb-4">{{ list.error.value }}</v-alert>

    <DataTable
      :columns="columns"
      :rows="pageRows"
      :loading="list.loading.value"
      :total="list.data.value?.total ?? 0"
      :page="page"
      :limit="limit"
      empty-icon="mdi-warehouse"
      empty-title="No warehouses yet"
      empty-description="Create the first warehouse to start recording stock."
      :empty-action-label="canManage && !search ? 'New warehouse' : undefined"
      @empty-action="openNew"
      @update:page="page = $event"
      @update:limit="limit = $event"
      @row-click="(w: WarehouseDto) => nav.openWarehouse(w)"
    >
      <template #cell:code="{ item }"><span class="code">{{ item.code }}</span></template>
      <template #cell:stockLocationCode="{ item }"><span class="muted">{{ item.stockLocationCode || '—' }}</span></template>
      <template #cell:isActive="{ item }">
        <span class="badge" :class="item.isActive ? 'badge-on' : 'badge-off'">{{ item.isActive ? 'Active' : 'Archived' }}</span>
      </template>
    </DataTable>
  </div>
</template>

<style scoped>
.inv-page {
  background-color: var(--erp-background);
  min-height: 100%;
}

.code {
  font-weight: 600;
  font-variant-numeric: tabular-nums;
}

.muted {
  color: var(--erp-text-secondary);
  font-size: 12px;
}

.badge {
  display: inline-block;
  padding: 3px 10px;
  border-radius: var(--erp-radius-sm);
  font-size: 12px;
  font-weight: 600;
}

.badge-on {
  color: var(--erp-status-success);
  background-color: var(--erp-status-success-bg);
}

.badge-off {
  color: var(--erp-text-secondary);
  background-color: var(--erp-disabled-bg);
}
</style>
