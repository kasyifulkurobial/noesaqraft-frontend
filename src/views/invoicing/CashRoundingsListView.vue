<script setup lang="ts">
import { computed, onMounted, ref } from 'vue';
import type { CashRoundingDto } from '@nusa-erp/core-manifest';
import PageHeader from '@/components/common/PageHeader.vue';
import DataTable, { type DataTableColumn } from '@/components/common/DataTable.vue';
import SearchField from '@/components/fragments/SearchField.vue';
import FilterToolbar, { type FilterOption } from '@/components/fragments/FilterToolbar.vue';
import PaginationControl from '@/components/fragments/PaginationControl.vue';
import EmptyState from '@/components/common/EmptyState.vue';
import ViewSwitcher, { type ViewMode } from '@/components/common/ViewSwitcher.vue';
import { useAuthStore } from '@/stores/auth';
import { useRequest } from '@/composables/useRequest';
import { useClientPage } from '@/composables/useClientPage';
import { useRouteTab } from '@/composables/useRouteTab';
import { invoicingApi } from '@/features/invoicing/api/invoicing.service';
import { ROUNDING_METHODS, ROUNDING_STRATEGIES, titleOf } from '@/features/invoicing/invoicing.meta';

const auth = useAuthStore();
const openRoute = useRouteTab();
const canManage = computed(() => auth.hasPermission('invoicing.manage'));

const currentViewMode = ref<ViewMode>('list');
const list = useRequest(() => invoicingApi.getCashRoundings());
onMounted(() => list.run());

const preset = ref('all');
const filterOptions: FilterOption[] = [{ id: 'all', label: 'All' }, ...ROUNDING_STRATEGIES.map((s) => ({ id: s.value, label: s.title }))];
const search = ref('');

const filtered = computed(() => {
  const q = search.value.trim().toLowerCase();
  return (list.data.value ?? []).filter((r) => (preset.value === 'all' || r.strategy === preset.value) && (!q || r.name.toLowerCase().includes(q)));
});
const { page, limit, rows, total } = useClientPage(filtered);

const columns: DataTableColumn[] = [
  { key: 'name', label: 'Name' },
  { key: 'rounding', label: 'Rounding precision', width: '200px' },
  { key: 'method', label: 'Rounding method', width: '200px' },
];

const precision = (r: CashRoundingDto) => Number(r.rounding).toLocaleString('en-US', { minimumFractionDigits: 2 });
const roundingPath = (r: CashRoundingDto) => `/invoicing/cash-roundings/${r.id}`;
const openRounding = (r: CashRoundingDto) => openRoute(roundingPath(r), r.name);
</script>

<template>
  <div class="wp-page wp-list-page pa-4 pa-md-6">
    <PageHeader title="Cash Roundings" subtitle="How an invoice total is rounded to the smallest coin used.">
      <template #actions>
        <v-btn v-if="canManage" color="primary" variant="flat" class="text-none" prepend-icon="mdi-plus" @click="openRoute('/invoicing/cash-roundings/new')">New cash rounding</v-btn>
      </template>
    </PageHeader>

    <FilterToolbar v-model="preset" :options="filterOptions" class="mb-4">
      <template #append>
        <SearchField v-model="search" placeholder="Search cash rounding…" :loading="list.loading.value" />
        <ViewSwitcher v-model="currentViewMode" :available-views="['list', 'grid']" />
      </template>
    </FilterToolbar>

    <v-alert v-if="list.error.value" type="error" variant="tonal" density="compact" class="mb-4">{{ list.error.value }}</v-alert>

    <DataTable
      v-if="currentViewMode === 'list'"
      v-model:page="page"
      v-model:limit="limit"
      :columns="columns"
      :rows="rows"
      :loading="list.loading.value"
      :total="total"
      empty-icon="mdi-cash-sync"
      empty-title="Create the first cash rounding"
      empty-description="Nothing matches the filter or search."
      @row-click="openRounding"
    >
      <template #cell:name="{ item }"><a :href="roundingPath(item)" class="link" @click.prevent.stop="openRounding(item)">{{ item.name }}</a></template>
      <template #cell:rounding="{ item }">{{ precision(item) }}</template>
      <template #cell:method="{ item }">{{ titleOf(ROUNDING_METHODS, item.method) }}</template>
    </DataTable>

    <div v-else>
      <EmptyState v-if="!list.loading.value && !total" icon="mdi-cash-sync" title="Create the first cash rounding" description="Nothing matches the filter or search." />
      <div v-else class="wp-card-grid">
        <div v-for="r in rows" :key="r.id" class="wp-record">
          <div class="wp-record-top">
            <v-icon icon="mdi-cash-sync" size="24" />
            <span class="wp-muted text-caption">{{ titleOf(ROUNDING_METHODS, r.method) }}</span>
          </div>
          <a :href="roundingPath(r)" class="wp-record-title link" :title="r.name" @click.prevent="openRounding(r)">{{ r.name }}</a>
          <div class="wp-record-meta">{{ precision(r) }} · {{ titleOf(ROUNDING_STRATEGIES, r.strategy) }}</div>
        </div>
      </div>
      <PaginationControl v-if="total > 0" class="mt-4" :total="total" :page="page" :limit="limit" @update:page="page = $event" @update:limit="limit = $event" />
    </div>
  </div>
</template>
