<script setup lang="ts">
import { computed, ref, watch } from 'vue';
import { useRoute } from 'vue-router';
import type { ProjectTaskDto, ProjectTaskStatus } from '@nusa-erp/core-manifest';
import DataTable, { type DataTableColumn } from '@/components/common/DataTable.vue';
import PageHeader from '@/components/common/PageHeader.vue';
import ToneChip from '@/components/common/ToneChip.vue';
import FilterToolbar, { type FilterOption } from '@/components/fragments/FilterToolbar.vue';
import SearchField from '@/components/fragments/SearchField.vue';
import { useRequest } from '@/composables/useRequest';
import { useTabNavigation } from '@/composables/useTabNavigation';
import { projectsApi } from '@/features/projects/projects.service';
import { PRIORITY_LABEL, TASK_STATUS, formatMinutes } from '@/features/projects/projects.meta';
import { formatDate } from '@/lib/date';

const route = useRoute();
const open = useTabNavigation('service-projects');
const isAllTasks = computed(() => Boolean(route.meta.allTasks));
const filter = ref<'all' | ProjectTaskStatus>('all');
const search = ref('');

const list = useRequest(() => {
  const params = { status: filter.value === 'all' ? undefined : filter.value, search: search.value.trim() || undefined };
  return isAllTasks.value ? projectsApi.getAllTasks(params) : projectsApi.getMyTasks(params);
});
watch([isAllTasks, filter, search], () => list.run(), { immediate: true });

const filters: FilterOption[] = [
  { id: 'all', label: 'All' },
  ...(Object.keys(TASK_STATUS) as ProjectTaskStatus[]).map((s) => ({ id: s, label: TASK_STATUS[s].label })),
];

const columns = computed<DataTableColumn[]>(() => [
  { key: 'title', label: 'Task' },
  { key: 'projectTitle', label: 'Project', width: '210px' },
  ...(isAllTasks.value ? [{ key: 'assigneeName', label: 'Assignee', width: '160px' }] : []),
  { key: 'priority', label: 'Priority', width: '110px' },
  { key: 'dueDate', label: 'Due date', width: '120px' },
  { key: 'loggedMinutes', label: 'Time', width: '90px' },
  { key: 'status', label: 'Status', width: '140px' },
]);

const openTask = (t: ProjectTaskDto) => open(`/projects/tasks/${t.id}`, t.title, 'mdi-checkbox-marked-circle-outline', 'task', t.id);
const openProject = (t: ProjectTaskDto) => open(`/projects/${t.projectId}`, t.projectTitle, 'mdi-briefcase-outline', 'project', t.projectId);
</script>

<template>
  <div class="wp-page pa-4 pa-md-6">
    <PageHeader
      :title="isAllTasks ? 'All Tasks' : 'My Tasks'"
      :subtitle="isAllTasks ? 'All tasks across projects in the active company.' : 'Tasks assigned to you across all projects of the active company.'"
    />
    <FilterToolbar v-model="filter" :options="filters" class="mb-4">
      <template #append><SearchField v-model="search" placeholder="Search task or project…" /></template>
    </FilterToolbar>
    <v-alert v-if="list.error.value" type="error" variant="tonal" density="compact" class="mb-4">{{ list.error.value }}</v-alert>
    <DataTable
      :columns="columns"
      :rows="list.data.value ?? []"
      :loading="list.loading.value"
      hide-pagination
      empty-icon="mdi-checkbox-marked-circle-outline"
      empty-title="No tasks found"
      :empty-description="isAllTasks ? 'Create tasks from a project detail page.' : 'Tasks appear here once a project manager assigns them to you.'"
      @row-click="openTask"
    >
      <template #cell:title="{ item }"><span class="wp-strong">{{ item.title }}</span><div v-if="item.milestoneName" class="wp-muted">{{ item.milestoneName }}</div></template>
      <template #cell:projectTitle="{ item }">
        <a href="#" class="link" @click.prevent.stop="openProject(item)">{{ item.projectTitle }}</a>
        <div class="wp-muted">{{ item.projectNumber }}</div>
      </template>
      <template v-if="isAllTasks" #cell:assigneeName="{ item }"><span class="wp-muted">{{ item.assigneeName ?? '—' }}</span></template>
      <template #cell:priority="{ item }">{{ PRIORITY_LABEL[item.priority as keyof typeof PRIORITY_LABEL] }}</template>
      <template #cell:dueDate="{ item }">{{ formatDate(item.dueDate) }}</template>
      <template #cell:loggedMinutes="{ item }"><span class="wp-num">{{ formatMinutes(item.loggedMinutes) }}</span></template>
      <template #cell:status="{ item }"><ToneChip :tone="TASK_STATUS[item.status as ProjectTaskStatus]" /></template>
    </DataTable>
  </div>
</template>
