<script setup lang="ts">
import { computed, onMounted, ref } from 'vue';
import { useRoute } from 'vue-router';
import type { SalesTeamDto } from '@nusa-erp/core-manifest';
import { commercialApi } from '@/features/commercial/api';
import { useAuthStore } from '@/stores/auth';
import { useRequest } from '@/composables/useRequest';
import { useClientPage } from '@/composables/useClientPage';
import { useRouteTab } from '@/composables/useRouteTab';
import PageHeader from '@/components/common/PageHeader.vue';
import DataTable, { type DataTableColumn } from '@/components/common/DataTable.vue';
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

    <DataTable
      v-model:page="page"
      v-model:limit="limit"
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
