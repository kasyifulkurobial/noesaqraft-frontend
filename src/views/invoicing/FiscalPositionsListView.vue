<script setup lang="ts">
import { computed, onMounted, ref } from 'vue';
import { COUNTRIES, COUNTRY_GROUPS, type FiscalPositionDto } from '@nusa-erp/core-manifest';
import PageHeader from '@/components/common/PageHeader.vue';
import DataTable, { type DataTableColumn } from '@/components/common/DataTable.vue';
import SearchField from '@/components/fragments/SearchField.vue';
import FilterToolbar, { type FilterOption } from '@/components/fragments/FilterToolbar.vue';
import PaginationControl from '@/components/fragments/PaginationControl.vue';
import EmptyState from '@/components/common/EmptyState.vue';
import ErpStatusChip from '@/components/erp/ErpStatusChip.vue';
import ViewSwitcher, { type ViewMode } from '@/components/common/ViewSwitcher.vue';
import { useAuthStore } from '@/stores/auth';
import { useRequest } from '@/composables/useRequest';
import { useClientPage } from '@/composables/useClientPage';
import { useRouteTab } from '@/composables/useRouteTab';
import { taxesApi } from '@/features/taxes/taxes.service';

const auth = useAuthStore();
const openRoute = useRouteTab();
const canManage = computed(() => auth.hasPermission('invoicing.manage'));

const currentViewMode = ref<ViewMode>('list');
const list = useRequest(() => taxesApi.listFiscalPositions());
onMounted(() => list.run());

const preset = ref('active');
const filterOptions: FilterOption[] = [
  { id: 'active', label: 'Active' },
  { id: 'domestic', label: 'Domestic' },
  { id: 'archived', label: 'Archived' },
];
const search = ref('');

const home = computed(() => COUNTRIES.find((c) => c.code === auth.activeCompany?.country || c.name === auth.activeCompany?.country)?.code ?? 'ID');
const isDomestic = (p: FiscalPositionDto) => p.countryCode === home.value || Boolean(COUNTRY_GROUPS.find((g) => g.code === p.countryGroup)?.countries.includes(home.value));

const filtered = computed(() => {
  const q = search.value.trim().toLowerCase();
  return (list.data.value ?? []).filter((p) => {
    if (preset.value === 'archived' ? p.isActive : !p.isActive) return false;
    if (preset.value === 'domestic' && !isDomestic(p)) return false;
    return !q || p.name.toLowerCase().includes(q);
  });
});
const { page, limit, rows, total } = useClientPage(filtered);

const columns: DataTableColumn[] = [
  { key: 'sequence', label: '', width: '56px' },
  { key: 'name', label: 'Fiscal position' },
  { key: 'company', label: 'Company' },
];

const countryName = (p: FiscalPositionDto) => COUNTRIES.find((c) => c.code === p.countryCode)?.name ?? '—';
const positionPath = (p: FiscalPositionDto) => `/invoicing/fiscal-positions/${p.id}`;
const openPosition = (p: FiscalPositionDto) => openRoute(positionPath(p), p.name);
// The order is the detection priority (Odoo drag handle); arrow keys on the handle do the same without a mouse
const dragged = ref<string | null>(null);
const orderError = ref('');
async function move(id: string | null, targetId: string | undefined) {
  const all = [...(list.data.value ?? [])];
  const from = all.findIndex((p) => p.id === id);
  const to = all.findIndex((p) => p.id === targetId);
  if (from < 0 || to < 0 || from === to) return;
  all.splice(to, 0, ...all.splice(from, 1));
  list.data.value = all;
  orderError.value = '';
  try {
    list.data.value = await taxesApi.orderFiscalPositions(all.map((p) => p.id));
  } catch (err) {
    orderError.value = err instanceof Error ? err.message : 'The order could not be saved';
    await list.run();
  }
}
function drop(event: DragEvent) {
  const row = (event.target as HTMLElement).closest('tr');
  void move(dragged.value, row?.querySelector<HTMLElement>('[data-id]')?.dataset.id);
  dragged.value = null;
}
const step = (p: FiscalPositionDto, by: number) => move(p.id, rows.value[rows.value.findIndex((r) => r.id === p.id) + by]?.id);
const emptyDescription = computed(() => (search.value || preset.value !== 'active' ? 'No fiscal position matches the filter or search.' : 'No fiscal positions are defined yet.'));
</script>

<template>
  <div class="wp-page wp-list-page pa-4 pa-md-6">
    <PageHeader title="Fiscal Positions" subtitle="Replace the default taxes of products for some customers and vendors.">
      <template #actions>
        <v-btn v-if="canManage" color="primary" variant="flat" class="text-none" prepend-icon="mdi-plus" @click="openRoute('/invoicing/fiscal-positions/new')">New fiscal position</v-btn>
      </template>
    </PageHeader>

    <FilterToolbar v-model="preset" :options="filterOptions" class="mb-4">
      <template #append>
        <SearchField v-model="search" placeholder="Search fiscal position…" :loading="list.loading.value" />
        <ViewSwitcher v-model="currentViewMode" :available-views="['list', 'grid']" />
      </template>
    </FilterToolbar>

    <v-alert v-if="list.error.value" type="error" variant="tonal" density="compact" class="mb-4">{{ list.error.value }}</v-alert>

    <v-alert v-if="orderError" type="error" variant="tonal" density="compact" class="mb-4">{{ orderError }}</v-alert>

    <div v-if="currentViewMode === 'list'" @dragover.prevent @drop.prevent="drop">
    <DataTable
      v-model:page="page"
      v-model:limit="limit"
      :columns="columns"
      :rows="rows"
      :loading="list.loading.value"
      :total="total"
      empty-icon="mdi-swap-horizontal"
      empty-title="No fiscal positions"
      :empty-description="emptyDescription"
      @row-click="openPosition"
    >
      <template #cell:name="{ item }"><a :href="positionPath(item)" class="link" @click.prevent.stop="openPosition(item)">{{ item.name }}</a></template>
      <template #cell:sequence="{ item }">
        <button
          v-if="canManage"
          type="button"
          class="drag-handle"
          draggable="true"
          :data-id="item.id"
          :aria-label="`Move ${item.name}: drag, or use the up and down arrow keys`"
          @click.stop
          @dragstart="dragged = item.id"
          @keydown.up.prevent="step(item, -1)"
          @keydown.down.prevent="step(item, 1)"
        >
          <v-icon icon="mdi-drag-vertical" size="18" />
        </button>
      </template>
      <template #cell:company>{{ auth.activeCompany?.name }}</template>
    </DataTable>
    </div>

    <div v-else>
      <EmptyState v-if="!list.loading.value && !total" icon="mdi-swap-horizontal" title="No fiscal positions" :description="emptyDescription" />
      <div v-else class="wp-card-grid">
        <div v-for="p in rows" :key="p.id" class="wp-record">
          <div class="wp-record-top">
            <v-icon icon="mdi-swap-horizontal" size="24" />
            <span class="wp-muted text-caption">{{ p.autoApply ? 'Automatic' : 'Manual' }}</span>
            <v-spacer />
            <ErpStatusChip :status="p.isActive ? 'ACTIVE' : 'ARCHIVED'" />
          </div>
          <a :href="positionPath(p)" class="wp-record-title link" :title="p.name" @click.prevent="openPosition(p)">{{ p.name }}</a>
          <div class="wp-record-meta">{{ countryName(p) }}</div>
        </div>
      </div>
      <PaginationControl v-if="total > 0" class="mt-4" :total="total" :page="page" :limit="limit" @update:page="page = $event" @update:limit="limit = $event" />
    </div>
  </div>
</template>

<style scoped>
.drag-handle {
  display: inline-flex;
  padding: 4px;
  border-radius: var(--erp-radius-md, 6px);
  color: var(--erp-text-muted);
  cursor: grab;
}

.drag-handle:focus-visible {
  outline: 2px solid var(--erp-focus-ring);
}
</style>
