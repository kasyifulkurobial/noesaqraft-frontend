<script setup lang="ts">
import { computed, onMounted, ref } from 'vue';
import { crmApiService, type CrmActivityPlan } from '@/features/crm/api/crm.service';
import { useAuthStore } from '@/stores/auth';
import { useRequest } from '@/composables/useRequest';
import { useRouteTab } from '@/composables/useRouteTab';
import PageHeader from '@/components/common/PageHeader.vue';
import DataTable, { type DataTableColumn } from '@/components/common/DataTable.vue';
import SearchField from '@/components/fragments/SearchField.vue';
import ErpStatusChip from '@/components/erp/ErpStatusChip.vue';

/** Activity plans (Odoo: mail.activity.plan): a named sequence of follow-up activities launched on a lead or opportunity. */
const authStore = useAuthStore();
const openRoute = useRouteTab();
const canManage = computed(() => authStore.hasPermission('crm.manage'));

const list = useRequest(async () => (await crmApiService.listActivityPlans({ limit: 100 })).data);
onMounted(() => list.run());

const search = ref('');

const columns: DataTableColumn[] = [
  { key: 'name', label: 'Activity plan' },
  { key: 'steps', label: 'Activities', width: '140px' },
  { key: 'status', label: 'Status', width: '140px' },
];

const rows = computed(() => {
  const q = search.value.trim().toLowerCase();
  const plans = list.data.value ?? [];
  return q ? plans.filter((p) => p.name.toLowerCase().includes(q)) : plans;
});

const openNew = () => openRoute('/crm/activity-plans/new');
const openPlan = (plan: CrmActivityPlan) => openRoute(`/crm/activity-plans/${plan.id}`, plan.name);
</script>

<template>
  <div class="wp-page wp-list-page pa-4 pa-md-6">
    <PageHeader title="Activity Plans" subtitle="Ready-made sequences of follow-up activities that can be launched on a lead or opportunity.">
      <template #actions>
        <v-btn v-if="canManage" color="primary" variant="flat" class="text-none" prepend-icon="mdi-plus" @click="openNew">New activity plan</v-btn>
      </template>
    </PageHeader>

    <v-alert v-if="list.error.value" type="error" variant="tonal" density="compact" class="mb-4">{{ list.error.value }}</v-alert>

    <div class="wp-toolbar mb-4">
      <SearchField v-model="search" placeholder="Search activity plans…" :loading="list.loading.value" />
    </div>

    <DataTable
      :columns="columns"
      :rows="rows"
      :loading="list.loading.value"
      :total="rows.length"
      hide-pagination
      empty-icon="mdi-clipboard-list-outline"
      empty-title="No activity plans yet"
      empty-description="Create a plan such as 'Follow up after demo' to schedule several activities in one click."
      :empty-action-label="canManage ? 'New activity plan' : undefined"
      @empty-action="openNew"
      @row-click="openPlan"
    >
      <template #cell:name="{ item }">
        <a :href="`/crm/activity-plans/${item.id}`" class="link" @click.prevent.stop="openPlan(item)">{{ item.name }}</a>
      </template>
      <template #cell:steps="{ item }"><span class="wp-num">{{ item.templates.length }}</span></template>
      <template #cell:status="{ item }"><ErpStatusChip :status="item.isActive ? 'ACTIVE' : 'INACTIVE'" /></template>
    </DataTable>
  </div>
</template>
