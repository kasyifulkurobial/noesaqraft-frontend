<script setup lang="ts">
import { computed, onMounted, ref } from 'vue';
import { useRoute } from 'vue-router';
import type { SalesTeamDto } from '@nusa-erp/core-manifest';
import { commercialApi } from '@/features/commercial/api';
import { useAuthStore } from '@/stores/auth';
import { useRequest } from '@/composables/useRequest';
import { useClientPage } from '@/composables/useClientPage';
import { useRouteTab } from '@/composables/useRouteTab';
import { exportRowsToCsv, useListBulkActions } from '@/composables/useListBulkActions';
import PageHeader from '@/components/common/PageHeader.vue';
import DataTable, { type DataTableColumn } from '@/components/common/DataTable.vue';
import BulkSelectionBar from '@/components/common/BulkSelectionBar.vue';
import SearchField from '@/components/fragments/SearchField.vue';
import FilterToolbar, { type FilterOption } from '@/components/fragments/FilterToolbar.vue';
import ErpStatusChip from '@/components/erp/ErpStatusChip.vue';

const route = useRoute();
const auth = useAuthStore();
const openRoute = useRouteTab();
const canManage = computed(() => auth.hasPermission('sales.manage') || auth.hasPermission('crm.manage'));

const base = route.path.startsWith('/crm') ? '/crm/sales-teams' : '/sales/teams';

const list = useRequest(() => commercialApi.listSalesTeams(true));
onMounted(() => list.run());

const preset = ref('active');
const filterOptions: FilterOption[] = [
  { id: 'active', label: 'Active' },
  { id: 'archived', label: 'Archived' },
  { id: 'all', label: 'All' },
];
const search = ref('');
const selected = ref<string[]>([]);
const bulk = useListBulkActions();

const filtered = computed(() => {
  const q = search.value.trim().toLowerCase();
  return (list.data.value ?? []).filter((t) => {
    if (preset.value === 'active' && !t.isActive) return false;
    if (preset.value === 'archived' && t.isActive) return false;
    return (
      !q ||
      t.name.toLowerCase().includes(q) ||
      (t.leaderName ?? '').toLowerCase().includes(q) ||
      (t.emailAlias ?? '').toLowerCase().includes(q)
    );
  });
});
const { page, limit, rows, total } = useClientPage(filtered);
const selectedRows = computed(() => (list.data.value ?? []).filter((t) => selected.value.includes(t.id)));

const columns: DataTableColumn[] = [
  { key: 'name', label: 'Sales team' },
  { key: 'emailAlias', label: 'Alias', width: '130px' },
  { key: 'leader', label: 'Team leader', width: '200px' },
  { key: 'scope', label: 'Scope', width: '150px' },
  { key: 'members', label: 'Members', width: '100px' },
  { key: 'target', label: 'Invoicing target', width: '170px' },
  { key: 'status', label: 'Status', width: '110px' },
];

const openTeam = (team: SalesTeamDto) => openRoute(`${base}/${team.id}`, team.name);
const formatTarget = (target: string) => `Rp ${(parseFloat(target) || 0).toLocaleString('id-ID')}`;

function exportSelected() {
  exportRowsToCsv(
    'sales-teams.csv',
    [
      { label: 'Sales Team', value: (t) => t.name },
      { label: 'Alias', value: (t) => t.emailAlias || '' },
      { label: 'Team Leader', value: (t) => t.leaderName || '' },
      { label: 'Members', value: (t) => t.memberCount || t.members?.length || 0 },
      { label: 'Invoicing Target', value: (t) => t.invoicingTarget },
      { label: 'Status', value: (t) => (t.isActive ? 'Active' : 'Archived') },
    ],
    selectedRows.value,
  );
}

async function bulkDuplicate() {
  await bulk.run(
    selectedRows.value,
    'Duplicated',
    (t) => t.name,
    async (t) => {
      const detail = await commercialApi.getSalesTeam(t.id);
      await commercialApi.createSalesTeam({
        name: `${detail.name} (Copy)`,
        leaderId: detail.leaderId,
        sequence: detail.sequence,
        invoicingTarget: Number(detail.invoicingTarget || 0),
        useOpportunities: detail.useOpportunities,
        useLeads: detail.useLeads,
        memberIds: (detail.members ?? []).map((m) => m.userId),
        isActive: detail.isActive,
      });
    },
  );
  selected.value = [];
  await list.run();
}

async function bulkArchive(isActive: boolean) {
  await bulk.run(
    selectedRows.value,
    isActive ? 'Unarchived' : 'Archived',
    (t) => t.name,
    (t) => commercialApi.updateSalesTeam(t.id, { isActive }),
  );
  selected.value = [];
  await list.run();
}

async function bulkDelete() {
  await bulk.run(
    selectedRows.value,
    'Deleted',
    (t) => t.name,
    (t) => commercialApi.deleteSalesTeam(t.id),
  );
  bulk.deleteDialogOpen.value = false;
  selected.value = [];
  await list.run();
}
</script>

<template>
  <div class="wp-page wp-list-page pa-4 pa-md-6">
    <PageHeader title="Sales Teams" subtitle="Commercial teams with their leader, email alias, members and monthly invoicing target.">
      <template #actions>
        <v-btn v-if="canManage" color="primary" variant="flat" class="text-none" prepend-icon="mdi-plus" @click="openRoute(`${base}/new`)">
          New sales team
        </v-btn>
      </template>
    </PageHeader>

    <FilterToolbar v-model="preset" :options="filterOptions" class="mb-4">
      <template #append>
        <SearchField v-model="search" placeholder="Search team, leader or alias…" :loading="list.loading.value" />
      </template>
    </FilterToolbar>

    <v-alert v-if="list.error.value" type="error" variant="tonal" density="compact" class="mb-4">{{ list.error.value }}</v-alert>

    <BulkSelectionBar
      v-model:delete-open="bulk.deleteDialogOpen.value"
      :selected-count="selected.length"
      :busy="bulk.busy.value"
      :result="bulk.result.value"
      :can-duplicate="canManage"
      :can-archive="canManage && selectedRows.some((r) => r.isActive)"
      :can-unarchive="canManage && selectedRows.some((r) => !r.isActive)"
      :can-delete="canManage"
      @export="exportSelected"
      @duplicate="bulkDuplicate"
      @archive="bulkArchive(false)"
      @unarchive="bulkArchive(true)"
      @delete="bulkDelete"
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
      empty-icon="mdi-account-group-outline"
      empty-title="No sales teams"
      :empty-description="search || preset !== 'all' ? 'No sales team matches the filter or search.' : 'Create a team to group salespeople and track an invoicing target.'"
      @row-click="openTeam"
    >
      <template #cell:name="{ item }">
        <a :href="`${base}/${item.id}`" class="link" @click.prevent.stop="openTeam(item)">{{ item.name }}</a>
      </template>
      <template #cell:emailAlias="{ item }">{{ item.emailAlias || '—' }}</template>
      <template #cell:leader="{ item }">{{ item.leaderName || '—' }}</template>
      <template #cell:scope="{ item }">
        <div class="d-flex ga-1">
          <v-chip v-if="item.useOpportunities" size="x-small" color="primary" variant="tonal">Pipeline</v-chip>
          <v-chip v-if="item.useLeads" size="x-small" color="info" variant="tonal">Leads</v-chip>
        </div>
      </template>
      <template #cell:members="{ item }"><span class="wp-num">{{ item.memberCount || item.members?.length || 0 }}</span></template>
      <template #cell:target="{ item }"><span class="wp-num">{{ formatTarget(item.invoicingTarget) }}</span></template>
      <template #cell:status="{ item }"><ErpStatusChip :status="item.isActive ? 'ACTIVE' : 'ARCHIVED'" /></template>
    </DataTable>
  </div>
</template>
