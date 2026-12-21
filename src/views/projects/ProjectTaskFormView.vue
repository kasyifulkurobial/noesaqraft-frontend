<script setup lang="ts">
import { computed, nextTick, onMounted, ref, watch } from 'vue';
import { useRoute, useRouter } from 'vue-router';
import { useRecordTitle } from '@/composables/useRecordTitle';
import type { CompanyUserDto, ProjectDetailDto, ProjectTaskDto, ProjectTaskPriority, ProjectTaskStatus, TimeEntryDto } from '@nusa-erp/core-manifest';
import ConfirmDialog from '@/components/common/ConfirmDialog.vue';
import LoadingState from '@/components/common/LoadingState.vue';
import PageHeader from '@/components/common/PageHeader.vue';
import AppDatePicker from '@/components/common/AppDatePicker.vue';
import RecordChatter from '@/components/common/RecordChatter.vue';
import ToneChip from '@/components/common/ToneChip.vue';
import { useLeaveGuard } from '@/composables/useLeaveGuard';
import { useTabBack, useTabNavigation } from '@/composables/useTabNavigation';
import { useAuthStore } from '@/stores/auth';
import { projectsApi } from '@/features/projects/projects.service';
import { PRIORITY_LABEL, TASK_STATUS, TIME_STATUS, formatMinutes } from '@/features/projects/projects.meta';
import { formatDate } from '@/lib/date';

const route = useRoute();
const router = useRouter();
const auth = useAuthStore();
const open = useTabNavigation('service-projects');
const tabBack = useTabBack();
// /projects/:id/tasks/new (create, :id = project) or /projects/tasks/:id (detail + edit, :id = task)
const taskId = computed(() => (route.name === 'project-task' ? (route.params.id as string) : undefined));
const existing = ref<ProjectTaskDto | null>(null);
const project = ref<ProjectDetailDto | null>(null);
const users = ref<CompanyUserDto[]>([]);
const taskEntries = ref<TimeEntryDto[]>([]);
const title = ref('');
const description = ref('');
const status = ref<ProjectTaskStatus>('TODO');
const priority = ref<ProjectTaskPriority>('MEDIUM');
const assigneeId = ref<string | null>(null);
const milestoneId = ref<string | null>(null);
const dueDate = ref('');
const loading = ref(true);
const saving = ref(false);
const error = ref<string | null>(null);
const submitted = ref(false);
const isDirty = ref(false);
const ready = ref(false);
const discardOpen = ref(false);
const deleteOpen = ref(false);
const deleting = ref(false);
const leaveGuard = useLeaveGuard(isDirty, discardOpen);

const canManage = computed(() => auth.hasPermission('projects.manage'));
const canEdit = computed(() =>
  taskId.value
    ? auth.hasPermission('projects.tasks.update') && (canManage.value || existing.value?.assigneeId === auth.user?.id)
    : canManage.value,
);
const canLogTime = computed(
  () => Boolean(existing.value && project.value && auth.hasPermission('projects.time.log') && (project.value.status === 'ACTIVE' || project.value.status === 'ON_HOLD')),
);
const titleError = computed(() => (submitted.value && title.value.trim().length < 2 ? 'Enter at least 2 characters' : undefined));

useRecordTitle(() => existing.value?.title);

onMounted(async () => {
  try {
    users.value = await projectsApi.getUsers();
    if (taskId.value) {
      const t = await projectsApi.getTask(taskId.value);
      existing.value = t;
      const [proj, tsPage] = await Promise.all([
        projectsApi.getProject(t.projectId),
        projectsApi.getTimeEntries({ projectId: t.projectId, limit: 100 }).catch(() => null),
      ]);
      project.value = proj;
      taskEntries.value = (tsPage?.items ?? []).filter((e) => e.taskId === t.id);
      title.value = t.title;
      description.value = t.description ?? '';
      status.value = t.status;
      priority.value = t.priority;
      assigneeId.value = t.assigneeId;
      milestoneId.value = t.milestoneId;
      dueDate.value = t.dueDate ?? '';
    } else {
      project.value = await projectsApi.getProject(route.params.id as string);
    }
  } catch (err) {
    error.value = err instanceof Error ? err.message : 'The task could not be loaded';
  } finally {
    loading.value = false;
    await nextTick();
    isDirty.value = false;
    ready.value = true;
  }
});

watch([title, description, status, priority, assigneeId, milestoneId, dueDate], () => {
  if (ready.value && canEdit.value) isDirty.value = true;
});

function navigateBack() {
  tabBack(() => (project.value ? open(`/projects/${project.value.id}`, project.value.title, 'mdi-briefcase-outline', 'project', project.value.id) : router.push('/projects')));
}

function handleDiscard() {
  if (isDirty.value) {
    discardOpen.value = true;
    return;
  }
  navigateBack();
}

function confirmDiscard() {
  if (leaveGuard.leave()) return;
  discardOpen.value = false;
  isDirty.value = false;
  navigateBack();
}

async function save() {
  submitted.value = true;
  error.value = null;
  if (titleError.value) {
    error.value = titleError.value;
    return;
  }
  saving.value = true;
  const payload = { title: title.value.trim(), description: description.value.trim() || null, status: status.value, priority: priority.value, assigneeId: assigneeId.value, milestoneId: milestoneId.value, dueDate: dueDate.value || null, version: existing.value?.version };
  try {
    if (existing.value) existing.value = await projectsApi.updateTask(existing.value.id, payload);
    else await projectsApi.createTask(project.value!.id, payload);
    isDirty.value = false;
    open(`/projects/${project.value!.id}`, project.value!.title, 'mdi-briefcase-outline', 'project', project.value!.id);
  } catch (err) {
    error.value = err instanceof Error ? err.message : 'The task could not be saved';
  } finally {
    saving.value = false;
  }
}

async function confirmDeleteTask() {
  if (!existing.value || !project.value) return;
  deleting.value = true;
  error.value = null;
  try {
    await projectsApi.deleteTask(existing.value.id);
    deleteOpen.value = false;
    isDirty.value = false;
    open(`/projects/${project.value.id}`, project.value.title, 'mdi-briefcase-outline', 'project', project.value.id);
  } catch (err) {
    deleteOpen.value = false;
    error.value = err instanceof Error ? err.message : 'The task could not be deleted';
  } finally {
    deleting.value = false;
  }
}
</script>

<template>
  <div class="wp-page pa-4 pa-md-6">
    <PageHeader :title="existing ? existing.title : 'New task'" :subtitle="project ? `${project.number}, ${project.title}${existing ? `, ${formatMinutes(existing.loggedMinutes)} logged` : ''}` : ''">
      <template #actions>
        <v-btn
          v-if="canLogTime"
          variant="tonal"
          color="primary"
          class="text-none"
          prepend-icon="mdi-timer-plus-outline"
          @click="open(`/projects/${project!.id}/time/new?taskId=${existing!.id}`, 'Log Time', 'mdi-timer-plus-outline', 'time-new', `${project!.id}-${existing!.id}`)"
        >
          Log time
        </v-btn>
        <v-btn v-if="existing && canManage" variant="outlined" color="error" class="text-none" prepend-icon="mdi-delete-outline" :disabled="deleting || saving" @click="deleteOpen = true">Delete</v-btn>
        <v-btn variant="outlined" class="text-none" :disabled="saving" @click="handleDiscard">{{ canEdit ? 'Discard' : 'Back' }}</v-btn>
        <v-btn v-if="canEdit" color="primary" elevation="0" class="text-none" prepend-icon="mdi-content-save-outline" :loading="saving" :disabled="loading" @click="save">Save</v-btn>
      </template>
    </PageHeader>
    <LoadingState v-if="loading" :rows="3" :columns="3" />
    <template v-else>
      <v-alert v-if="error" type="error" variant="tonal" density="compact" class="mb-4">{{ error }}</v-alert>
      <section class="wp-card mb-4">
        <div class="wp-form-grid task-form-grid">
          <v-text-field v-model="title" label="Title *" density="comfortable" variant="outlined" maxlength="200" :error-messages="titleError" :disabled="!canEdit" />
          <v-select v-model="status" :items="(Object.keys(TASK_STATUS) as ProjectTaskStatus[]).map((s) => ({ value: s, title: TASK_STATUS[s].label }))" label="Status" density="comfortable" variant="outlined" :disabled="!canEdit" />
          <v-select v-model="priority" :items="(Object.keys(PRIORITY_LABEL) as ProjectTaskPriority[]).map((s) => ({ value: s, title: PRIORITY_LABEL[s] }))" label="Priority" density="comfortable" variant="outlined" :disabled="!canEdit" />
          <v-select v-model="assigneeId" :items="users.map((u) => ({ value: u.id, title: u.fullName }))" label="Assignee" clearable density="comfortable" variant="outlined" :disabled="!canEdit || !canManage" />
          <v-select v-model="milestoneId" :items="(project?.milestones ?? []).map((m) => ({ value: m.id, title: m.name }))" label="Milestone" clearable density="comfortable" variant="outlined" :disabled="!canEdit" />
          <AppDatePicker v-model="dueDate" label="Due date" :disabled="!canEdit" />
        </div>
        <v-textarea v-model="description" label="Description" rows="4" auto-grow density="comfortable" variant="outlined" maxlength="5000" class="mt-2" :disabled="!canEdit" />
      </section>

      <section v-if="existing" class="wp-card mb-4" aria-label="Task timesheets">
        <h2 class="wp-section-title">Timesheets</h2>
        <p v-if="taskEntries.length === 0" class="wp-hint">No time logged on this task yet.</p>
        <div v-for="e in taskEntries" :key="e.id" class="entry">
          <span class="wp-strong">{{ formatMinutes(e.minutes) }}</span>
          <span>{{ e.description }}<span class="wp-muted">, {{ e.userName }}, {{ formatDate(e.date) }}{{ e.billable ? '' : ', not billable' }}</span></span>
          <ToneChip :tone="TIME_STATUS[e.status]" />
        </div>
      </section>

      <RecordChatter v-if="existing" document-type="PROJECT_TASK" :document-id="existing.id" :document-number="existing.title" />
    </template>

    <ConfirmDialog
      v-model="discardOpen"
      title="Discard changes?"
      message="Your unsaved changes to this task will be lost."
      confirm-text="Discard"
      cancel-text="Keep editing"
      color="error"
      icon="mdi-alert-outline"
      @confirm="confirmDiscard"
    />
    <ConfirmDialog
      v-model="deleteOpen"
      title="Delete this task?"
      message="This task will be permanently removed. Tasks with approved time entries cannot be deleted."
      confirm-text="Delete"
      cancel-text="Cancel"
      color="error"
      icon="mdi-delete-outline"
      :loading="deleting"
      @confirm="confirmDeleteTask"
    />
  </div>
</template>

<style scoped>
.task-form-grid {
  grid-template-columns: repeat(3, minmax(0, 1fr));
}
@media (max-width: 900px) {
  .task-form-grid {
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }
}
@media (max-width: 600px) {
  .task-form-grid {
    grid-template-columns: 1fr;
  }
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
