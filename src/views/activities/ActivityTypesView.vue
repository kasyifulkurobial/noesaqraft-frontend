<script setup lang="ts">
import { computed, onMounted, ref } from 'vue';
import { useRoute } from 'vue-router';
import type { ActivityTypeDto } from '@nusa-erp/core-manifest';
import { collaborationApi } from '@/features/collaboration/api';
import { useAuthStore } from '@/stores/auth';
import { useRequest } from '@/composables/useRequest';
import { useClientPage } from '@/composables/useClientPage';
import { useRouteTab } from '@/composables/useRouteTab';
import { exportRowsToCsv, useListBulkActions } from '@/composables/useListBulkActions';
import PageHeader from '@/components/common/PageHeader.vue';
import DataTable, { type DataTableColumn } from '@/components/common/DataTable.vue';
import BulkSelectionBar from '@/components/common/BulkSelectionBar.vue';
import SearchField from '@/components/fragments/SearchField.vue';
import ErpStatusChip from '@/components/erp/ErpStatusChip.vue';

const route = useRoute();
const auth = useAuthStore();
const openRoute = useRouteTab();
const canManage = computed(() => auth.hasPermission('sales.manage') || auth.hasPermission('crm.manage'));

// The same list serves the Sales and the CRM menu; records open under the path it was entered from
const base = route.path.startsWith('/crm') ? '/crm/activity-types' : '/sales/activity-types';

const list = useRequest(() => collaborationApi.listActivityTypes(true));
onMounted(() => list.run());

const search = ref('');
const selected = ref<string[]>([]);
const bulk = useListBulkActions();

const filtered = computed(() => {
  const q = search.value.trim().toLowerCase();
  return (list.data.value ?? []).filter((t) => !q || t.name.toLowerCase().includes(q) || (t.defaultSummary ?? '').toLowerCase().includes(q));
});
const { page, limit, rows, total } = useClientPage(filtered);
const selectedRows = computed(() => (list.data.value ?? []).filter((t) => selected.value.includes(t.id)));

const columns: DataTableColumn[] = [
  { key: 'name', label: 'Activity type' },
  { key: 'defaultSummary', label: 'Default summary' },
  { key: 'defaultDelayDays', label: 'Default delay', width: '140px' },
  { key: 'nextActivity', label: 'Chained next type', width: '180px' },
  { key: 'sequence', label: 'Sequence', width: '100px' },
  { key: 'status', label: 'Status', width: '110px' },
];

const openType = (type: ActivityTypeDto) => openRoute(`${base}/${type.id}`, type.name);

function exportSelected() {
  exportRowsToCsv(
    'activity-types.csv',
    [
      { label: 'Activity Type', value: (t) => t.name },
      { label: 'Action', value: (t) => t.category },
      { label: 'Default Summary', value: (t) => t.defaultSummary || '' },
      { label: 'Schedule', value: (t) => `${t.defaultDelayDays} ${t.delayUnit}` },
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
    (t) =>
      collaborationApi.createActivityType({
        name: `${t.name} (Copy)`,
        category: t.category,
        defaultUserId: t.defaultUserId,
        icon: t.icon,
        decorationType: t.decorationType,
        sequence: t.sequence,
        defaultSummary: t.defaultSummary,
        defaultNote: t.defaultNote,
        defaultDelayDays: t.defaultDelayDays,
        delayUnit: t.delayUnit,
        delayFrom: t.delayFrom,
        resModel: t.resModel,
        chainingType: t.chainingType,
        suggestedNextTypeIds: t.suggestedNextTypeIds,
        nextActivityTypeId: t.nextActivityTypeId,
        isActive: t.isActive,
      }),
  );
  selected.value = [];
  await list.run();
}

async function bulkArchive(isActive: boolean) {
  await bulk.run(
    selectedRows.value,
    isActive ? 'Unarchived' : 'Archived',
    (t) => t.name,
    (t) => collaborationApi.updateActivityType(t.id, { isActive }),
  );
  selected.value = [];
  await list.run();
}

async function bulkDelete() {
  await bulk.run(
    selectedRows.value,
    'Deleted',
    (t) => t.name,
    (t) => collaborationApi.deleteActivityType(t.id),
  );
  bulk.deleteDialogOpen.value = false;
  selected.value = [];
  await list.run();
}
</script>

<template>
  <div class="wp-page wp-list-page pa-4 pa-md-6">
    <PageHeader title="Activity Types" subtitle="Icon, default summary, delay rules and follow-up chaining for scheduled activities.">
      <template #actions>
        <v-btn v-if="canManage" color="primary" variant="flat" class="text-none" prepend-icon="mdi-plus" @click="openRoute(`${base}/new`)">New activity type</v-btn>
      </template>
    </PageHeader>

    <div class="wp-toolbar mb-4">
      <SearchField v-model="search" placeholder="Search activity types…" :loading="list.loading.value" />
    </div>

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
      empty-icon="mdi-format-list-checks"
      empty-title="No activity types"
      :empty-description="search ? 'No activity type matches the search.' : 'Create the types of activity your team can schedule.'"
      @row-click="openType"
    >
      <template #cell:name="{ item }">
        <span class="d-inline-flex align-center">
          <v-icon :icon="item.icon || 'mdi-checkbox-marked-circle-outline'" size="18" class="mr-2" />
          <a :href="`${base}/${item.id}`" class="link" @click.prevent.stop="openType(item)">{{ item.name }}</a>
        </span>
      </template>
      <template #cell:defaultSummary="{ item }">{{ item.defaultSummary || '—' }}</template>
      <template #cell:defaultDelayDays="{ item }"><span class="wp-num">+{{ item.defaultDelayDays }} days</span></template>
      <template #cell:nextActivity="{ item }">{{ item.nextActivityTypeName || '—' }}</template>
      <template #cell:sequence="{ item }"><span class="wp-num">{{ item.sequence }}</span></template>
      <template #cell:status="{ item }"><ErpStatusChip :status="item.isActive ? 'ACTIVE' : 'ARCHIVED'" /></template>
    </DataTable>
  </div>
</template>
