<script setup lang="ts">
import { computed, onMounted, ref } from 'vue';
import type { CurrencyDto } from '@nusa-erp/core-manifest';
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
import { currenciesApi, formatRate } from '@/features/currencies/currencies.api';

const auth = useAuthStore();
const openRoute = useRouteTab();
const canManage = computed(() => auth.hasPermission('invoicing.manage'));

const currentViewMode = ref<ViewMode>('list');
const list = useRequest(() => currenciesApi.list());
onMounted(() => list.run());

const preset = ref('all');
const filterOptions: FilterOption[] = [
  { id: 'all', label: 'All' },
  { id: 'active', label: 'Active' },
  { id: 'inactive', label: 'Inactive' },
];
const search = ref('');

const filtered = computed(() => {
  const q = search.value.trim().toLowerCase();
  return (list.data.value ?? []).filter((c) => {
    if (preset.value !== 'all' && c.isActive !== (preset.value === 'active')) return false;
    return !q || `${c.code} ${c.name} ${c.symbol}`.toLowerCase().includes(q);
  });
});
const { page, limit, rows, total } = useClientPage(filtered);

const companyCurrency = computed(() => list.data.value?.[0]?.companyCurrency ?? 'IDR');
const columns = computed<DataTableColumn[]>(() => [
  { key: 'code', label: 'Currency', width: '120px' },
  { key: 'symbol', label: 'Symbol', width: '100px' },
  { key: 'name', label: 'Name' },
  { key: 'lastUpdate', label: 'Last update', width: '150px' },
  { key: 'rate', label: `Unit per ${companyCurrency.value}`, width: '170px' },
  { key: 'isActive', label: 'Active', width: '100px' },
]);

const currencyPath = (c: CurrencyDto) => `/invoicing/currencies/${c.id}`;
const openCurrency = (c: CurrencyDto) => openRoute(currencyPath(c), c.code);

const saving = ref<string | null>(null);
const toggleError = ref('');
async function setActive(currency: CurrencyDto, isActive: boolean) {
  saving.value = currency.id;
  toggleError.value = '';
  try {
    await currenciesApi.update(currency.id, { name: currency.name, symbol: currency.symbol, isActive });
    currency.isActive = isActive;
  } catch (err) {
    toggleError.value = err instanceof Error ? err.message : 'The currency could not be changed';
  } finally {
    saving.value = null;
  }
}
</script>

<template>
  <div class="wp-page wp-list-page pa-4 pa-md-6">
    <PageHeader title="Currencies" subtitle="Currencies your company works with, and their rates against the company currency.">
      <template #actions>
        <v-btn v-if="canManage" color="primary" variant="flat" class="text-none" prepend-icon="mdi-plus" @click="openRoute('/invoicing/currencies/new')">New currency</v-btn>
      </template>
    </PageHeader>

    <FilterToolbar v-model="preset" :options="filterOptions" class="mb-4">
      <template #append>
        <SearchField v-model="search" placeholder="Search currency…" :loading="list.loading.value" />
        <ViewSwitcher v-model="currentViewMode" :available-views="['list', 'grid']" />
      </template>
    </FilterToolbar>

    <v-alert v-if="list.error.value || toggleError" type="error" variant="tonal" density="compact" class="mb-4">{{ list.error.value || toggleError }}</v-alert>

    <DataTable
      v-if="currentViewMode === 'list'"
      v-model:page="page"
      v-model:limit="limit"
      :columns="columns"
      :rows="rows"
      :loading="list.loading.value"
      :total="total"
      empty-icon="mdi-cash-multiple"
      empty-title="No currencies"
      empty-description="No currency matches the filter or search."
      @row-click="openCurrency"
    >
      <template #cell:code="{ item }"><a :href="currencyPath(item)" class="link" @click.prevent.stop="openCurrency(item)">{{ item.code }}</a></template>
      <template #cell:lastUpdate="{ item }">{{ item.lastUpdate ?? '—' }}</template>
      <template #cell:rate="{ item }">{{ formatRate(item.rate) }}</template>
      <template #cell:isActive="{ item }">
        <div @click.stop>
          <v-switch
            :model-value="item.isActive"
            color="success"
            base-color="grey-darken-1"
            density="compact"
            inset
            hide-details
            :aria-label="`${item.code} active`"
            :loading="saving === item.id"
            :disabled="!canManage || item.isCompanyCurrency || saving !== null"
            @update:model-value="setActive(item, Boolean($event))"
          />
        </div>
      </template>
    </DataTable>

    <div v-else>
      <EmptyState v-if="!list.loading.value && !total" icon="mdi-cash-multiple" title="No currencies" description="No currency matches the filter or search." />
      <div v-else class="wp-card-grid">
        <div v-for="c in rows" :key="c.id" class="wp-record">
          <div class="wp-record-top">
            <v-icon icon="mdi-cash-multiple" size="24" />
            <span class="wp-muted text-caption">{{ c.symbol }}</span>
            <v-spacer />
            <ErpStatusChip :status="c.isActive ? 'ACTIVE' : 'ARCHIVED'" />
          </div>
          <a :href="currencyPath(c)" class="wp-record-title link" :title="c.name" @click.prevent="openCurrency(c)">{{ c.code }} · {{ c.name }}</a>
          <div class="wp-record-meta">{{ c.rate === null ? 'No rate recorded' : `${formatRate(c.rate)} per ${c.companyCurrency}` }}</div>
        </div>
      </div>
      <PaginationControl v-if="total > 0" class="mt-4" :total="total" :page="page" :limit="limit" @update:page="page = $event" @update:limit="limit = $event" />
    </div>
  </div>
</template>
