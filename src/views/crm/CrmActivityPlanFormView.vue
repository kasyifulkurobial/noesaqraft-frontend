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

const route = useRoute();
const auth = useAuthStore();

const id = computed(() => route.params.id as string | undefined);
const isEdit = computed(() => Boolean(id.value));
const canManage = computed(() => auth.hasPermission('crm.manage') || auth.hasPermission('sales.manage'));

interface Row extends CrmActivityPlanTemplate {
  key: number;
}
let keySeed = 0;

const MODEL_OPTIONS = [
  { title: 'Sales Order', value: 'SALES_ORDER' },
  { title: 'Lead', value: 'CRM_LEAD' },
  { title: 'Opportunity', value: 'CRM_OPPORTUNITY' },
  { title: 'Customer / Contact', value: 'CONTACT' },
];

const responsibleItems: Array<{ title: string; value: ActivityPlanResponsibleType }> = [
  { title: 'Ask at launch', value: 'ON_DEMAND' },
  { title: 'Salesperson', value: 'SALESPERSON' },
  { title: 'Default user', value: 'OTHER' },
];

const unitItems: Array<{ title: string; value: ActivityPlanDelayUnit }> = [
  { title: 'days', value: 'DAYS' },
  { title: 'weeks', value: 'WEEKS' },
  { title: 'months', value: 'MONTHS' },
];

const fromItems: Array<{ title: string; value: ActivityPlanDelayFrom }> = [
  { title: 'Before Plan Date', value: 'BEFORE_PLAN_DATE' },
  { title: 'After Plan Date', value: 'AFTER_PLAN_DATE' },
  { title: 'On Plan Date', value: 'PLAN_DATE' },
  { title: 'After Previous Activity', value: 'PREVIOUS_ACTIVITY' },
];

const form = ref({
  name: '',
  resModel: 'SALES_ORDER',
  isActive: true,
  rows: [] as Row[],
});

const savedName = ref('');
const companyName = ref(auth.activeCompany?.name ?? 'Active company');
const activityTypes = ref<ActivityTypeDto[]>([]);
const users = ref<Array<{ id: string; fullName: string }>>([]);
const activeTab = ref<'activities'>('activities');
const loading = ref(true);
const loadError = ref<string | null>(null);
const showErrors = ref(false);

function blankRow(): Row {
  const rows = form.value.rows;
  const last = rows[rows.length - 1];
  return {
    key: ++keySeed,
    sequence: (last?.sequence ?? 0) + 10,
    activityTypeId: '',
    summary: '',
    note: '',
    responsibleType: 'ON_DEMAND',
    responsibleUserId: null,
    delayCount: 0,
    delayUnit: 'DAYS',
    delayFrom: 'BEFORE_PLAN_DATE',
    nextActivityIds: [],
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
          ? 'Choose Assigned to on lines with Default user assignment'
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
    const [types, companyUsers] = await Promise.all([
      collaborationApi.listActivityTypes(false),
      commercialApi.getCompanyUsers().catch(() => [] as Array<{ id: string; fullName: string }>),
    ]);
    activityTypes.value = types;
    users.value = companyUsers;
    if (id.value) {
      const plan = await crmApiService.getActivityPlan(id.value);
      savedName.value = plan.name;
      companyName.value = plan.companyName || auth.activeCompany?.name || 'Active company';
      form.value = {
        name: plan.name,
        resModel: plan.resModel || 'SALES_ORDER',
        isActive: plan.isActive,
        rows: [...plan.templates]
          .sort((a, b) => a.sequence - b.sequence)
          .map((t) => ({
            ...t,
            key: ++keySeed,
            summary: t.summary ?? '',
            note: t.note ?? '',
            nextActivityIds: [...(t.nextActivityIds ?? [])],
          })),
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
    resModel: form.value.resModel,
    isActive: form.value.isActive,
    templates: form.value.rows.map((r, i) => ({
      sequence: Math.floor(Number(r.sequence) || (i + 1) * 10),
      activityTypeId: r.activityTypeId,
      summary: r.summary?.trim() || null,
      note: r.note?.trim() || null,
      responsibleType: r.responsibleType,
      responsibleUserId: r.responsibleType === 'OTHER' ? r.responsibleUserId : null,
      delayCount: Math.max(0, Math.floor(Number(r.delayCount) || 0)),
      delayUnit: r.delayUnit,
      delayFrom: r.delayFrom,
      nextActivityIds: r.nextActivityIds ?? [],
    })),
  };
  await recordForm.commit(async () => {
    const saved = isEdit.value
      ? await crmApiService.updateActivityPlan(id.value!, payload)
      : await crmApiService.createActivityPlan(payload);
    savedName.value = saved.name;
    companyName.value = saved.companyName || companyName.value;
    return { id: saved.id, title: saved.name };
  });
}
</script>

<template>
  <div class="wp-page pa-4 pa-md-6">
    <LoadingState v-if="loading" :rows="3" :columns="2" />
    <EmptyState
      v-else-if="loadError"
      icon="mdi-alert-circle-outline"
      title="The activity plan could not be loaded"
      :description="loadError"
    />

    <template v-else>
      <RecordHeader
        :title="isEdit ? savedName : 'New activity plan'"
        :subtitle="isEdit ? undefined : 'Launch a predefined sequence of activities with intervals, assignments and follow-ups.'"
        :status="!form.isActive ? { label: 'Archived', color: 'var(--erp-text-secondary)', bg: 'var(--erp-surface-raised)' } : null"
        :actions="recordForm.actions.value"
      />

      <v-alert
        v-if="recordForm.error.value"
        type="error"
        variant="tonal"
        density="compact"
        class="mb-4"
        closable
        @click:close="recordForm.error.value = null"
      >
        {{ recordForm.error.value }}
      </v-alert>

      <RecordFormBody :readonly="recordForm.readonly.value" @submit="save">
        <v-card variant="outlined">
          <div class="pa-4 pa-md-6">
            <h2 class="wp-section-title">Plan details</h2>
            <v-row>
              <v-col cols="12">
                <v-text-field
                  v-model="form.name"
                  label="Plan Name *"
                  placeholder="e.g. Onboarding"
                  variant="outlined"
                  density="comfortable"
                  maxlength="120"
                  hide-details="auto"
                  :error-messages="shown('name')"
                />
              </v-col>
              <v-col cols="12" md="5">
                <v-select
                  v-model="form.resModel"
                  :items="MODEL_OPTIONS"
                  label="Model *"
                  variant="outlined"
                  density="comfortable"
                  hide-details="auto"
                />
              </v-col>
              <v-col cols="12" md="5">
                <v-text-field
                  :model-value="companyName"
                  label="Company"
                  variant="outlined"
                  density="comfortable"
                  readonly
                  hide-details
                />
              </v-col>
              <v-col cols="12" md="2" class="d-flex align-center">
                <v-switch v-model="form.isActive" label="Active" color="primary" density="comfortable" hide-details />
              </v-col>
            </v-row>
          </div>

          <v-divider />

          <v-tabs v-model="activeTab" density="comfortable" color="primary" class="px-4">
            <v-tab value="activities" class="text-none">Activities To Create ({{ form.rows.length }})</v-tab>
          </v-tabs>

          <v-divider />

          <v-window v-model="activeTab" class="pa-4 pa-md-6">
            <v-window-item value="activities">
              <v-alert v-if="shown('rows')" type="error" variant="tonal" density="compact" class="mb-3">{{ shown('rows') }}</v-alert>

              <div class="overflow-x-auto">
                <v-table density="comfortable" style="min-width: 1080px">
                  <thead>
                    <tr>
                      <th style="width: 170px">Activity Type *</th>
                      <th style="width: 180px">Summary</th>
                      <th style="width: 145px">Assignment</th>
                      <th style="width: 165px">Assigned to</th>
                      <th style="width: 90px">Interval</th>
                      <th style="width: 105px">Unit</th>
                      <th style="width: 170px">Trigger</th>
                      <th style="width: 190px">Next Activities</th>
                      <th v-if="!recordForm.readonly.value" style="width: 48px" />
                    </tr>
                  </thead>
                  <tbody>
                    <tr v-for="row in form.rows" :key="row.key">
                      <td class="py-2">
                        <v-select
                          v-model="row.activityTypeId"
                          :items="activityTypes"
                          item-title="name"
                          item-value="id"
                          variant="outlined"
                          density="compact"
                          hide-details
                        />
                      </td>
                      <td class="py-2">
                        <v-text-field
                          v-model="row.summary"
                          placeholder="e.g. Discuss Proposal"
                          variant="outlined"
                          density="compact"
                          maxlength="200"
                          hide-details
                        />
                      </td>
                      <td class="py-2">
                        <v-select
                          v-model="row.responsibleType"
                          :items="responsibleItems"
                          variant="outlined"
                          density="compact"
                          hide-details
                        />
                      </td>
                      <td class="py-2">
                        <v-select
                          v-model="row.responsibleUserId"
                          :items="users"
                          item-title="fullName"
                          item-value="id"
                          placeholder="—"
                          clearable
                          :disabled="row.responsibleType !== 'OTHER'"
                          variant="outlined"
                          density="compact"
                          hide-details
                        />
                      </td>
                      <td class="py-2">
                        <v-text-field
                          v-model.number="row.delayCount"
                          type="number"
                          min="0"
                          variant="outlined"
                          density="compact"
                          hide-details
                        />
                      </td>
                      <td class="py-2">
                        <v-select
                          v-model="row.delayUnit"
                          :items="unitItems"
                          variant="outlined"
                          density="compact"
                          hide-details
                        />
                      </td>
                      <td class="py-2">
                        <v-select
                          v-model="row.delayFrom"
                          :items="fromItems"
                          variant="outlined"
                          density="compact"
                          hide-details
                        />
                      </td>
                      <td class="py-2">
                        <v-autocomplete
                          v-model="row.nextActivityIds"
                          :items="activityTypes"
                          item-title="name"
                          item-value="id"
                          multiple
                          chips
                          closable-chips
                          variant="outlined"
                          density="compact"
                          hide-details
                        />
                      </td>
                      <td v-if="!recordForm.readonly.value" class="py-2 text-center">
                        <v-btn
                          icon="mdi-delete-outline"
                          size="small"
                          variant="text"
                          color="error"
                          :disabled="form.rows.length <= 1"
                          @click="removeRow(row.key)"
                        />
                      </td>
                    </tr>
                  </tbody>
                </v-table>
              </div>

              <div v-if="!recordForm.readonly.value" class="mt-3">
                <v-btn variant="text" color="primary" class="text-none" prepend-icon="mdi-plus" @click="addRow">
                  Add a line
                </v-btn>
              </div>
            </v-window-item>
          </v-window>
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
