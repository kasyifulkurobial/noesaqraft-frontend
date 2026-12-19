<script setup lang="ts">
import { computed, ref, watch } from 'vue';
import { useRoute, useRouter } from 'vue-router';
import type { ProjectDetailDto, ProjectTaskDto, ProjectTaskStatus, TimeEntryDto } from '@nusa-erp/core-manifest';
import AppDatePicker from '@/components/common/AppDatePicker.vue';
import ConfirmDialog from '@/components/common/ConfirmDialog.vue';
import DataTable, { type DataTableColumn } from '@/components/common/DataTable.vue';
import EmptyState from '@/components/common/EmptyState.vue';
import KanbanBoard from '@/components/common/KanbanBoard.vue';
import LoadingState from '@/components/common/LoadingState.vue';
import RecordChatter from '@/components/common/RecordChatter.vue';
import RecordHeader, { type RecordAction } from '@/components/common/RecordHeader.vue';
import type { SmartButtonItem } from '@/components/common/RecordSmartButtons.vue';
import ToneChip from '@/components/common/ToneChip.vue';
import ViewSwitcher, { type ViewMode } from '@/components/common/ViewSwitcher.vue';
import { useTabBack, useTabNavigation } from '@/composables/useTabNavigation';
import { useAuthStore } from '@/stores/auth';
import { useWorkspaceStore } from '@/stores/workspace';
import { projectsApi } from '@/features/projects/projects.service';
import { PRIORITY_LABEL, PROJECT_STATUS, TASK_STATUS, TIME_STATUS, formatMinutes } from '@/features/projects/projects.meta';
import { formatDate } from '@/lib/date';

const route = useRoute();
const router = useRouter();
const auth = useAuthStore();
const workspace = useWorkspaceStore();
const open = useTabNavigation('service-projects');
const tabBack = useTabBack();
const openContacts = useTabNavigation('contacts');
const openSales = useTabNavigation('sales');
const openInvoicing = useTabNavigation('invoicing');

const p = ref<ProjectDetailDto | null>(null);
const tasks = ref<ProjectTaskDto[]>([]);
const entries = ref<TimeEntryDto[]>([]);
const view = ref<ViewMode>('kanban');
const loading = ref(true);
const error = ref<string | null>(null);
const deleteProjectOpen = ref(false);
const deletingProject = ref(false);
const msBusyId = ref<string | null>(null);
const msDeleteTarget = ref<ProjectDetailDto['milestones'][number] | null>(null);
const msDeleteOpen = computed({ get: () => msDeleteTarget.value !== null, set: (v: boolean) => { if (!v) msDeleteTarget.value = null; } });

const canManage = computed(() => auth.hasPermission('projects.manage'));
const canMove = (t: ProjectTaskDto) => auth.hasPermission('projects.tasks.update') && (canManage.value || t.assigneeId === auth.user?.id);

async function load() {
  loading.value = true;
  try {
    const id = route.params.id as string;
    const [proj, ts, es] = await Promise.all([projectsApi.getProject(id), projectsApi.getTasks(id), projectsApi.getTimeEntries({ projectId: id, limit: 20 })]);
    p.value = proj;
    tasks.value = ts;
    entries.value = es.items;
    workspace.updateTabTitle(`service-projects:project:${proj.id}`, proj.title);
    error.value = null;
  } catch (err) {
    error.value = err instanceof Error ? err.message : 'The project could not be loaded';
  } finally {
    loading.value = false;
  }
}
watch(() => route.params.id, (id) => id && route.name === 'project-detail' && load(), { immediate: true });

const columns = (Object.keys(TASK_STATUS) as ProjectTaskStatus[]).map((k) => ({ key: k, label: TASK_STATUS[k].label }));

/** Drag-and-drop and the per-card status menu both persist through the move endpoint (version-checked). */
async function move(t: ProjectTaskDto, status: string, index: number) {
  error.value = null;
  try {
    const updated = await projectsApi.moveTask(t.id, t.version, status as ProjectTaskStatus, index);
    tasks.value = tasks.value.map((x) => (x.id === t.id ? updated : x));
    p.value = await projectsApi.getProject(p.value!.id);
  } catch (err) {
    error.value = err instanceof Error ? err.message : 'The task could not be moved';
    tasks.value = await projectsApi.getTasks(p.value!.id);
  }
}

const taskColumns: DataTableColumn[] = [
  { key: 'title', label: 'Task' },
  { key: 'assigneeName', label: 'Assignee', width: '170px' },
  { key: 'priority', label: 'Priority', width: '110px' },
  { key: 'dueDate', label: 'Due date', width: '120px' },
  { key: 'loggedMinutes', label: 'Time', width: '100px' },
  { key: 'status', label: 'Status', width: '150px' },
];
const openTask = (t: ProjectTaskDto) => open(`/projects/tasks/${t.id}`, t.title, 'mdi-checkbox-marked-circle-outline', 'task', t.id);

// Milestones: small inline form (name + date), not a modal
const msName = ref('');
const msDate = ref<string | null>(null);
const msAdding = ref(false);
async function addMilestone() {
  if (msName.value.trim().length < 2 || msAdding.value) return;
  msAdding.value = true;
  error.value = null;
  try {
    p.value = await projectsApi.addMilestone(p.value!.id, { name: msName.value.trim(), dueDate: msDate.value || null });
    msName.value = '';
    msDate.value = null;
  } catch (err) {
    error.value = err instanceof Error ? err.message : 'The milestone could not be added';
  } finally {
    msAdding.value = false;
  }
}
async function toggleMilestone(m: ProjectDetailDto['milestones'][number]) {
  if (msBusyId.value) return;
  msBusyId.value = m.id;
  error.value = null;
  try {
    p.value = await projectsApi.updateMilestone(m.id, { name: m.name, dueDate: m.dueDate, completed: !m.completedAt });
  } catch (err) {
    error.value = err instanceof Error ? err.message : 'The milestone could not be updated';
  } finally {
    msBusyId.value = null;
  }
}
async function confirmDeleteMilestone() {
  if (!msDeleteTarget.value) return;
  msBusyId.value = msDeleteTarget.value.id;
  error.value = null;
  try {
    p.value = await projectsApi.deleteMilestone(msDeleteTarget.value.id);
    msDeleteTarget.value = null;
  } catch (err) {
    error.value = err instanceof Error ? err.message : 'The milestone could not be deleted';
    msDeleteTarget.value = null;
  } finally {
    msBusyId.value = null;
  }
}

async function confirmDeleteProject() {
  if (!p.value) return;
  deletingProject.value = true;
  error.value = null;
  try {
    await projectsApi.deleteProject(p.value.id);
    deleteProjectOpen.value = false;
    tabBack(() => router.push('/projects'));
  } catch (err) {
    deleteProjectOpen.value = false;
    error.value = err instanceof Error ? err.message : 'The project could not be deleted';
  } finally {
    deletingProject.value = false;
  }
}

const smartButtons = computed<SmartButtonItem[]>(() => {
  const v = p.value;
  if (!v) return [];
  const items: SmartButtonItem[] = [
    { id: `prj-customer-${v.id}`, icon: 'mdi-account-outline', label: 'Customer', count: v.customerName, onClick: () => openContacts(`/contacts/${v.customerId}`, v.customerName, 'mdi-card-account-phone-outline', 'contact-detail', v.customerId), module: 'contacts', permission: 'contacts.read' },
  ];
  // Linked sales order and its invoices: only when the project is linked (invoices are read from that order)
  if (v.salesOrderId) {
    const soId = v.salesOrderId;
    items.push({ id: `prj-so-${v.id}`, icon: 'mdi-cart-outline', label: 'Sales order', count: v.salesOrderNumber ?? undefined, onClick: () => openSales(`/sales/orders/${soId}`, v.salesOrderNumber ?? 'Sales order', 'mdi-cart-outline', 'order-detail', soId), module: 'sales', permission: 'sales.read' });
    items.push({
      id: `prj-inv-${v.id}`,
      icon: 'mdi-receipt-text-outline',
      label: 'Invoices',
      count: v.invoiceCount,
      onClick: () => openInvoicing(`/invoicing/customer-invoices?salesOrderId=${soId}`, 'Customer Invoices', 'mdi-receipt-text-outline', 'customer-invoices', `salesOrderId=${soId}`),
      module: 'invoicing',
      permission: 'invoicing.read',
    });
  }
  items.push(
    { id: `prj-tasks-${v.id}`, icon: 'mdi-checkbox-marked-circle-outline', label: 'Tasks', count: v.taskCount ? `${v.doneTaskCount}/${v.taskCount}` : 0, onClick: () => document.getElementById('prj-tasks')?.scrollIntoView({ behavior: 'smooth' }) },
    { id: `prj-time-${v.id}`, icon: 'mdi-timer-outline', label: 'Timesheets', count: v.loggedMinutes ? formatMinutes(v.loggedMinutes) : 0, onClick: () => open(`/projects/timesheets?projectId=${v.id}`, `Timesheets ${v.number}`, 'mdi-timer-outline', 'timesheets', `projectId=${v.id}`) },
  );
  return items;
});

const actions = computed<RecordAction[]>(() => {
  const v = p.value;
  if (!v) return [];
  const list: RecordAction[] = [];
  if (canManage.value && v.status !== 'CANCELLED' && v.status !== 'COMPLETED') {
    list.push({ id: 'task', label: 'New task', icon: 'mdi-plus', onClick: () => open(`/projects/${v.id}/tasks/new`, 'New Task', 'mdi-plus-box-outline', 'task-new', v.id) });
  }
  if (auth.hasPermission('projects.time.log') && (v.status === 'ACTIVE' || v.status === 'ON_HOLD')) {
    list.push({ id: 'time', label: 'Log time', icon: 'mdi-timer-plus-outline', onClick: () => open(`/projects/${v.id}/time/new`, 'Log Time', 'mdi-timer-plus-outline', 'time-new', v.id) });
  }
  if (canManage.value) {
    list.push({ id: 'edit', label: 'Edit', icon: 'mdi-pencil-outline', onClick: () => open(`/projects/${v.id}/edit`, `Edit ${v.number}`, 'mdi-pencil-outline', 'project-edit', v.id) });
  }
  if (canManage.value && (v.status === 'DRAFT' || v.status === 'CANCELLED')) {
    list.push({ id: 'delete', label: 'Delete', icon: 'mdi-delete-outline', danger: true, disabled: deletingProject.value, onClick: () => (deleteProjectOpen.value = true) });
  }
  return list;
});
</script>

<template>
  <div class="wp-page pa-4 pa-md-6">
    <LoadingState v-if="loading && !p" :rows="5" :columns="4" />
    <EmptyState v-else-if="error && !p" icon="mdi-alert-circle-outline" title="The project could not be loaded" :description="error" />
    <template v-else-if="p">
      <RecordHeader
        :title="p.title"
        :subtitle="[p.number, p.customerName, p.startDate || p.dueDate ? `${formatDate(p.startDate)} – ${formatDate(p.dueDate)}` : null].filter(Boolean).join(', ')"
        :status="PROJECT_STATUS[p.status]"
        :actions="actions"
        :smart-buttons="smartButtons"
      />
      <v-alert v-if="error" type="error" variant="tonal" density="compact" class="mb-4" closable @click:close="error = null">{{ error }}</v-alert>

      <section class="wp-card mb-4">
        <dl class="wp-facts">
          <div><dt>Progress</dt><dd>{{ p.progress }}% ({{ p.doneTaskCount }}/{{ p.taskCount }} tasks)</dd></div>
          <div><dt>Responsible</dt><dd>{{ p.ownerName ?? '—' }}</dd></div>
          <div><dt>Time logged</dt><dd>{{ formatMinutes(p.loggedMinutes) }}</dd></div>
          <div><dt>Time approved</dt><dd>{{ formatMinutes(p.approvedMinutes) }}</dd></div>
          <div><dt>Billable time</dt><dd>{{ formatMinutes(p.billableMinutes) }}</dd></div>
          <div><dt>Non-billable time</dt><dd>{{ formatMinutes(p.nonBillableMinutes) }}</dd></div>
        </dl>
        <p v-if="p.description" class="wp-hint mt-3">{{ p.description }}</p>
      </section>

      <section class="wp-card mb-4" aria-label="Milestones">
        <h2 class="wp-section-title">Milestones</h2>
        <p v-if="p.milestones.length === 0" class="wp-hint">No milestones yet.</p>
        <div v-for="m in p.milestones" :key="m.id" class="ms">
          <v-checkbox
            :model-value="Boolean(m.completedAt)"
            :disabled="!canManage || msBusyId === m.id"
            density="compact"
            hide-details
            color="primary"
            :aria-label="`Milestone ${m.name} completed`"
            @update:model-value="toggleMilestone(m)"
          />
          <span class="ms-name" :class="{ done: m.completedAt }">{{ m.name }}</span>
          <span class="wp-muted">{{ formatDate(m.dueDate) }}, {{ m.doneTaskCount }}/{{ m.taskCount }} tasks</span>
          <v-btn
            v-if="canManage"
            icon="mdi-delete-outline"
            size="x-small"
            variant="text"
            color="error"
            :disabled="msBusyId === m.id"
            :aria-label="`Delete milestone ${m.name}`"
            @click="msDeleteTarget = m"
          />
        </div>
        <div v-if="canManage" class="wp-toolbar mt-3">
          <v-text-field v-model="msName" label="New milestone" density="compact" variant="outlined" hide-details maxlength="200" @keydown.enter="addMilestone" />
          <AppDatePicker v-model="msDate" label="Due date" density="compact" hide-details />
          <v-btn variant="outlined" color="primary" class="text-none" :loading="msAdding" :disabled="msName.trim().length < 2" @click="addMilestone">Add</v-btn>
        </div>
      </section>

      <section id="prj-tasks" class="mb-4" aria-label="Tasks">
        <div class="head-row">
          <h2 class="wp-section-title mb-0">Tasks</h2>
          <ViewSwitcher v-model="view" :available-views="['kanban', 'list']" />
        </div>
        <KanbanBoard v-if="view === 'kanban'" class="mt-3" :columns="columns" :items="tasks" :column-of="(t) => t.status" :can-drop="(t) => canMove(t)" @move="move" @open="openTask">
          <template #card="{ item }">
            <div class="card-body" @click="openTask(item)">
              <div class="card-title">{{ item.title }}</div>
              <div class="wp-muted">{{ item.assigneeName ?? 'Unassigned' }}, {{ PRIORITY_LABEL[item.priority] }}{{ item.dueDate ? `, ${formatDate(item.dueDate)}` : '' }}</div>
            </div>
            <select
              v-if="canMove(item)"
              class="status-select"
              :value="item.status"
              :aria-label="`Status ${item.title}`"
              @click.stop
              @change="move(item, ($event.target as HTMLSelectElement).value, 0)"
            >
              <option v-for="c in columns" :key="c.key" :value="c.key">{{ c.label }}</option>
            </select>
          </template>
        </KanbanBoard>
        <DataTable v-else class="mt-3" :columns="taskColumns" :rows="tasks" hide-pagination empty-icon="mdi-checkbox-marked-circle-outline" empty-title="No tasks yet" empty-description="Add tasks and assign them to someone." @row-click="openTask">
          <template #cell:title="{ item }"><span class="wp-strong">{{ item.title }}</span><div v-if="item.milestoneName" class="wp-muted">{{ item.milestoneName }}</div></template>
          <template #cell:assigneeName="{ item }"><span class="wp-muted">{{ item.assigneeName ?? '—' }}</span></template>
          <template #cell:priority="{ item }">{{ PRIORITY_LABEL[item.priority as keyof typeof PRIORITY_LABEL] }}</template>
          <template #cell:dueDate="{ item }">{{ formatDate(item.dueDate) }}</template>
          <template #cell:loggedMinutes="{ item }"><span class="wp-num">{{ formatMinutes(item.loggedMinutes) }}</span></template>
          <template #cell:status="{ item }"><ToneChip :tone="TASK_STATUS[item.status as ProjectTaskStatus]" /></template>
        </DataTable>
      </section>

      <section class="wp-card mb-4" aria-label="Recent time">
        <h2 class="wp-section-title">Recent time</h2>
        <p v-if="entries.length === 0" class="wp-hint">No time logged{{ auth.hasPermission('projects.time.approve') ? '' : ' by you' }} yet.</p>
        <div v-for="e in entries" :key="e.id" class="entry">
          <span class="wp-strong">{{ formatMinutes(e.minutes) }}</span>
          <span>{{ e.description }}<span class="wp-muted">, {{ e.userName }}, {{ formatDate(e.date) }}{{ e.taskTitle ? `, ${e.taskTitle}` : '' }}{{ e.billable ? '' : ', not billable' }}</span></span>
          <ToneChip :tone="TIME_STATUS[e.status]" />
        </div>
      </section>

      <RecordChatter document-type="PROJECT" :document-id="p.id" :document-number="p.number" />

      <ConfirmDialog
        v-model="deleteProjectOpen"
        title="Delete this project?"
        message="This draft or cancelled project and its milestones/tasks will be permanently deleted."
        confirm-text="Delete"
        cancel-text="Cancel"
        color="error"
        icon="mdi-delete-outline"
        :loading="deletingProject"
        @confirm="confirmDeleteProject"
      />
      <ConfirmDialog
        v-model="msDeleteOpen"
        title="Delete milestone?"
        :message="`Remove milestone '${msDeleteTarget?.name}'? Tasks linked to it will be kept without a milestone.`"
        confirm-text="Delete"
        cancel-text="Cancel"
        color="error"
        icon="mdi-delete-outline"
        :loading="Boolean(msBusyId)"
        @confirm="confirmDeleteMilestone"
      />
    </template>
  </div>
</template>

<style scoped>
.head-row {
  display: flex;
  justify-content: space-between;
  align-items: center;
}

.ms {
  display: flex;
  align-items: center;
  gap: 8px;
  border-top: 1px solid var(--erp-divider);
}

.ms-name {
  flex: 1 1 auto;
  min-width: 0;
}

.ms .done {
  text-decoration: line-through;
  color: var(--erp-text-muted);
}

.card-body {
  cursor: pointer;
}

.card-title {
  font-weight: 600;
  color: var(--erp-text-primary);
}

.status-select:focus-visible {
  outline: 2px solid var(--erp-focus-ring);
  outline-offset: 2px;
}

.status-select {
  width: 100%;
  min-height: 32px;
  margin-top: 8px;
  padding: 4px 8px;
  border: 1px solid var(--erp-border);
  border-radius: var(--erp-radius-sm);
  font: inherit;
  font-size: 12px;
  background-color: var(--erp-surface);
  color: var(--erp-text-primary);
}

.entry {
  display: grid;
  grid-template-columns: 70px 1fr auto;
  gap: 10px;
  align-items: center;
  padding: 8px 0;
  border-top: 1px solid var(--erp-divider);
  font-size: 13px;
}
</style>
