<script setup lang="ts">
import { computed, onMounted, ref } from 'vue';
import type { FinancialJournalDto } from '@nusa-erp/core-manifest';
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
import { invoicingApi } from '@/features/invoicing/api/invoicing.service';
import { JOURNAL_TYPE_LABELS } from '@/features/invoicing/invoicing.meta';

const auth = useAuthStore();
const openRoute = useRouteTab();
const canManage = computed(() => auth.hasPermission('invoicing.manage'));

const currentViewMode = ref<ViewMode>('list');
const list = useRequest(() => invoicingApi.getJournals());
const accounts = useRequest(() => invoicingApi.getAccounts());
onMounted(() => Promise.all([list.run(), accounts.run()]));

// Odoo 19 account.journal search: Sales, Purchases, Liquidity, Miscellaneous, Archived
const preset = ref('active');
const filterOptions: FilterOption[] = [
  { id: 'active', label: 'Active' },
  { id: 'sales', label: 'Sales' },
  { id: 'purchases', label: 'Purchases' },
  { id: 'liquidity', label: 'Liquidity' },
  { id: 'misc', label: 'Miscellaneous' },
  { id: 'archived', label: 'Archived' },
];
const TYPES: Record<string, string[]> = { sales: ['SALES'], purchases: ['PURCHASE'], liquidity: ['BANK', 'CASH'], misc: ['GENERAL'] };
const search = ref('');

const filtered = computed(() => {
  const q = search.value.trim().toLowerCase();
  return (list.data.value ?? []).filter((j) => {
    if (preset.value === 'archived' ? j.isActive : !j.isActive) return false;
    const types = TYPES[preset.value];
    if (types && !types.includes(j.type)) return false;
    return !q || j.name.toLowerCase().includes(q) || j.code.toLowerCase().includes(q);
  });
});
const { page, limit, rows, total } = useClientPage(filtered);

const columns: DataTableColumn[] = [
  { key: 'name', label: 'Journal name' },
  { key: 'type', label: 'Type', width: '160px' },
  { key: 'code', label: 'Sequence prefix', width: '160px' },
  { key: 'account', label: 'Default account' },
  { key: 'isActive', label: 'Status', width: '120px' },
];

const accountText = (j: FinancialJournalDto) => {
  if (!j.defaultAccountCode) return '—';
  const account = accounts.data.value?.find((a) => a.id === j.defaultAccountId);
  return account ? `${j.defaultAccountCode} ${account.name}` : j.defaultAccountCode;
};
const journalPath = (j: FinancialJournalDto) => `/invoicing/journals/${j.id}`;
const openJournal = (j: FinancialJournalDto) => openRoute(journalPath(j), j.name);
const emptyDescription = computed(() => (search.value || preset.value !== 'active' ? 'No journal matches the filter or search.' : 'No journals are defined yet.'));
</script>

<template>
  <div class="wp-page wp-list-page pa-4 pa-md-6">
    <PageHeader title="Journals" subtitle="Books that record sales, purchases, cash, bank and other entries.">
      <template #actions>
        <v-btn v-if="canManage" color="primary" variant="flat" class="text-none" prepend-icon="mdi-plus" @click="openRoute('/invoicing/journals/new')">New journal</v-btn>
      </template>
    </PageHeader>

    <FilterToolbar v-model="preset" :options="filterOptions" class="mb-4">
      <template #append>
        <SearchField v-model="search" placeholder="Search journal or prefix…" :loading="list.loading.value" />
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
      empty-icon="mdi-book-outline"
      empty-title="No journals"
      :empty-description="emptyDescription"
      @row-click="openJournal"
    >
      <template #cell:name="{ item }"><a :href="journalPath(item)" class="link" @click.prevent.stop="openJournal(item)">{{ item.name }}</a></template>
      <template #cell:type="{ item }">{{ JOURNAL_TYPE_LABELS[item.type as FinancialJournalDto['type']] }}</template>
      <template #cell:code="{ item }"><span class="wp-code">{{ item.code }}</span></template>
      <template #cell:account="{ item }">{{ accountText(item) }}</template>
      <template #cell:isActive="{ item }"><ErpStatusChip :status="item.isActive ? 'ACTIVE' : 'ARCHIVED'" /></template>
    </DataTable>

    <div v-else>
      <EmptyState v-if="!list.loading.value && !total" icon="mdi-book-outline" title="No journals" :description="emptyDescription" />
      <div v-else class="wp-card-grid">
        <div v-for="j in rows" :key="j.id" class="wp-record">
          <div class="wp-record-top">
            <v-icon icon="mdi-book-outline" size="24" />
            <span class="wp-muted text-caption">{{ JOURNAL_TYPE_LABELS[j.type] }}</span>
            <v-spacer />
            <ErpStatusChip :status="j.isActive ? 'ACTIVE' : 'ARCHIVED'" />
          </div>
          <a :href="journalPath(j)" class="wp-record-title link" :title="j.name" @click.prevent="openJournal(j)">{{ j.name }}</a>
          <div class="wp-record-meta">{{ accountText(j) }}</div>
          <div class="wp-record-foot"><span class="wp-code text-caption">{{ j.code }}</span></div>
        </div>
      </div>
      <PaginationControl v-if="total > 0" class="mt-4" :total="total" :page="page" :limit="limit" @update:page="page = $event" @update:limit="limit = $event" />
    </div>
  </div>
</template>
