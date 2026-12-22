<script setup lang="ts">
import { computed, onMounted, ref } from 'vue';
import { useRoute } from 'vue-router';
import type { ActivityTypeDto } from '@nusa-erp/core-manifest';
import { collaborationApi } from '@/features/collaboration/api';
import { commercialApi } from '@/features/commercial/api';
import {
  crmApiService,
  type ActivityPlanDelayFrom,
  type ActivityPlanDelayUnit,
  type ActivityPlanResponsibleType,
  type CrmActivityPlanTemplate,
} from '@/features/crm/api/crm.service';
import { useAuthStore } from '@/stores/auth';
import { useRecordForm } from '@/composables/useRecordForm';
import { useRecordTitle } from '@/composables/useRecordTitle';
import RecordHeader from '@/components/common/RecordHeader.vue';
import RecordFormBody from '@/components/common/RecordFormBody.vue';
import RecordFormDialogs from '@/components/common/RecordFormDialogs.vue';
import LoadingState from '@/components/common/LoadingState.vue';
import EmptyState from '@/components/common/EmptyState.vue';

/** One page to create, read and edit an activity plan and its ordered activity templates. */
const route = useRoute();
const auth = useAuthStore();

const id = computed(() => route.params.id as string | undefined);
const isEdit = computed(() => Boolean(id.value));
const canManage = computed(() => auth.hasPermission('crm.manage'));

interface Row extends CrmActivityPlanTemplate {
  key: number;
}
let keySeed = 0;

const form = ref({ name: '', isActive: true, rows: [] as Row[] });
const savedName = ref('');
const activityTypes = ref<ActivityTypeDto[]>([]);
const users = ref<Array<{ id: string; fullName: string }>>([]);

const loading = ref(true);
const loadError = ref<string | null>(null);
const showErrors = ref(false);

const responsibleItems: Array<{ title: string; value: ActivityPlanResponsibleType }> = [
  { title: 'Salesperson', value: 'SALESPERSON' },
  { title: 'Other', value: 'OTHER' },
];
const unitItems: Array<{ title: string; value: ActivityPlanDelayUnit }> = [
  { title: 'Days', value: 'DAYS' },
  { title: 'Weeks', value: 'WEEKS' },
  { title: 'Months', value: 'MONTHS' },
];
const fromItems: Array<{ title: string; value: ActivityPlanDelayFrom }> = [
  { title: 'Plan date', value: 'PLAN_DATE' },
  { title: 'Previous activity', value: 'PREVIOUS_ACTIVITY' },
];

function blankRow(): Row {
  const rows = form.value.rows;
  const last = rows[rows.length - 1];
  return {
    key: ++keySeed,
    sequence: (last?.sequence ?? 0) + 10,
    activityTypeId: '',
    summary: '',
    note: '',
    responsibleType: 'SALESPERSON',
    responsibleUserId: null,
    delayCount: 0,
    delayUnit: 'DAYS',
    delayFrom: rows.length ? 'PREVIOUS_ACTIVITY' : 'PLAN_DATE',
  };
}

const errors = computed(() => {
  const { name, rows } = form.value;
  return {
    name: name.trim() ? '' : 'Enter the plan name',
    rows: rows.length === 0
      ? 'Add at least one activity'
      : rows.some((r) => !r.activityTypeId)
        ? 'Choose an activity type on every line'
        : rows.some((r) => r.responsibleType === 'OTHER' && !r.responsibleUserId)
          ? 'Choose the responsible user on lines assigned to Other'
          : '',
  };
});
const shown = (key: keyof typeof errors.value) => (showErrors.value ? errors.value[key] : '');

const recordForm = useRecordForm(form, {
  listPath: '/crm/activity-plans',
  recordPath: (rid) => `/crm/activity-plans/${rid}`,
  canManage,
  isEdit,
  save,
});

useRecordTitle(() => savedName.value, true);

onMounted(async () => {
  try {
    const [types, companyUsers] = await Promise.all([collaborationApi.listActivityTypes(false), commercialApi.getCompanyUsers()]);
    activityTypes.value = types;
    users.value = companyUsers;
    if (id.value) {
      const plan = await crmApiService.getActivityPlan(id.value);
      savedName.value = plan.name;
      form.value = {
        name: plan.name,
        isActive: plan.isActive,
        rows: [...plan.templates]
          .sort((a, b) => a.sequence - b.sequence)
          .map((t) => ({ ...t, key: ++keySeed, summary: t.summary ?? '', note: t.note ?? '' })),
      };
    } else {
      form.value.rows = [blankRow()];
    }
    recordForm.markClean();
  } catch (err) {
    loadError.value = err instanceof Error ? err.message : 'The activity plan could not be loaded';
  } finally {
    loading.value = false;
  }
});

const addRow = () => form.value.rows.push(blankRow());
const removeRow = (key: number) => (form.value.rows = form.value.rows.filter((r) => r.key !== key));

async function save() {
  showErrors.value = true;
  if (Object.values(errors.value).some(Boolean)) return;
  const payload = {
    name: form.value.name.trim(),
    isActive: form.value.isActive,
    templates: form.value.rows.map((r) => ({
      sequence: Math.floor(Number(r.sequence) || 0),
      activityTypeId: r.activityTypeId,
      summary: r.summary?.trim() || null,
      note: r.note?.trim() || null,
      responsibleType: r.responsibleType,
      responsibleUserId: r.responsibleType === 'OTHER' ? r.responsibleUserId : null,
      delayCount: Math.max(0, Math.floor(Number(r.delayCount) || 0)),
      delayUnit: r.delayUnit,
      delayFrom: r.delayFrom,
    })),
  };
  await recordForm.commit(async () => {
    const saved = isEdit.value ? await crmApiService.updateActivityPlan(id.value!, payload) : await crmApiService.createActivityPlan(payload);
    savedName.value = saved.name;
    return { id: saved.id, title: saved.name };
  });
}
</script>

<template>
  <div class="wp-page pa-4 pa-md-6">
    <LoadingState v-if="loading" :rows="3" :columns="2" />
    <EmptyState v-else-if="loadError" icon="mdi-alert-circle-outline" title="The activity plan could not be loaded" :description="loadError" />

    <template v-else>
      <RecordHeader
        :title="isEdit ? savedName : 'New activity plan'"
        :subtitle="isEdit ? undefined : 'Launching a plan on a lead or opportunity schedules each activity below, relative to the plan date or the previous activity.'"
        :actions="recordForm.actions.value"
      />

      <v-alert v-if="recordForm.error.value" type="error" variant="tonal" density="compact" class="mb-4" closable @click:close="recordForm.error.value = null">
        {{ recordForm.error.value }}
      </v-alert>

      <RecordFormBody :readonly="recordForm.readonly.value" @submit="save">
        <v-card variant="outlined" class="pa-4 mb-4">
          <h2 class="wp-section-title">Plan details</h2>
          <div class="wp-form-grid">
            <v-text-field
              v-model="form.name"
              label="Plan name *"
              placeholder="e.g. Follow up after demo"
              variant="outlined"
              density="comfortable"
              maxlength="120"
              :error-messages="shown('name')"
            />
            <v-switch v-model="form.isActive" label="Active" color="primary" density="comfortable" hide-details />
          </div>
        </v-card>

        <v-card variant="outlined" class="pa-4 mb-4">
          <div class="d-flex align-center mb-3">
            <h2 class="wp-section-title mb-0">Activities</h2>
            <v-spacer />
            <v-btn v-if="!recordForm.readonly.value" variant="outlined" size="small" class="text-none" prepend-icon="mdi-plus" @click="addRow">Add activity</v-btn>
          </div>
          <v-alert v-if="shown('rows')" type="error" variant="tonal" density="compact" class="mb-3">{{ shown('rows') }}</v-alert>

          <p v-if="form.rows.length === 0" class="wp-muted">No activities yet. Add the first step of the plan.</p>
          <div v-for="row in form.rows" :key="row.key" class="step">
            <div class="step-head">
              <v-text-field v-model.number="row.sequence" label="Sequence" type="number" density="compact" hide-details class="step-seq" />
              <v-spacer />
              <v-btn
                v-if="!recordForm.readonly.value"
                icon="mdi-delete-outline"
                size="small"
                variant="text"
                color="error"
                aria-label="Remove activity"
                title="Remove activity"
                @click="removeRow(row.key)"
              />
            </div>
            <div class="step-grid">
              <v-select v-model="row.activityTypeId" :items="activityTypes" item-title="name" item-value="id" label="Activity type *" density="compact" hide-details />
              <v-text-field v-model="row.summary" label="Summary" maxlength="200" density="compact" hide-details />
              <v-select v-model="row.responsibleType" :items="responsibleItems" label="Assignment" density="compact" hide-details />
              <v-select
                v-model="row.responsibleUserId"
                :items="users"
                item-title="fullName"
                item-value="id"
                label="Assigned to"
                density="compact"
                hide-details
                clearable
                :disabled="row.responsibleType !== 'OTHER'"
              />
              <v-text-field v-model.number="row.delayCount" label="Interval" type="number" min="0" density="compact" hide-details />
              <v-select v-model="row.delayUnit" :items="unitItems" label="Unit" density="compact" hide-details />
              <v-select v-model="row.delayFrom" :items="fromItems" label="Counted from" density="compact" hide-details />
            </div>
            <v-textarea v-model="row.note" label="Note" rows="2" auto-grow density="compact" hide-details class="mt-3" />
          </div>
        </v-card>
      </RecordFormBody>
    </template>

    <RecordFormDialogs
      v-model:discard-open="recordForm.discardOpen.value"
      v-model:delete-open="recordForm.deleteOpen.value"
      v-model:notice="recordForm.notice.value"
      :deleting="recordForm.deleting.value"
      :delete-message="`Delete the activity plan &quot;${savedName}&quot; and its activity templates? This cannot be undone.`"
      @confirm-discard="recordForm.confirmDiscard"
      @confirm-delete="recordForm.erase(() => crmApiService.deleteActivityPlan(id!))"
    />
  </div>
</template>

<style scoped>
.step {
  padding: 12px 0 16px;
  border-top: 1px solid var(--erp-border);
}

.step-head {
  display: flex;
  align-items: center;
  gap: 12px;
  margin-bottom: 12px;
}

.step-seq {
  max-width: 120px;
}

.step-grid {
  display: grid;
  grid-template-columns: repeat(4, minmax(0, 1fr));
  gap: 12px;
}

@media (max-width: 960px) {
  .step-grid {
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }
}

@media (max-width: 560px) {
  .step-grid {
    grid-template-columns: minmax(0, 1fr);
  }
}
</style>
