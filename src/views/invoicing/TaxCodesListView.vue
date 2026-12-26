<script setup lang="ts">
import { computed, onMounted, ref, watch } from 'vue';
import { useRoute } from 'vue-router';
import type { TaxCodeDto } from '@nusa-erp/core-manifest';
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
import { taxesApi } from '@/features/taxes/taxes.service';

const auth = useAuthStore();
const openRoute = useRouteTab();
const canManage = computed(() => auth.hasPermission('invoicing.manage'));

const currentViewMode = ref<ViewMode>('list');
const list = useRequest(() => taxesApi.list({ includeInactive: true }));
onMounted(() => list.run());

// Odoo 19 account.tax search: Sale, Purchase, Inactive
// Opened from the "Taxes" button of a fiscal position: its taxes and those of no position, archived ones too
const route = useRoute();
const fiscalPositionId = ref<string | null>(null);
const preset = ref('active');
watch(
  () => route.query.fiscalPosition,
  (value) => {
    fiscalPositionId.value = typeof value === 'string' ? value : null;
    if (fiscalPositionId.value) preset.value = 'all';
  },
  { immediate: true },
);
const filterOptions: FilterOption[] = [
  { id: 'active', label: 'Active' },
  { id: 'sale', label: 'Sales' },
  { id: 'purchase', label: 'Purchases' },
  { id: 'goods', label: 'Goods' },
  { id: 'services', label: 'Services' },
  { id: 'inactive', label: 'Inactive' },
  { id: 'all', label: 'All' },
];
const search = ref('');

const filtered = computed(() => {
  const q = search.value.trim().toLowerCase();
  return (list.data.value ?? []).filter((t) => {
    if (fiscalPositionId.value && t.fiscalPositionIds.length && !t.fiscalPositionIds.includes(fiscalPositionId.value)) return false;
    if (preset.value === 'inactive' ? t.isActive : preset.value !== 'all' && !t.isActive) return false;
    if (preset.value === 'sale' && t.scope !== 'SALE') return false;
    if (preset.value === 'purchase' && t.scope !== 'PURCHASE') return false;
    if (preset.value === 'goods' && t.supplyScope !== 'GOODS') return false;
    if (preset.value === 'services' && t.supplyScope !== 'SERVICE') return false;
    return !q || [t.name, t.code, String(Number(t.rate))].some((v) => v.toLowerCase().includes(q));
  });
});
const { page, limit, rows, total } = useClientPage(filtered);

const columns: DataTableColumn[] = [
  { key: 'name', label: 'Tax name' },
  { key: 'scope', label: 'Tax type', width: '130px' },
  { key: 'rate', label: 'Amount', width: '110px' },
  { key: 'dpp', label: 'DPP', width: '100px' },
  { key: 'priceIncluded', label: 'Included in price', width: '160px' },
  { key: 'isActive', label: 'Active', width: '100px' },
];

const scopeLabel = (t: TaxCodeDto) => (t.scope === 'SALE' ? 'Sales' : 'Purchases');
const taxPath = (t: TaxCodeDto) => `/invoicing/taxes/${t.id}/edit`;
const openTax = (t: TaxCodeDto) => openRoute(taxPath(t), t.code);

const toggleError = ref<string | null>(null);
const toggling = ref<string | null>(null);
async function setActive(t: TaxCodeDto, isActive: boolean) {
  toggleError.value = null;
  toggling.value = t.id;
  try {
    await taxesApi.update(t.id, { isActive });
  } catch (err) {
    toggleError.value = err instanceof Error ? err.message : 'The tax could not be changed';
  } finally {
    await list.run();
    toggling.value = null;
  }
}
const emptyDescription = computed(() => (search.value || preset.value !== 'all' ? 'No tax matches the filter or search.' : 'No taxes are defined yet.'));
</script>

<template>
  <div class="wp-page wp-list-page pa-4 pa-md-6">
    <PageHeader title="Taxes" subtitle="PPN rates used on quotations, orders, invoices and bills.">
      <template #actions>
        <v-btn v-if="canManage" color="primary" variant="flat" class="text-none" prepend-icon="mdi-plus" @click="openRoute('/invoicing/taxes/new')">New tax</v-btn>
      </template>
    </PageHeader>

    <FilterToolbar v-model="preset" :options="filterOptions" class="mb-4">
      <template #append>
        <SearchField v-model="search" placeholder="Search name, code or rate…" :loading="list.loading.value" />
        <ViewSwitcher v-model="currentViewMode" :available-views="['list', 'grid']" />
      </template>
    </FilterToolbar>

    <v-chip v-if="fiscalPositionId" closable class="mb-4" close-label="Show all taxes" @click:close="fiscalPositionId = null">Taxes of the fiscal position</v-chip>

    <v-alert v-if="list.error.value || toggleError" type="error" variant="tonal" density="compact" class="mb-4">{{ toggleError || list.error.value }}</v-alert>

    <DataTable
      v-if="currentViewMode === 'list'"
      v-model:page="page"
      v-model:limit="limit"
      :columns="columns"
      :rows="rows"
      :loading="list.loading.value"
      :total="total"
      empty-icon="mdi-percent-outline"
      empty-title="No taxes"
      :empty-description="emptyDescription"
      @row-click="openTax"
    >
      <template #cell:name="{ item }">
        <a :href="taxPath(item)" class="link" @click.prevent.stop="openTax(item)">{{ item.name }}</a>
        <div class="wp-muted text-caption">{{ item.code }}</div>
      </template>
      <template #cell:scope="{ item }">{{ scopeLabel(item) }}</template>
      <template #cell:rate="{ item }"><span class="wp-num">{{ Number(item.rate) }}%</span></template>
      <template #cell:dpp="{ item }"><span class="wp-num">{{ item.dppNumerator }}/{{ item.dppDenominator }}</span></template>
      <template #cell:priceIncluded="{ item }">{{ item.priceIncluded ? 'Yes' : 'No' }}</template>
      <template #cell:isActive="{ item }">
        <div @click.stop>
          <v-switch :model-value="item.isActive" color="success" density="compact" inset hide-details :disabled="!canManage" :loading="toggling === item.id" :aria-label="`Active: ${item.name}`" @update:model-value="setActive(item, Boolean($event))" />
        </div>
      </template>
    </DataTable>

    <div v-else>
      <EmptyState v-if="!list.loading.value && !total" icon="mdi-percent-outline" title="No taxes" :description="emptyDescription" />
      <div v-else class="wp-card-grid">
        <div v-for="t in rows" :key="t.id" class="wp-record">
          <div class="wp-record-top">
            <v-icon icon="mdi-percent-outline" size="24" />
            <span class="wp-muted text-caption">{{ scopeLabel(t) }}</span>
            <v-spacer />
            <v-switch :model-value="t.isActive" color="success" density="compact" inset hide-details :disabled="!canManage" :loading="toggling === t.id" :aria-label="`Active: ${t.name}`" @update:model-value="setActive(t, Boolean($event))" />
          </div>
          <a :href="taxPath(t)" class="wp-record-title link" :title="t.name" @click.prevent="openTax(t)">{{ t.name }}</a>
          <div class="wp-record-meta">
            <span class="wp-strong wp-num">{{ Number(t.rate) }}%</span>
            <span class="d-block mt-1">DPP {{ t.dppNumerator }}/{{ t.dppDenominator }}{{ t.priceIncluded ? ', included in price' : '' }}</span>
          </div>
          <div class="wp-record-foot"><span class="wp-code text-caption">{{ t.code }}</span></div>
        </div>
      </div>
      <PaginationControl v-if="total > 0" class="mt-4" :total="total" :page="page" :limit="limit" @update:page="page = $event" @update:limit="limit = $event" />
    </div>
  </div>
</template>
