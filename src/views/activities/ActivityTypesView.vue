<script setup lang="ts">
import { computed, onMounted, ref } from 'vue';
import { useRoute } from 'vue-router';
import type { ActivityTypeDto } from '@nusa-erp/core-manifest';
import { collaborationApi } from '@/features/collaboration/api';
import { useAuthStore } from '@/stores/auth';
import { useRequest } from '@/composables/useRequest';
import { useClientPage } from '@/composables/useClientPage';
import { useRouteTab } from '@/composables/useRouteTab';
import PageHeader from '@/components/common/PageHeader.vue';
import DataTable, { type DataTableColumn } from '@/components/common/DataTable.vue';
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
const filtered = computed(() => {
  const q = search.value.trim().toLowerCase();
  return (list.data.value ?? []).filter((t) => !q || t.name.toLowerCase().includes(q) || (t.defaultSummary ?? '').toLowerCase().includes(q));
});
const { page, limit, rows, total } = useClientPage(filtered);

const columns: DataTableColumn[] = [
  { key: 'name', label: 'Activity type' },
  { key: 'defaultSummary', label: 'Default summary' },
  { key: 'defaultDelayDays', label: 'Default delay', width: '140px' },
  { key: 'nextActivity', label: 'Chained next type', width: '180px' },
  { key: 'sequence', label: 'Sequence', width: '100px' },
  { key: 'status', label: 'Status', width: '110px' },
];

const openType = (type: ActivityTypeDto) => openRoute(`${base}/${type.id}`, type.name);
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

    <DataTable
      v-model:page="page"
      v-model:limit="limit"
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
