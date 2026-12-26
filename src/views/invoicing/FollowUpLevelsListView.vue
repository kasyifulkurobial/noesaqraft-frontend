<script setup lang="ts">
import { computed, onMounted, ref } from 'vue';
import type { DunningLevelDto } from '@nusa-erp/core-manifest';
import { analyticApiService } from '@/features/accounting/api/analytic.service';
import { useAuthStore } from '@/stores/auth';
import { useRequest } from '@/composables/useRequest';
import { useClientPage } from '@/composables/useClientPage';
import { useRouteTab } from '@/composables/useRouteTab';
import PageHeader from '@/components/common/PageHeader.vue';
import DataTable, { type DataTableColumn } from '@/components/common/DataTable.vue';
import EmptyState from '@/components/common/EmptyState.vue';
import SearchField from '@/components/fragments/SearchField.vue';
import FilterToolbar, { type FilterOption } from '@/components/fragments/FilterToolbar.vue';
import PaginationControl from '@/components/fragments/PaginationControl.vue';
import ViewSwitcher, { type ViewMode } from '@/components/common/ViewSwitcher.vue';

const LIST_PATH = '/invoicing/follow-up-levels';

const auth = useAuthStore();
const openRoute = useRouteTab();
const canManage = computed(() => auth.hasPermission('invoicing.manage') || auth.hasPermission('accounting.followups.manage'));

const currentViewMode = ref<ViewMode>('list');
const list = useRequest(() => analyticApiService.levels());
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
  return (list.data.value ?? []).filter((l) => {
    if (preset.value === 'active' && !l.isActive) return false;
    if (preset.value === 'archived' && l.isActive) return false;
    return !q || l.name.toLowerCase().includes(q);
  });
});
const { page, limit, rows, total } = useClientPage(filtered);

const columns: DataTableColumn[] = [
  { key: 'name', label: 'Description' },
  { key: 'delayDays', label: 'Due days', width: '110px' },
  { key: 'sendEmail', label: 'Email', width: '80px' },
  { key: 'sms', label: 'SMS', width: '80px' },
  { key: 'printLetter', label: 'Letter', width: '80px' },
  { key: 'isAutomatic', label: 'Automatic', width: '110px' },
  { key: 'activity', label: 'Activity', width: '180px' },
  { key: 'company', label: 'Company', width: '220px' },
];
const FLAGS = ['sendEmail', 'printLetter', 'isAutomatic'] as const;

const levelPath = (l: DunningLevelDto) => `${LIST_PATH}/${l.id}`;
const openLevel = (l: DunningLevelDto) => openRoute(levelPath(l), l.name);
const summaryOf = (l: DunningLevelDto) =>
  [l.sendEmail && 'Email', l.printLetter && 'Letter', l.isAutomatic && 'Automatic', l.createActivity && 'Activity'].filter(Boolean).join(', ') || 'No action';
</script>

<template>
  <div class="wp-page wp-list-page pa-4 pa-md-6">
    <PageHeader title="Follow-up Levels" subtitle="The reminders a customer gets as an unpaid invoice gets older.">
      <template #actions>
        <v-btn v-if="canManage" color="primary" variant="flat" class="text-none" prepend-icon="mdi-plus" @click="openRoute(`${LIST_PATH}/new`)">New follow-up level</v-btn>
      </template>
    </PageHeader>

    <FilterToolbar v-model="preset" :options="filterOptions" class="mb-4">
      <template #append>
        <SearchField v-model="search" placeholder="Search follow-up levels…" :loading="list.loading.value" />
        <ViewSwitcher v-model="currentViewMode" :available-views="['list', 'grid']" />
      </template>
    </FilterToolbar>

    <v-alert v-if="list.error.value" type="error" variant="tonal" density="compact" class="mb-4">{{ list.error.value }}</v-alert>

    <DataTable
      v-if="currentViewMode === 'list'"
      :columns="columns"
      :rows="rows"
      :loading="list.loading.value"
      :total="total"
      :page="page"
      :limit="limit"
      empty-icon="mdi-bell-ring-outline"
      empty-title="No follow-up levels"
      empty-description="Nothing matches the filter or search."
      @update:page="page = $event"
      @update:limit="limit = $event"
      @row-click="openLevel"
    >
      <template #cell:name="{ item }"><a :href="levelPath(item)" class="link" @click.prevent.stop="openLevel(item)">{{ item.name }}</a></template>
      <template v-for="flag in FLAGS" :key="flag" #[`cell:${flag}`]="{ item }">
        <v-icon :icon="item[flag] ? 'mdi-checkbox-marked' : 'mdi-checkbox-blank-outline'" :color="item[flag] ? 'primary' : undefined" size="18" role="img" :aria-label="item[flag] ? 'Yes' : 'No'" />
      </template>
      <template #cell:sms><v-icon icon="mdi-checkbox-blank-outline" size="18" class="wp-muted" role="img" aria-label="No" /></template>
      <template #cell:activity="{ item }">{{ item.createActivity ? item.activityTypeName ?? '—' : '' }}</template>
      <template #cell:company>{{ auth.activeCompany?.name }}</template>
    </DataTable>
    <template v-else>
      <EmptyState v-if="!list.loading.value && !total" icon="mdi-bell-ring-outline" title="No follow-up levels" description="Nothing matches the filter or search." />
      <div class="wp-card-grid">
        <div v-for="l in rows" :key="l.id" class="wp-record">
          <div class="wp-record-top">
            <v-icon icon="mdi-bell-ring-outline" size="24" />
            <span class="wp-muted text-caption">{{ l.isActive ? `${l.delayDays} days` : 'Archived' }}</span>
          </div>
          <a :href="levelPath(l)" class="wp-record-title link" :title="l.name" @click.prevent="openLevel(l)">{{ l.name }}</a>
          <div class="wp-record-meta">{{ summaryOf(l) }}</div>
        </div>
      </div>
      <PaginationControl v-if="total" class="mt-4" :total="total" :page="page" :limit="limit" @update:page="page = $event" @update:limit="limit = $event" />
    </template>
  </div>
</template>
