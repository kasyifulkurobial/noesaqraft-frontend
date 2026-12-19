<script setup lang="ts">
import { computed, onMounted, ref, watch } from 'vue';
import { useRoute } from 'vue-router';
import type { ProjectListItemDto, TimeEntryDto, TimeEntryStatus } from '@nusa-erp/core-manifest';
import AppDatePicker from '@/components/common/AppDatePicker.vue';
import ConfirmDialog from '@/components/common/ConfirmDialog.vue';
import DataTable, { type DataTableColumn } from '@/components/common/DataTable.vue';
import PageHeader from '@/components/common/PageHeader.vue';
import ToneChip from '@/components/common/ToneChip.vue';
import FilterToolbar, { type FilterOption } from '@/components/fragments/FilterToolbar.vue';
import SearchField from '@/components/fragments/SearchField.vue';
import { useRequest } from '@/composables/useRequest';
import { useAuthStore } from '@/stores/auth';
import { projectsApi } from '@/features/projects/projects.service';
import { TIME_STATUS, formatMinutes } from '@/features/projects/projects.meta';
import { formatDate } from '@/lib/date';

const route = useRoute();
const auth = useAuthStore();
const canApprove = computed(() => auth.hasPermission('projects.time.approve'));
const canLog = computed(() => auth.hasPermission('projects.time.log'));
const filter = ref<'all' | TimeEntryStatus | 'mine'>(canApprove.value ? 'SUBMITTED' : 'mine');
const projectFilter = ref<string | null>((route.query.projectId as string) || null);
const billableFilter = ref<'all' | 'true' | 'false'>('all');
const dateFrom = ref<string | null>(null);
const dateTo = ref<string | null>(null);
const search = ref('');
const page = ref(1);
const limit = ref(50);
const error = ref<string | null>(null);
const projectOptions = ref<Array<{ value: string; title: string }>>([]);
const busyId = ref<string | null>(null);

const rejectTarget = ref<TimeEntryDto | null>(null);
const rejectReason = ref('');
const rejectOpen = computed({ get: () => rejectTarget.value !== null, set: (v: boolean) => { if (!v) { rejectTarget.value = null; rejectReason.value = ''; } } });
const deleteTarget = ref<TimeEntryDto | null>(null);
const deleteOpen = computed({ get: () => deleteTarget.value !== null, set: (v: boolean) => { if (!v) deleteTarget.value = null; } });

onMounted(async () => {
  try {
    const res = await projectsApi.getProjects({ limit: 100 });
    projectOptions.value = res.items.map((p: ProjectListItemDto) => ({ value: p.id, title: `${p.number} — ${p.title}` }));
  } catch {
    projectOptions.value = [];
  }
});

const list = useRequest(() =>
  projectsApi.getTimeEntries({
    projectId: projectFilter.value || undefined,
    user: filter.value === 'mine' ? 'me' : undefined,
    status: filter.value !== 'all' && filter.value !== 'mine' ? filter.value : undefined,
    billable: billableFilter.value === 'all' ? undefined : billableFilter.value,
    dateFrom: dateFrom.value || undefined,
    dateTo: dateTo.value || undefined,
    search: search.value.trim() || undefined,
    page: page.value,
    limit: limit.value,
  }),
);
watch([filter, projectFilter, billableFilter, dateFrom, dateTo, search], () => (page.value = 1));
watch([filter, projectFilter, billableFilter, dateFrom, dateTo, search, page, limit], () => list.run(), { immediate: true });

const filters = computed<FilterOption[]>(() => [
  { id: 'mine', label: 'Mine' },
  { id: 'DRAFT', label: 'Draft' },
  ...(canApprove.value
    ? [
        { id: 'SUBMITTED', label: 'To approve' },
        { id: 'APPROVED', label: 'Approved' },
        { id: 'REJECTED', label: 'Rejected' },
        { id: 'all', label: 'All' },
      ]
    : []),
]);
const columns: DataTableColumn[] = [
  { key: 'date', label: 'Date', width: '120px' },
  { key: 'userName', label: 'User', width: '160px' },
  { key: 'description', label: 'Work' },
  { key: 'minutes', label: 'Duration', width: '100px' },
  { key: 'status', label: 'Status', width: '250px' },
];
const total = computed(() => (list.data.value?.items ?? []).reduce((s, e) => s + e.minutes, 0));
const billableTotal = computed(() => (list.data.value?.items ?? []).filter((e) => e.billable).reduce((s, e) => s + e.minutes, 0));
const nonBillableTotal = computed(() => total.value - billableTotal.value);
const canModifyEntry = (e: TimeEntryDto) =>
  (e.status === 'DRAFT' || e.status === 'REJECTED') &&
  canLog.value &&
  (e.userId === auth.user?.id || auth.hasPermission('projects.manage'));

async function decide(e: TimeEntryDto, status: 'APPROVED' | 'REJECTED', reason?: string) {
  error.value = null;
  busyId.value = e.id;
  try {
    const updated = await projectsApi.setTimeStatus(e.id, e.version, status, reason);
    if (list.data.value) list.data.value = { ...list.data.value, items: list.data.value.items.map((x) => (x.id === e.id ? updated : x)) };
    rejectTarget.value = null;
    rejectReason.value = '';
  } catch (err) {
    error.value = err instanceof Error ? err.message : 'The approval could not be processed';
  } finally {
    busyId.value = null;
  }
}

async function submitEntry(e: TimeEntryDto) {
  error.value = null;
  busyId.value = e.id;
  try {
    const updated = await projectsApi.submitTimeEntry(e.id);
    if (list.data.value) list.data.value = { ...list.data.value, items: list.data.value.items.map((x) => (x.id === e.id ? updated : x)) };
  } catch (err) {
    error.value = err instanceof Error ? err.message : 'The time entry could not be submitted';
  } finally {
    busyId.value = null;
  }
}

async function confirmDelete() {
  if (!deleteTarget.value) return;
  const id = deleteTarget.value.id;
  busyId.value = id;
  error.value = null;
  try {
    await projectsApi.deleteTimeEntry(id);
    deleteTarget.value = null;
    list.run();
  } catch (err) {
    deleteTarget.value = null;
    error.value = err instanceof Error ? err.message : 'The time entry could not be deleted';
  } finally {
    busyId.value = null;
  }
}
</script>

<template>
  <div class="wp-page pa-4 pa-md-6">
    <PageHeader title="Timesheets" subtitle="Time entries per project. Approved by another authorised user; no invoice is created automatically from timesheets." />
    <FilterToolbar v-model="filter" :options="filters" class="mb-3">
      <template #append><SearchField v-model="search" placeholder="Search work, user or task…" /></template>
    </FilterToolbar>
    <div class="wp-toolbar mb-4">
      <v-autocomplete v-model="projectFilter" :items="projectOptions" label="Project" clearable density="compact" variant="outlined" hide-details />
      <v-select
        v-model="billableFilter"
        :items="[
          { value: 'all', title: 'All billing' },
          { value: 'true', title: 'Billable' },
          { value: 'false', title: 'Non-billable' },
        ]"
        label="Billing"
        density="compact"
        variant="outlined"
        hide-details
      />
      <AppDatePicker v-model="dateFrom" label="From" density="compact" hide-details />
      <AppDatePicker v-model="dateTo" label="To" density="compact" hide-details />
    </div>
    <v-alert v-if="error || list.error.value" type="error" variant="tonal" density="compact" class="mb-4" closable @click:close="error = null">{{ error || list.error.value }}</v-alert>
    <DataTable
      :columns="columns"
      :rows="list.data.value?.items ?? []"
      :loading="list.loading.value"
      :total="list.data.value?.total ?? 0"
      :page="page"
      :limit="limit"
      :clickable-rows="false"
      empty-icon="mdi-timer-outline"
      empty-title="No time entries"
      empty-description="Log time from a project or task page."
      @update:page="page = $event"
      @update:limit="limit = $event"
    >
      <template #cell:date="{ item }">{{ formatDate(item.date) }}</template>
      <template #cell:userName="{ item }"><span class="wp-muted">{{ item.userName }}</span></template>
      <template #cell:description="{ item }">{{ item.description }}<div class="wp-muted">{{ item.taskTitle ?? 'No task' }}{{ item.billable ? ', billable' : ', not billable' }}</div></template>
      <template #cell:minutes="{ item }"><span class="wp-num">{{ formatMinutes(item.minutes) }}</span></template>
      <template #cell:status="{ item }">
        <ToneChip :tone="TIME_STATUS[item.status as TimeEntryStatus]" />
        <template v-if="canApprove && item.status === 'SUBMITTED' && item.userId !== auth.user?.id">
          <v-btn size="x-small" variant="text" color="primary" class="text-none ml-1" :loading="busyId === item.id" @click="decide(item, 'APPROVED')">Approve</v-btn>
          <v-btn size="x-small" variant="text" color="error" class="text-none" :disabled="busyId === item.id" @click="rejectTarget = item">Reject</v-btn>
        </template>
        <template v-else-if="canModifyEntry(item)">
          <v-btn size="x-small" variant="text" color="primary" class="text-none ml-1" :loading="busyId === item.id" @click="submitEntry(item)">Submit</v-btn>
          <v-btn size="x-small" variant="text" color="error" class="text-none" :disabled="busyId === item.id" @click="deleteTarget = item">Delete</v-btn>
        </template>
        <span v-else-if="item.approvedByName" class="wp-muted"> {{ item.approvedByName }}</span>
      </template>
    </DataTable>
    <p class="wp-hint mt-2">
      Total on this page: <strong>{{ formatMinutes(total) }}</strong> · Billable: {{ formatMinutes(billableTotal) }} · Non-billable: {{ formatMinutes(nonBillableTotal) }}
    </p>

    <ConfirmDialog
      v-model="rejectOpen"
      title="Reject time entry?"
      :message="`Reject ${rejectTarget ? formatMinutes(rejectTarget.minutes) : ''} logged by ${rejectTarget?.userName ?? ''}?`"
      confirm-text="Reject"
      cancel-text="Cancel"
      color="error"
      icon="mdi-close-circle-outline"
      :loading="Boolean(busyId)"
      @confirm="rejectTarget && decide(rejectTarget, 'REJECTED', rejectReason.trim() || undefined)"
    >
      <v-textarea v-model="rejectReason" label="Reason (optional)" rows="2" auto-grow density="compact" variant="outlined" class="mt-3" maxlength="500" />
    </ConfirmDialog>
    <ConfirmDialog
      v-model="deleteOpen"
      title="Delete time entry?"
      message="This draft or rejected time entry will be permanently deleted."
      confirm-text="Delete"
      cancel-text="Cancel"
      color="error"
      icon="mdi-delete-outline"
      :loading="Boolean(busyId)"
      @confirm="confirmDelete"
    />
  </div>
</template>
